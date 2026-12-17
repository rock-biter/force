// A world with no hull: nothing of bodies-hulls.wgsl is compiled, and the pass that finds the
// contacts never asks for it.
fn hullPair(
  i: u32,
  j: u32,
  reach: f32,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> Found {
  return Found(vec3f(), 0u);
}

fn roundHull(
  rounded: u32,
  hulled: u32,
  roundIsA: bool,
  reach: f32,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> Found {
  return Found(vec3f(), 0u);
}
