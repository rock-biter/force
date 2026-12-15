// A world whose ground has no hills, or that has no ground: the functions of ground.wgsl, which
// find nothing, so that the shaders of the particles are written once. No buffer, no texture.

struct Touch {
  normal: vec3f,
  overlap: f32,
}
struct Touches {
  count: u32,
  list: array<Touch, 1>,
}

fn groundTouches(p: vec3f, radius: f32) -> Touches {
  var touches: Touches;
  touches.count = 0u;
  return touches;
}

fn groundTouchesIn(p: vec3f, radius: f32, span: i32) -> Touches {
  var touches: Touches;
  touches.count = 0u;
  return touches;
}

fn groundUnder(p: vec3f) -> vec4f {
  return vec4f(0.0);
}

fn groundClear(p: vec3f, radius: f32) -> bool {
  return true;
}

fn groundDepth(p: vec3f) -> vec4f {
  return vec4f(0.0);
}

fn groundFriction() -> f32 {
  return 0.0;
}
fn groundRow() -> u32 {
  return 0u;
}
