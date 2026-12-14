// The address book, step 1: every particle adds 1 to the counter of its cell's slot, and nothing
// else.
// The address book is the other way to keep the grid (chapter 024): not 4 places per cell, but one
// long list of all the particles, sorted by cell, so a cell is never full. Only when the list of
// neighbours is made again.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> counts: array<atomic<u32>>;
// Read only in the steps after particles came or left: w is less than 0 for one that is not in the world.
@group(0) @binding(3) var<storage, read> properties: array<vec4f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.rows) {
    return;
  }
  // which slot a cell has is said by cells-grid.wgsl or cells-table.wgsl; one that is not in the
  // world goes to the last, after every cell, so that it ends after every particle that is
  let cells = arrayLength(&counts) - 1u;
  var cell = cells;
  if (params.rows == params.present || properties[i].w >= 0.0) {
    cell = slot(cellOf(positions[i].xyz), cells);
  }
  atomicAdd(&counts[cell], 1u);
}
