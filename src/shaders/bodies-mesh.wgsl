// The edges of a mesh that does not move against the faces of a box and of a convex hull
// (decision 124). Added to bodies.wgsl after bodies-ground.wgsl, in a world with a mesh;
// bodies-mesh-none.wgsl is added in the others.
//
// A box and a hull meet a mesh with their corners (bodies-ground.wgsl): enough on its faces. But
// a mesh is made of edges: the rim of a table, the corner of a step, the top of a rail. Where
// one comes up into a face of a body, between its corners, no corner touches anything. So the
// edges of the mesh that count, those `Mesh` marked when it was made, are tried against the
// faces: the part of an edge inside the body pushes, with its two ends, the face it is under.
//
// Each such edge is an edge of two triangles: one of the two speaks for it, the one whose flags
// say so (`EDGE_OWNED` in src/mesh.ts), or the edge would push twice.

const MESH_OWNED = 4u;            // in the flags of a triangle, shifted by an edge: it speaks for it
const MESH_EDGE = 0x08000000u;    // in the number of an edge: it is of the mesh, not of the hills

// An edge of the mesh under a convex hull: as `edgeOnBox`, with the planes of the hull's faces
// in the place of the six of a box. The edge is cut to the part of it inside every face grown by
// `reach`, then to what is right under the face its middle is nearest; its two ends push that
// face.
fn edgeOnHull(
  begin: vec3f,
  finish: vec3f,
  edge: u32,
  shape: f32,
  position: vec3f,
  axes: mat3x3f,
  reach: f32,
  normals: ptr<function, array<vec3f, GROUNDS>>,
  counts: ptr<function, array<u32, GROUNDS>>,
  lifts: ptr<function, array<f32, GROUNDS>>,
  ofMesh: ptr<function, array<u32, GROUNDS>>,
  setKeys: ptr<function, array<array<u32, POINTS>, GROUNDS>>,
  setA: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
  setB: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
) {
  let hull = hullOf(shape);
  let head = hullTexel(hull);
  let planes = hull + HULL_HEAD + u32(head.x);
  let faces = u32(head.y);
  let start = (begin - position) * axes;
  let along = (finish - position) * axes - start;
  var s = 0.0;
  var t = 1.0;
  for (var f = 0u; f < faces; f++) {
    let plane = hullTexel(planes + f);
    let before = dot(plane.xyz, start) - plane.w - reach;
    let after = before + dot(plane.xyz, along);
    if (before > 0.0 && after > 0.0) {
      s = 2.0; // wholly outside this face
    } else if (before > 0.0) {
      s = max(s, before / (before - after));
    } else if (after > 0.0) {
      t = min(t, before / (before - after));
    }
  }
  if (s > t) {
    return;
  }
  // The face this part of the edge is under: the one its middle is least far inside, or
  // farthest outside.
  let middle = start + along * ((s + t) / 2.0);
  var gap = -1e30;
  var under = 0u;
  for (var f = 0u; f < faces; f++) {
    let plane = hullTexel(planes + f);
    let high = dot(plane.xyz, middle) - plane.w;
    if (high > gap) {
      gap = high;
      under = f;
    }
  }
  let face = hullTexel(planes + under);
  // Only what is right under that face touches it: the edge is cut again by every other face,
  // with no `reach`; and well within them while it is still outside the face, as for a box.
  let slop = select(0.0, MESH_SLOP, gap > 0.0);
  for (var f = 0u; f < faces; f++) {
    if (f == under) {
      continue;
    }
    let plane = hullTexel(planes + f);
    // that far from the rim along the face itself: less, measured across the other face, the
    // flatter the two meet, or a narrow face of a cylinder of many sides would be all rim
    let tilt = dot(plane.xyz, face.xyz);
    let before = dot(plane.xyz, start) - plane.w + slop * sqrt(max(1.0 - tilt * tilt, 0.0));
    let after = before + dot(plane.xyz, along);
    if (before > 0.0 && after > 0.0) {
      s = 2.0;
    } else if (before > 0.0) {
      s = max(s, before / (before - after));
    } else if (after > 0.0) {
      t = min(t, before / (before - after));
    }
  }
  if (s > t) {
    return;
  }
  var points = 2u;
  if (t - s < 0.0001) {
    points = 1u;
  }
  for (var end = 0u; end < points; end++) {
    let q = start + along * select(s, t, end == 1u);
    let high = dot(face.xyz, q) - face.w;
    if (high > reach) {
      continue;
    }
    let out = -(axes * face.xyz); // from the mesh to the hull, through that face
    let place = slopePlace(*normals, *counts, out);
    if (place == GROUNDS || (*counts)[place] >= POINTS) {
      continue;
    }
    let n = (*counts)[place];
    if (n == 0u) {
      (*lifts)[place] = 0.0;
      (*ofMesh)[place] = 1u;
    }
    (*normals)[place] = out;
    (*setKeys)[place][n] = RIDGE_KEYS + ((edge + end) & 0x0fffffffu);
    (*setA)[place][n] = q - face.xyz * high; // the point of the face over this end
    (*setB)[place][n] = position + axes * q;
    (*counts)[place] = n + 1u;
  }
}

// The edges of the mesh near a box or a hull, each tried against its faces. The tree is walked
// with the box around the body, grown by `reach`, as a particle walks it with its own.
fn meshEdges(
  i: u32,
  hulled: bool,
  position: vec3f,
  axes: mat3x3f,
  half: vec3f,
  reach: f32,
  normals: ptr<function, array<vec3f, GROUNDS>>,
  counts: ptr<function, array<u32, GROUNDS>>,
  lifts: ptr<function, array<f32, GROUNDS>>,
  ofMesh: ptr<function, array<u32, GROUNDS>>,
  setKeys: ptr<function, array<array<u32, POINTS>, GROUNDS>>,
  setA: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
  setB: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
) {
  let shape = bodies[i].shape;
  // the box around the body: a box's own, or the one that holds a hull tightly, in its head
  var middle = position;
  var sizes = half;
  if (hulled) {
    let hull = hullOf(shape);
    middle = position + axes * hullTexel(hull + 2u).xyz;
    sizes = hullTexel(hull + 3u).xyz;
  }
  let spread = abs(axes[0]) * sizes.x + abs(axes[1]) * sizes.y + abs(axes[2]) * sizes.z + reach;
  let low = middle - spread;
  let high = middle + spread;
  if (any(low > meshValues.high) || any(high < meshValues.low)) {
    return;
  }
  let head = meshTexel(0u);
  let nodes = u32(head.x);
  let triangles = u32(head.z);
  var node = 0u;
  for (var step = 0u; step < nodes && node < nodes; step++) {
    let least = meshTexel(MESH_HEAD + node * 2u);
    let most = meshTexel(MESH_HEAD + node * 2u + 1u);
    if (any(least.xyz > high) || any(most.xyz < low)) {
      node = u32(least.w);
      continue;
    }
    if (most.w >= 0.0) {
      let leaf = u32(most.w);
      let start = leaf >> 3u;
      for (var t = start; t < start + (leaf & 7u); t++) {
        let a = meshTexel(triangles + t * 3u);
        let flags = u32(a.w);
        if ((flags >> MESH_OWNED) == 0u) {
          continue; // it speaks for no edge
        }
        var ends = array<vec3f, 4>(a.xyz, meshTexel(triangles + t * 3u + 1u).xyz, meshTexel(triangles + t * 3u + 2u).xyz, a.xyz);
        for (var e = 0u; e < 3u; e++) {
          if (((flags >> (MESH_OWNED + e)) & 1u) == 0u) {
            continue;
          }
          // the box of the edge itself, against that of the body
          if (any(min(ends[e], ends[e + 1u]) > high) || any(max(ends[e], ends[e + 1u]) < low)) {
            continue;
          }
          let edge = MESH_EDGE | ((t * 8u + e * 2u) & 0x07ffffffu);
          if (hulled) {
            edgeOnHull(ends[e], ends[e + 1u], edge, shape, position, axes, reach,
              normals, counts, lifts, ofMesh, setKeys, setA, setB);
          } else {
            edgeOnBox(ends[e], ends[e + 1u], edge, true, position, axes, half, reach,
              normals, counts, lifts, ofMesh, setKeys, setA, setB);
          }
        }
      }
    }
    node += 1u;
  }
}
