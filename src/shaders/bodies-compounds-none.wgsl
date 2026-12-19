// A world with no body made of several parts: nothing of bodies-compounds.wgsl is compiled.
fn compoundPair(i: u32, j: u32, reach: f32) {
}

fn compoundWall(
  i: u32,
  plane: vec4f,
  reach: f32,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> u32 {
  return 0u;
}

fn compoundLowest(
  i: u32,
  locals: ptr<function, array<vec3f, 8>>,
  names: ptr<function, array<u32, 8>>,
  radii: ptr<function, array<f32, 8>>,
) {
}

fn compoundEdges(
  i: u32,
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

fn compoundRidges(
  i: u32,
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
