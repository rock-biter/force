// What a particle touches beside walls: a ground with hills (ground.wgsl), a mesh that does not
// move (mesh.wgsl), or both in one world. Added after the two, or after what stands for them.

// Where a sphere at p touches what is under it: at most four ways out, the deepest, whichever
// of the two they are with.
fn underTouches(p: vec3f, radius: f32) -> Touches {
  var touches = groundTouches(p, radius);
  // a particle is put back in front of a face it is behind by less than its radius
  meshTouches(&touches, p, radius, radius, p);
  return touches;
}

// Whether a sphere at p is clear of both: higher than the hills near it, or beside them, and
// outside the box around the mesh. One read of a small texture at most, where `underTouches`
// may walk a tree.
fn underClear(p: vec3f, radius: f32) -> bool {
  return groundClear(p, radius) && meshClear(p, radius);
}

/** µ between the particles' one material and what the touch at this place is with. */
fn underFriction(touches: Touches, place: u32) -> f32 {
  if ((touches.mesh & (1u << place)) != 0u) {
    return meshFriction();
  }
  return groundFriction();
}

/** The material of what the touch at this place is with, as its row in the table of pairs. */
fn underRow(touches: Touches, place: u32) -> u32 {
  if ((touches.mesh & (1u << place)) != 0u) {
    return meshRow();
  }
  return groundRow();
}
