// A world with no mesh: the function of kept.wgsl, with no planes kept, so that the shaders of
// the particles are written once. A ground with hills is asked each time: it answers in a few
// reads, and planes kept of it cost as much as they spare (chapter 187). No texture, and no pass
// that asks.

fn keptTouches(i: u32, p: vec3f, radius: f32) -> Touches {
  return underTouches(p, radius);
}
