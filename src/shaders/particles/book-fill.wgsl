// The address book, step 5: every particle takes the last free row of its cell's part, with
// atomicSub, the ticket machine run backward (it returns the value from before, like atomicAdd),
// and writes its own number there. When all are in, `ends` holds where each part begins.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> ends: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> book: array<u32>;
// As in book-count.wgsl: w is less than 0 for a particle that is not in the world.
@group(0) @binding(4) var<storage, read> properties: array<vec4f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.rows) {
    return;
  }
  let cells = arrayLength(&ends) - 1u;
  var cell = cells;
  if (params.rows == params.present || properties[i].w >= 0.0) {
    cell = slot(cellOf(positions[i].xyz), cells);
  }
  book[atomicSub(&ends[cell], 1u) - 1u] = i;
}
