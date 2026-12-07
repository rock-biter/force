// The address book, step 7, only when the particles are kept in the order of the book: what
// book-move.wgsl copied into the spare buffers goes back into the real ones, row by row. Two
// passes, because a pass cannot read a buffer while other threads write it.

@group(0) @binding(0) var<storage, read> movedPositions: array<vec4f>;
@group(0) @binding(1) var<storage, read> movedPredicted: array<vec4f>;
@group(0) @binding(2) var<storage, read> movedLevels: array<u32>;
@group(0) @binding(3) var<storage, read_write> positions: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> predicted: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> levels: array<u32>;
// How many particles are in the world, the first rows (decision 087), and how many rows this
// shader runs over: the first two numbers of the params of common.wgsl.
struct Rows {
  present: u32,
  rows: u32,
}
@group(0) @binding(6) var<uniform> rows: Rows;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x;
  if (row >= rows.rows) {
    return;
  }
  positions[row] = movedPositions[row];
  predicted[row] = movedPredicted[row];
  levels[row] = movedLevels[row];
}
