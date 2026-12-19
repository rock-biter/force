// A mesh that does not move (decision 121), and how a particle meets it (decision 122). Added to
// the shaders of the particles in a world that has one; mesh-none.wgsl is added in the others,
// with the same functions that find nothing. A particle meets the triangles of a mesh as it
// meets those of a ground with hills, by the nearest point of each (touch.wgsl). What differs is
// how the triangles near it are found, and how an edge is known to be one.
//
// The mesh is in one texture, four numbers a texel, as src/mesh.ts writes it: a head, a tree of
// boxes, the triangles. MESH_WIDE and MESH_HEAD are written before this code by who compiles it.

struct MeshValues {
  low: vec3f,    // the low corner of the box around the whole mesh, in meters
  friction: f32, // µ between the mesh and the one material of the particles, where they have one
  high: vec3f,   // its high corner
  row: u32,      // the mesh's material, as its row in the table of pairs
  // How far behind a face a thing is still put back in front of it, in meters, whatever it is:
  // 0 for a mesh with things on both sides of it, a meter or more for a floor.
  thickness: f32,
}
// After the three of a ground with hills, in the same group.
@group(1) @binding(3) var<uniform> meshValues: MeshValues;
@group(1) @binding(4) var meshData: texture_2d<f32>;

const MESHED = true;          // this world has a mesh: mesh-none.wgsl says false
const MESH_BOTH = 8u;         // in the flags of a triangle: it is met from both sides

/** The texel of the mesh at this place in the list. */
fn meshTexel(at: u32) -> vec4f {
  return textureLoad(meshData, vec2u(at % MESH_WIDE, at / MESH_WIDE), 0);
}

// Where a sphere at p, of this radius, touches the triangle a b c. `flags` says which of its
// edges count as edges, ab, bc and ca as 1, 2 and 4, and with 8 that it is met from both sides.
// An overlap of 0 or less is no touch.
//
// By the nearest point of the triangle. On its face, the way out is the normal of the face. On
// an edge that counts, a ridge or the rim of the mesh, it is the way from the nearest point to
// the sphere: the sphere goes around the edge. On an edge that does not, the seam of two
// triangles that lie flat or the bottom of a valley, it is the normal of the face again: or a
// sphere that slides over the seam would be pushed aside by it (a ghost collision).
//
// A triangle has one side, the one its corners turn counterclockwise seen from. A sphere whose
// center is behind it, by `behind` at most, is put back in front: it went in a little, and the
// face is the way out. For a particle `behind` is its radius. A point of a rigid body is put
// back, while within its reach of the face, if the body's `center` is in front of the face; with
// the center behind it too, only within how far the point can have gone in a step. Behind it and off its face, past an edge that counts, it is beside
// the mesh or under its rim, and this triangle says nothing: the face it is in front of does.
fn touchMesh(
  p: vec3f,
  radius: f32,
  behind: f32,
  center: vec3f,
  a: vec3f,
  b: vec3f,
  c: vec3f,
  flags: u32,
  nearest: ptr<function, f32>,
  deepest: ptr<function, vec4f>,
) -> Touch {
  let near = nearestOn(p, a, b, c);
  let out = p - near.point;
  let far = length(out);
  var normal = normalize(cross(b - a, c - a));
  var above = dot(p - a, normal);
  // Right behind a face of one side, under it and not past its rim: how far, the least of all
  // such faces. Of the faces a thing is behind, only the nearest is the way out.
  let under = (flags & MESH_BOTH) == 0u && near.part == 0u && above < 0.0;
  if (under) {
    *nearest = min(*nearest, -above);
  }
  if (above < 0.0 && (flags & MESH_BOTH) != 0u) {
    normal = -normal;
    above = -above;
  }
  // Farther behind the face than a thing gets by going into it in a step, and its center is
  // behind the face too: it is on the other side of the mesh, under a bridge or over the far
  // face of a thin wall, and this face is not its business. With its center in front, it is a
  // corner of a body that sank into the face: it is put back, while within its reach.
  let beyond = above < -behind && dot(center - a, normal) <= 0.0;
  if (far >= radius || beyond) {
    // But a mesh that was given a thickness puts back what is within it behind a face: from
    // the nearest such face alone, which `meshTouches` knows when all have been tried.
    if (under && -above <= meshValues.thickness && -above < (*deepest).w) {
      *deepest = vec4f(normal, -above);
    }
    return Touch(vec3f(0.0), 0.0);
  }
  let onFace = Touch(normal, radius - above);
  if (near.part == 0u || far == 0.0) {
    return onFace;
  }
  // The edges the nearest point is on: one, or the two that meet at a corner.
  var first = near.part - 1u;
  var second = first;
  if (near.part > 3u) {
    first = near.part - 4u;        // the corner a is on ab and ca, b on bc and ab, c on ca and bc
    second = (near.part - 2u) % 3u;
  }
  // At a corner one edge that counts is enough: past the end of a ridge the sphere is beside
  // the mesh, whatever the other edge is, the seam across a flat face or another ridge.
  let sharp = (flags & (1u << first)) != 0u || (flags & (1u << second)) != 0u;
  if (!sharp) {
    // the plane of the face, for a sphere that reaches the triangle, not one that asks beyond
    if (!reallyTouches(far, radius)) {
      return Touch(vec3f(0.0), 0.0);
    }
    return onFace;
  }
  if (above < 0.0) {
    return Touch(vec3f(0.0), 0.0);
  }
  return Touch(out / far, radius - far);
}

// Where a sphere at p touches the mesh. The tree of boxes is walked from its root with one
// number, the node it is at: a node whose box the sphere's box misses says where to go on, past
// all that is under it; any other is followed by its first child, or, after a leaf, by whatever
// comes next. The triangles of the leaves it reaches are tried one by one, and what they give
// is kept with the touches already there, those of a ground with hills.
fn meshTouches(touches: ptr<function, Touches>, p: vec3f, radius: f32, behind: f32, center: vec3f) {
  let head = meshTexel(0u);
  let nodes = u32(head.x);
  let triangles = u32(head.z);
  // As far as the sphere reaches, and no farther for a mesh with a thickness: the box of a
  // triangle in the tree holds what is behind it within that thickness, as src/mesh.ts made it,
  // so a thing deep behind a face finds it all the same.
  let low = p - vec3f(radius);
  let high = p + vec3f(radius);
  // away from the whole mesh: nothing to walk
  if (any(low > meshValues.high) || any(high < meshValues.low)) {
    return;
  }
  var nearest = 1e30;                  // the least a face it is right behind is from it
  var deepest = vec4f(0.0, 0.0, 0.0, 1e30); // and the nearest such face out of its reach
  var node = 0u;
  // never more steps than there are nodes: each step goes forward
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
        let b = meshTexel(triangles + t * 3u + 1u);
        let c = meshTexel(triangles + t * 3u + 2u);
        keepFrom(touches, touchMesh(p, radius, behind, center, a.xyz, b.xyz, c.xyz, u32(a.w), &nearest, &deepest), true);
      }
    }
    node += 1u;
  }
  // within the thickness of the mesh behind a face, and no face nearer: put back in front of it
  if (deepest.w < 1e29 && deepest.w <= nearest + 0.0001) {
    keepFrom(touches, Touch(deepest.xyz, radius + deepest.w), true);
  }
}

/** Whether a sphere at p is clear of the mesh: outside the box around all of it. */
fn meshClear(p: vec3f, radius: f32) -> bool {
  return any(p - vec3f(radius) > meshValues.high) || any(p + vec3f(radius) < meshValues.low);
}

/** µ between the mesh and the one material of the particles, and the mesh's material. */
fn meshFriction() -> f32 {
  return meshValues.friction;
}
fn meshRow() -> u32 {
  return meshValues.row;
}
