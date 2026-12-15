# 105 · The heights of the ground in a texture

*Accepted · December 15, 2026 · The user, on Claude's proposal, after six ideas in chat and reading how six engines build a ground of heights ([chapter 145](../logbook/145-a-ground-with-hills.md))*

**Decision:** we will keep the heights of a ground on the GPU in a texture of one 32-bit float a point (`r32float`), read by the compute shaders with `textureLoad`, and not in a storage buffer.

## Why

No shader of ours may use more than 8 storage buffers ([decision 052](./052-room-to-spare-in-every-shader.md)), and those that meet the ground are full or one short: the rounds of particles with sizes use 8, the pass where particles meet bodies 7, the pass that finds the contacts of bodies 7. Textures are counted apart, 16 for a shader on our Mac. In Chrome with no window a compute shader read such a texture and gave the numbers back exact ([chapter 145](../logbook/145-a-ground-with-hills.md)). `textureLoad` takes a column and a row and filters nothing: we want the heights as they are, since the triangles are ours to make. And a grid of heights is an image: it is what a renderer already holds.

## Not chosen

- **A storage buffer of its own:** a ninth buffer in the rounds.
- **A place in a buffer we have,** as three-avbd keeps heights in its buffer of shapes, with passes of its own for the ground: we have no such buffer, and the particles would need the same passes again.
- **Heights of 16 bits,** as PhysX, Jolt and three-avbd can: half the memory, and a step of height to choose. The format that reads 16 bits as a height from 0 to 1 (`r16unorm`) needs a feature not every device has; 1025 × 1025 floats are 4 MB.
- **A filtered sample:** it gives a curved square, not two triangles, and floats of 32 bits cannot be filtered without a feature.

## Consequences

- Shaders that meet the ground gain a binding that is not a buffer: the first texture in the engine.
- The largest ground is as large as a texture can be: 8192 a side on our Mac.
- A renderer can draw from the same texture.

## Still open

Whether the engine takes a texture the user made, or only numbers.

Settled on December 15, 2026, with the page `examples/texture-probe/`: Chrome 158 and Safari 26.3.1 on the Mac, and Safari 27.2 on the user's iPhone, all read the texture and give the same numbers, also from a shader with 8 storage buffers beside it and a ground of 1025 × 1025 points; each allows 16 textures a shader and 8192 points a side. None of the three makes a texture of `r16unorm`.

## Revisit if

A device we care for does not read it, or grounds need more points than a texture holds.
