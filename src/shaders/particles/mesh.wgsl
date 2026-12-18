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
// face is the way out. For a particle `behind` is its radius. For a point of a rigid body, whose
// radius here is grown by how near a contact is made, it is less than that radius: only how far
// in the point can have gone. Behind it and off its face, past an edge that counts, it is beside
// the mesh or under its rim, and this triangle says nothing: the face it is in front of does.
fn touchMesh(p: vec3f, radius: f32, behind: f32, a: vec3f, b: vec3f, c: vec3f, flags: u32) -> Touch {
  let near = nearestOn(p, a, b, c);
  let out = p - near.point;
  let far = length(out);
  if (far >= radius) {
    return Touch(vec3f(0.0), 0.0);
  }
  var normal = normalize(cross(b - a, c - a));
  var above = dot(p - a, normal);
  if (above < 0.0 && (flags & MESH_BOTH) != 0u) {
    normal = -normal;
    above = -above;
  }
  // farther behind the face than a thing gets by going into it: it is on the other side of the
  // mesh, under a bridge or inside a wall, and this face is not its business
  if (above < -behind) {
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
fn meshTouches(touches: ptr<function, Touches>, p: vec3f, radius: f32, behind: f32) {
  let head = meshTexel(0u);
  let nodes = u32(head.x);
  let triangles = u32(head.z);
  let low = p - vec3f(radius);
  let high = p + vec3f(radius);
  // away from the whole mesh: nothing to walk
  if (any(low > meshValues.high) || any(high < meshValues.low)) {
    return;
  }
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
        keepFrom(touches, touchMesh(p, radius, behind, a.xyz, b.xyz, c.xyz, u32(a.w)), true);
      }
    }
    node += 1u;
  }
}

/** µ between the mesh and the one material of the particles, and the mesh's material. */
fn meshFriction() -> f32 {
  return meshValues.friction;
}
fn meshRow() -> u32 {
  return meshValues.row;
}
