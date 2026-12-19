// A world whose ground has no hills, or that has no ground: bodies-ground.wgsl with nothing to
// find, and the two functions of the ground that bodies.wgsl names. No texture.

fn findGround(i: u32) {
}

fn groundRow() -> u32 {
  return 0u;
}

// With no ground under it, a point is as low as its height says.
fn groundGap(point: vec3f, center: vec3f) -> f32 {
  return point.y;
}

fn hillRidges(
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
}
