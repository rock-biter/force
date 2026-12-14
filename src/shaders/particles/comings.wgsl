// Sets of particles that come into a world while it runs, or leave it (decision 087). A set is a
// run of names, numbers that never change while the rows of the particles do (decision 036): so
// every row looks at its own name, and at the sets that come or go at this step.
//
// One that comes takes the place and the speed it starts from, kept by its name in `origins`,
// and is marked in its properties as in the world; one that leaves is marked as out. The address
// book of the next steps then puts those in first and the others after them (book-count.wgsl),
// and the passes run over those in alone.

// The sets, four numbers each: the first name, how many names, 1 if it comes in or 0 if it
// leaves, and one unused. The first four numbers say how many sets there are, in x.

const NO_LEVEL = 0xffffffffu;

@group(0) @binding(0) var<uniform> ops: array<vec4u, 17>;
@group(0) @binding(1) var<storage, read_write> properties: array<vec4f>; // y: the name, w: 1 if out
@group(0) @binding(2) var<storage, read_write> positions: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> velocities: array<vec4f>;
// Where each name starts and how fast: two vec4f each, written when its set comes in.
@group(0) @binding(4) var<storage, read> origins: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> levels: array<u32>;
@group(0) @binding(6) var<storage, read_write> otherLevels: array<u32>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x;
  if (row >= arrayLength(&positions)) {
    return;
  }
  let name = u32(properties[row].y);
  for (var k = 0u; k < ops[0].x; k++) {
    let op = ops[k + 1u];
    if (name < op.x || name >= op.x + op.y) {
      continue;
    }
    if (op.z == 1u) {
      positions[row] = origins[name * 2u];
      velocities[row] = origins[name * 2u + 1u];
      levels[row] = NO_LEVEL;
      otherLevels[row] = NO_LEVEL;
      // In the world, the last property is the particle's material; out of it, less than 0:
      // −w − 1, which turns one into the other both ways (decision 101).
      if (properties[row].w < 0.0) {
        properties[row].w = -properties[row].w - 1.0;
      }
    } else if (properties[row].w >= 0.0) {
      properties[row].w = -properties[row].w - 1.0;
    }
  }
}
