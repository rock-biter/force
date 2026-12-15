# 108 · A ground given other heights while the world runs

*Accepted · December 15, 2026 · The user, on Claude's proposal, after asking for a ground whose size, fineness and heights can change, and whether giving them from the CPU is right for a ground moved at every frame ([chapter 149](../logbook/149-a-ground-given-again.md))*

**Decision:** we will let a ground with hills be given other heights, and another grid or size, with `ground.update`, from numbers on the CPU, the world writing them before its next steps; and work out on the GPU what the engine derives from the heights, so that a shader can one day write them with no CPU.

## Why

The user wants a ground whose size and fineness are set freely, an image loaded in its place, and later a ground dug and raised as things move on it, or moved at every frame by a noise. [Decision 104](./104-a-ground-with-hills-as-a-grid-of-heights.md) had the ground fixed for the life of its world.

Giving numbers again is all the first three need, and is simple: the heights are copied, written in their texture, and a compute pass works out the second texture, the highest height near each point. Then every body wakes and finds its contacts with the ground again, and what is under the new ground is put back on it, which the engine did already. Measured with 20 000 particles on the ground, a step with the heights given again costs about 1 ms more up to 257 × 257 points, and about 15 ms more at 1025 × 1025, of which 12 are JavaScript making a million numbers.

So from the CPU it is right for an image, a slider, a change now and then, and for a small ground moved at every frame; not for a large one. That one wants a shader that writes the texture. The second texture is therefore made by a compute pass already, and the first can be written by one: what is missing for that road is only to let a shader of the user's write it.

A compute shader that writes a texture of 32-bit floats, and one that works out a second texture from it, on a ground of 1025 × 1025 points: tried with `examples/texture-probe/` on Chrome 158 and Safari 26.3.1 on the Mac, and on Safari 27.2 on the user's iPhone, with the same numbers on all three (December 15, 2026).

## Not chosen

- **Only on the GPU, now:** right for a ground moved at every frame, but `heightAt` on the CPU would no longer know the heights, and three.js cannot write a texture of ours any more than it can read a buffer of ours ([decision 012](./012-renderers-read-the-gpu-buffer.md)). Later.
- **A new world for a new ground:** what lies on it is lost.
- **The second texture on the CPU,** as first built: 5 passes over every point in JavaScript at every change, and a road closed to a shader.

## Consequences

- When this was built, to the engine the ground moved all at once, and gave no speed to what lies on it: a ground that rose under a crate found the crate inside it, and put it out slowly. Since [decision 110](./110-a-ground-that-moves-carries.md) a ground of the same grid and size carries what lies on it.
- Walls stay where they are: a ground made wider needs its walls given again, with `clear` and `init`.
- A level ground cannot be given heights: its world compiled no shader that reads them.
- Squares narrower than the radius of the particles are refused at the line that asks for them.

## Still open

A shader of the user's that writes the heights. The speed of the ground, for what lies on it. Giving only a part of the grid. A ground in pieces, or one that moves with what is looked at.

## Revisit if

A ground moved at every frame is wanted on more than a few hundred points a side.
