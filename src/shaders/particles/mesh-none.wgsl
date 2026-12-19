// A world with no mesh: the functions of mesh.wgsl, which find nothing, so that the shaders of
// the particles are written once. No buffer, no texture.

const MESHED = false;

fn meshTouches(touches: ptr<function, Touches>, p: vec3f, radius: f32, behind: f32, center: vec3f) {
}

fn meshClear(p: vec3f, radius: f32) -> bool {
  return true;
}

fn meshFriction() -> f32 {
  return 0.0;
}
fn meshRow() -> u32 {
  return 0u;
}
