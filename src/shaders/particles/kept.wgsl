// The planes kept for a substep (decision 128): what kept-ask.wgsl wrote for each particle, read
// by the levels, the rounds and finish in place of asking the ground and the mesh again. Added
// to the shaders of the particles in a world with a mesh; kept-none.wgsl in the others.

// after those of the hills and of the mesh, in the same group
@group(1) @binding(5) var keptPlanes: texture_2d<f32>;

// Where a sphere at p, of this radius, touches what particle i had under it when the substep
// began: each plane kept for it that the sphere is in. The planes come in the order they were
// kept, and after the first place with none there is no other. A particle whose center was
// behind a surface kept none, and says so with a first offset far above everything: for it the
// ground and the mesh are asked again, here.
fn keptTouches(i: u32, p: vec3f, radius: f32) -> Touches {
  var touches: Touches;
  touches.count = 0u;
  touches.mesh = 0u;
  // Clear of the hills and of the mesh: nothing to read. Most particles of a heap are, and the
  // planes of each are 64 bytes that are not near those of what it read last.
  if (underClear(p, radius)) {
    return touches;
  }
  let at = vec2u((i % KEPT_WIDE) * 4u, i / KEPT_WIDE);
  for (var k = 0u; k < 4u; k++) {
    let plane = textureLoad(keptPlanes, at + vec2u(k, 0u), 0);
    if (plane.w <= KEPT_NONE) {
      break;
    }
    if (plane.w >= -KEPT_NONE) {
      return underTouches(p, radius);
    }
    // a way out twice as long: the touch is with a mesh
    let size = dot(plane.xyz, plane.xyz);
    let normal = select(plane.xyz, plane.xyz * 0.5, size > 2.0);
    let overlap = radius - (dot(p, normal) - plane.w);
    if (overlap > 0.0) {
      touches.list[touches.count] = Touch(normal, overlap);
      if (size > 2.0) {
        touches.mesh |= 1u << touches.count;
      }
      touches.count += 1u;
    }
  }
  return touches;
}
