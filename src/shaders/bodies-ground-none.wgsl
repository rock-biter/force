// A world whose ground has no hills, or that has no ground: bodies-ground.wgsl with nothing to
// find, and the two functions of the ground that bodies.wgsl names. No texture.

fn findGround(i: u32) {
}

fn groundRow() -> u32 {
  return 0u;
}

// With no ground under it, a point is as low as its height says.
fn groundGap(point: vec3f) -> f32 {
  return point.y;
}
