# 175 · A Copy That Stays on the GPU

*December 18, 2026 · 3 min read*

**In short:** The manual says how to draw a world with PixiJS 3D, the last renderer asked for, with an example that runs in Chrome and in Safari. It is the first that cannot read the world's buffers: it lets us write only pieces of a shader, and takes no buffer from outside. So the world's numbers, a row for each particle or body, are copied at every frame, buffer to buffer on the GPU, into the numbers PixiJS 3D keeps for each copy of a mesh.

## The story

**Which PixiJS 3D.** FORCE, the engine, draws nothing: it keeps a *world*, the scene it simulates, in buffers on the GPU, and a renderer, the library that draws, reads them. The user asked for a page on "PixiJS 3D". On npm, `pixi3d` is a package of 2023 by someone else. The one meant is `@pixi/3d`, by the PixiJS team, and [its page](../manual/render-pixijs-3d.md) is written for it: version 0.1.0, its first, on a repository that had a change the same morning. As [TypeGPU](./174-shaders-in-typescript.md) does, it comes with pages written for AI agents, and they give the same warning: the API is new, read these files.

**The two questions, and the first no.** Two questions tell whether a renderer can draw a world of FORCE. Does it take a device, the handle to the GPU, that exists? PixiJS makes its own, so the world is made on PixiJS's, as with Babylon.js. Does it read a buffer it did not make? No. PixiJS 3D has a scene, lights, shadows and materials, as three.js has, and no place for a whole shader: only a *shader bit*, a piece of WGSL, the shader language of WebGPU, that it puts into its own shader. A bit reads a few values of its material, and textures: no buffer of the world.

**What a bit can read.** It reads one more thing. A `BatchedMesh3D`, a *batch*, draws many copies of a mesh in one draw, as a three.js `InstancedMesh`, and each copy can have a few `vec4`, four numbers, of its own, which a bit reads as `instance.<name>`. The public way to fill them is from JavaScript. That would mean reading the positions back from the GPU first, which arrives a frame or more late: the very trip the engine was built to avoid.

**Reading how it is made.** The code of `@pixi/3d` says where those numbers live: on WebGPU, in one buffer on the GPU, a row for each copy. A row of the world's particles is four numbers too. And WebGPU has a command that copies bytes from one buffer to another without leaving the GPU:

```ts
const target = renderer.buffer.getGPUBuffer(batch.batch.instanceStoreBuffer.buffer)
encoder.copyBufferToBuffer(world.particles.buffer, 0, target, offset * 4, count * 16)
```

So each frame the world moves on, its rows are copied into the batch's, and PixiJS 3D draws, with a bit that adds each copy's `vec4` to the corners of a sphere. Here `offset` is where the batch's rows start and `count` the number of particles. `instanceStoreBuffer` is the one name in those two lines that PixiJS 3D marks as internal.

**The bodies.** A rigid body is a row of 24 numbers: where it is, how it is turned, half its width, height and depth, its shape. A batch takes only `vec4` fields, so the row is six of them, and a check at the start throws if PixiJS 3D lays them out in another order than the world's. One batch draws boxes, balls, capsules and cones, since each copy can have a geometry of its own: something no other renderer's page of the manual does in one draw.

**It ran at once.** As the example of TypeGPU had, at its first start the example drew everything, lit by PixiJS 3D's own materials. 4 starts in Chrome 160 run headless, with no window, and 3 in Safari 26.3.1, each with a restart of the world, the page counting the blue pixels of the particles and the brown ones of the bodies: no error and no warning.

**What it costs.** 16 bytes a particle and 96 a body, copied at every frame: not timed. And PixiJS 3D believes every copy is where the batch is, so what it works out from places is wrong: shadows, which its pages say do not run bits, culling, picking. The page says to leave the first two off and not to trust the third.

## What we take away

- "The renderer reads the world's buffer" had held for five ways to draw, four libraries and WebGPU alone. The sixth shows the next best thing: a copy that never leaves the GPU.
- A scene library gives lights and materials for free and takes away the shader. What is gained and what is lost are the same thing.
- When the public way goes through the CPU, the code of the library says whether there is another. Here it was one field away.
- A library at version 0.1.0 with one internal name in our page: the page says so in its first paragraph.

## Open questions

- What does the copy cost, with 100 000 particles, against a renderer that copies nothing?
- Would PixiJS 3D take a buffer from outside for a batch's fields, if asked? It would make the copy and the internal name go.
- Not tried: PixiJS given a device of ours, where here it makes its own, shadows received, ropes and cloths as surfaces, bodies of several parts, a phone.

## Sources

- [pixijs/3d](https://github.com/pixijs/3d): its README, and the files that come with `@pixi/3d` 0.1.0 on npm: `skills/pixijs-3d/SKILL.md`, its references on custom shaders, instancing and geometry, and the code of its batches in `dist/core/`.
- The types of `pixi.js` 8.23.0 for its WebGPU device and buffers.

## Next step

With the user: the renderers asked for are done. Meshes that do not move, to study together in chat first.
