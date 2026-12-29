// The hand that holds a soft body (decision 093): particles/grab.wgsl, for the nodes of a lattice.
// Each node held goes toward where it was from the handle when it was taken, a share of the way,
// and half a cube at most in a substep, so that the hand gives way to what stands in between.

struct Handle {
  at: vec3f,  // where the handle is in this substep, in meters
  pull: f32,  // the share of the way a node of weight 1 covers in a substep, from 0 to 1
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> nodes: array<vec4f>;
@group(0) @binding(2) var<storage, read> grabbed: array<vec4f>; // xyz from the handle, w the weight
@group(0) @binding(3) var<uniform> handle: Handle;
@group(0) @binding(4) var<storage, read> rests: array<vec4f>; // w: its body
@group(0) @binding(5) var<storage, read> softs: array<Soft>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.nodes) {
    return;
  }
  let hold = grabbed[i];
  // the pull is for a substep: a part of it in each small step
  let share = hold.w * (1.0 - pow(1.0 - min(handle.pull, 0.999), 1.0 / params.steps));
  if (nodes[i].w == 0.0 || share <= 0.0) {
    return;
  }
  var shift = (handle.at + hold.xyz - nodes[i].xyz) * share;
  let far = length(shift);
  let most = 0.5 * softs[u32(rests[i].w)].side / params.steps;
  if (far > most) {
    shift *= most / far;
  }
  nodes[i] = vec4f(nodes[i].xyz + shift, nodes[i].w);
}
