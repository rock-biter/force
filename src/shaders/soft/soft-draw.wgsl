// For who draws: where each node is, and how the body is bent around it, once a step. Three
// columns: where one meter along x, y and z of the body at rest goes, from the nodes beside it.
// A mesh drawn on the body takes its points from the nodes and its normals from the columns: see
// `SoftBody.skin`.

struct Drawn {
  place: vec4f,
  x: vec4f,
  y: vec4f,
  z: vec4f,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> start: array<vec4f>;
@group(0) @binding(2) var<storage, read> beside: array<i32>; // six for each node, -1 for none
@group(0) @binding(3) var<storage, read> rests: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> drawn: array<Drawn>;

fn along(i: u32, axis: u32) -> vec3f {
  let before = beside[i * 6u + axis * 2u];
  let after = beside[i * 6u + axis * 2u + 1u];
  let low = select(i, u32(before), before >= 0);
  let high = select(i, u32(after), after >= 0);
  let far = rests[high][axis] - rests[low][axis];
  return (start[high].xyz - start[low].xyz) / max(far, 1e-9);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.nodes) {
    return;
  }
  drawn[i] = Drawn(
    vec4f(start[i].xyz, 1.0),
    vec4f(along(i, 0u), 0.0),
    vec4f(along(i, 1u), 0.0),
    vec4f(along(i, 2u), 0.0),
  );
}
