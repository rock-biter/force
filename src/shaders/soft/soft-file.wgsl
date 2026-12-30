// The cubes filed in a grid, so that a point finds those near it. Only the outer ones, those the
// surface goes through and the layer under them: nothing gets deeper than that in a substep, and
// deeper still the nearest of them answers. Each cube is filed in every cell its box
// reaches, grown a little, and by how far the cube goes in the substep. A point then reads the
// cell it is in, and the one it goes to. Two passes, with the prefix sum of the address book
// between them (particles/book-blocks.wgsl): the first makes the boxes and counts, the second
// writes. The buffer `grid` begins with where the part of each cell begins, and then has the parts.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> cubes: array<Cube>;
@group(0) @binding(2) var<storage, read> nodes: array<vec4f>; // where the substep begins
@group(0) @binding(3) var<storage, read_write> counts: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> grid: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read> ahead: array<vec4f>; // where each would be at its end
@group(0) @binding(6) var<storage, read> softs: array<Soft>;

const SPAN = 3; // a cube reaches 4 cells along each side at most: one stretched more is cut short
const AROUND = 0.15; // how far around itself a cube is filed, in cubes, if it does not move

struct Cells {
  low: vec3i,
  high: vec3i,
}
fn cellsOf(k: u32) -> Cells {
  let reach = max(params.reach, AROUND * softs[cubes[k].body].side) + cubes[k].low.w;
  let first = vec3i(floor((cubes[k].low.xyz - reach) / params.width));
  let last = vec3i(floor((cubes[k].high.xyz + reach) / params.width));
  return Cells(first, min(last, first + SPAN));
}

@compute @workgroup_size(64)
fn count(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= params.cubes || (cubes[k].outer & 1u) == 0u) {
    return;
  }
  var low = vec3f(1e30);
  var high = vec3f(-1e30);
  var goes = 0.0;
  for (var c = 0u; c < 8u; c++) {
    let node = cubes[k].corners[c];
    let p = nodes[node].xyz;
    low = min(low, p);
    high = max(high, p);
    goes = max(goes, distance(p, ahead[node].xyz));
  }
  cubes[k].low = vec4f(low, goes);
  cubes[k].high = vec4f(high, 0.0);
  let cells = cellsOf(k);
  for (var z = cells.low.z; z <= cells.high.z; z++) {
    for (var y = cells.low.y; y <= cells.high.y; y++) {
      for (var x = cells.low.x; x <= cells.high.x; x++) {
        atomicAdd(&counts[slotIn(vec3i(x, y, z), params.slots)], 1u);
      }
    }
  }
}

@compute @workgroup_size(64)
fn fill(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.cubes || (cubes[id.x].outer & 1u) == 0u) {
    return;
  }
  let cells = cellsOf(id.x);
  let room = arrayLength(&grid);
  for (var z = cells.low.z; z <= cells.high.z; z++) {
    for (var y = cells.low.y; y <= cells.high.y; y++) {
      for (var x = cells.low.x; x <= cells.high.x; x++) {
        // each part is filled from its end backward: at the end the number says where it begins
        let at = params.slots + atomicSub(&grid[slotIn(vec3i(x, y, z), params.slots)], 1u);
        if (at < room) {
          atomicStore(&grid[at], id.x);
        }
      }
    }
  }
}
