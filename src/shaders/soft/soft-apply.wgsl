// Every node takes the pushes the contacts added up for it. `clear`: before a substep looks for
// contacts, the count of those of each node starts again from nothing.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> nodes: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> sums: array<i32>;

fn take(i: u32) {
  let sum = vec3i(sums[i * 4u], sums[i * 4u + 1u], sums[i * 4u + 2u]);
  if (any(sum != vec3i(0))) {
    nodes[i] = vec4f(nodes[i].xyz + vec3f(sum) / UNITS, nodes[i].w);
    sums[i * 4u] = 0;
    sums[i * 4u + 1u] = 0;
    sums[i * 4u + 2u] = 0;
  }
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.nodes) {
    take(id.x);
  }
}

@compute @workgroup_size(64)
fn clear(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.nodes) {
    sums[id.x * 4u + 3u] = 0;
  }
}
