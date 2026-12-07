// What properties-move.wgsl copied into the spare buffer goes back into the real one, row by row.
// Two passes, because a pass cannot read a buffer while other threads write it.

@group(0) @binding(0) var<storage, read> movedProperties: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> properties: array<vec4f>;
// How many particles are in the world, the first rows (decision 087), and how many rows this
// shader runs over: the first two numbers of the params of common.wgsl.
struct Rows {
  present: u32,
  rows: u32,
}
@group(0) @binding(2) var<uniform> rows: Rows;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x;
  if (row >= rows.rows) {
    return;
  }
  properties[row] = movedProperties[row];
}
