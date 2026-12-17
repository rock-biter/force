# 157 · Four Numbers a Texel

*December 17, 2026 · 2 min read*

**In short:** Before building convex hulls on a texture, we asked the three browsers we have whether a compute shader, a program that runs on the GPU and draws nothing, reads one of four 32-bit numbers a texel, beside 8 storage buffers and the textures of the ground. Chrome and Safari on the Mac and Safari on the iPhone all said yes.

## The story

**What was at stake.** A *convex hull*, the shape a film takes when stretched around a set of points ([chapter 156](./156-a-film-around-points.md)), is the next shape for the bodies of the engine. Its vertices, its faces, each a plane, and its edges will be kept on the GPU in a texture, not in a *storage buffer*, an array a shader reads on the GPU: a device promises a shader only 8 of those, and our shaders already read 7 or 8 ([decision 114](../decisions/114-how-a-hull-is-kept.md)). The heights of the ground are kept in a texture already, but of one number a *texel*, a point of the texture. A vertex is three numbers, a plane four. And a shader that works in Safari on the Mac may still fail on the iPhone: one of ours, with a long chain of `||`, compiled on the first and hung on the second ([chapter 069](./069-three-walls.md)). So: ask first, build after.

**The page that asks.** A phone has no console, so [the texture probe](../../examples/texture-probe/main.ts) tries by itself and writes on itself what it read. It gained three tries:

- a texture of four floats a texel, the format `rgba32float`, read with `textureLoad`, the `texelFetch` of GLSL, all four channels;
- the same of four whole numbers, `rgba32uint`, for lists of indices;
- the real case: a shader with 7 storage buffers to read and one to write, the three textures of a ground with hills, and a texture of hulls 256 texels wide. It reads from a buffer where a hull starts, texel 5000, then its 32 vertices in a loop, and gives the one farthest along a direction, which is what the test of two hulls does many times over. The list is one long row folded into the rows of the texture, and these vertices lie across the end of one row and the start of the next, so the fold is tried too. The page does the same search in JavaScript and compares.

**What they said.**

| | Chrome 160, Mac | Safari 26.3.1, Mac | Safari 27.2, iPhone |
| --- | --- | --- | --- |
| four floats a texel | ok | ok | ok |
| four whole numbers a texel | ok | ok | ok |
| 8 buffers, ground, hulls | ok, vertex 30 | ok, vertex 30 | ok, vertex 30 |

The farthest vertex is number 30 for all three and for JavaScript, at 0.99672 along the direction; the three browsers differ from the seventh digit on, as 32-bit floats do. The user opened the page on the phone, from the website, and sent back its text. The times the page shows are not a measure: one run, and the clock of a page on the phone moves in steps of 1 ms.

## What we take away

- A choice that rests on what a device can do is asked of the device first: a page of an hour, before a week of building.
- The probe page is worth keeping: each new use of a texture adds a try to it, and the old ones run again.
- "It reads" is not "it is fast". What a loop of reads from a texture costs against one from a buffer is not known.

## Open questions

- The cost of reading a hull from a texture, against a buffer: to measure when two hulls can collide.
- Other phones: one iPhone is all we tried. Our benchmark page, which people run on their own devices, could ask this of each one day.

## Next step

The first step of building: a hull made on the CPU, kept in a texture, against walls, boxes and other hulls.
