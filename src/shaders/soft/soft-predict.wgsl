// Every node goes on by its speed and gravity: `main` for a small step; `ahead` for the whole
// substep, only to see what the bodies will be near at its end.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> start: array<vec4f>; // xyz, and 1 / its mass
@group(0) @binding(2) var<storage, read> velocities: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> nodes: array<vec4f>;

fn go(i: u32, h: f32) {
  let x = start[i];
  var v = vec3f(0.0);
  if (x.w > 0.0) {
    v = velocities[i].xyz + gravityAt(x.xyz) * h;
  }
  nodes[i] = vec4f(x.xyz + v * h, x.w);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.nodes) {
    go(id.x, params.h);
  }
}

@compute @workgroup_size(64)
fn ahead(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.nodes) {
    go(id.x, params.whole);
  }
}
