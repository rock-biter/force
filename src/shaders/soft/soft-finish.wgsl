// The end of a small step, and of a substep.
//
// `main`: the speed of a node is how far it moved in the small step, as for a particle
// (particles/finish-limit.wgsl), cut to so many cubes a substep.
//
// `late`: what the particles pushed the nodes by, once for the whole substep, is a move and a speed.
//
// `last`: the drag; and a node that hardly moved in the substep stays where it was (decision 064).

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> nodes: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> start: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> velocities: array<vec4f>;
@group(0) @binding(4) var<storage, read> rests: array<vec4f>; // w: its body
@group(0) @binding(5) var<storage, read> softs: array<Soft>;
@group(0) @binding(6) var<storage, read> origins: array<vec4f>; // where the substep began
@group(0) @binding(7) var<storage, read_write> sums: array<i32>;
@group(0) @binding(8) var<storage, read> drifts: array<Drift>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.nodes) {
    return;
  }
  let x = start[i];
  let p = nodes[i];
  if (x.w == 0.0) {
    start[i] = vec4f(p.xyz, 0.0);
    return;
  }
  var v = (p.xyz - x.xyz) / params.h;
  // a body held by a rigid one goes as fast as that takes it, and so much faster or slower
  let body = u32(rests[i].w);
  let drift = drifts[body];
  let carried = drift.velocity + cross(drift.spin, p.xyz - drift.center.xyz);
  let most = params.speed * softs[body].side / params.whole;
  let speed = distance(v, carried);
  if (speed > most) {
    v = carried + (v - carried) * (most / speed);
  }
  velocities[i] = vec4f(v, 0.0);
  start[i] = vec4f(p.xyz, x.w);
}

@compute @workgroup_size(64)
fn late(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.nodes) {
    return;
  }
  let sum = vec3i(sums[i * 4u], sums[i * 4u + 1u], sums[i * 4u + 2u]);
  if (any(sum != vec3i(0))) {
    let shift = vec3f(sum) / UNITS;
    start[i] = vec4f(start[i].xyz + shift, start[i].w);
    velocities[i] = vec4f(velocities[i].xyz + shift / params.whole, 0.0);
    sums[i * 4u] = 0;
    sums[i * 4u + 1u] = 0;
    sums[i * 4u + 2u] = 0;
  }
}

@compute @workgroup_size(64)
fn last(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.nodes || start[i].w == 0.0) {
    return;
  }
  let was = origins[i];
  let soft = softs[u32(rests[i].w)];
  let row = u32(soft.row);
  let least = params.stills[row / 4u][row % 4u]
    * length(gravityAt(was.xyz)) * params.whole * params.whole;
  // not where a part of it is held: such a body hangs from it, and does not lie on anything
  if (soft.held == 0u && distance(start[i].xyz, was.xyz) < least) {
    start[i] = was;
    velocities[i] = vec4f(0.0);
    return;
  }
  // w: how fast it went over the whole substep, for a body with a part held; the others are stopped
  // above, and have no need of it: see `ahead` in soft-predict.wgsl
  velocities[i] = vec4f(
    velocities[i].xyz / (1.0 + params.drag * params.whole),
    select(1e9, distance(start[i].xyz, was.xyz) / params.whole, soft.held != 0u),
  );
}
