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
