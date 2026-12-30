// A world with no joint: nothing of bodies-joints.wgsl is compiled, and the passes over the
// bodies ask for nothing.
fn hasJoints(i: u32) -> bool {
  return false;
}

fn joined(i: u32, j: u32) -> bool {
  return false;
}

fn joinedAway(i: u32) -> u32 {
  return FAR;
}

fn joinedAwake(i: u32) -> bool {
  return false;
}
