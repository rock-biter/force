# 172 · Three Other Renderers

*December 18, 2026 · 4 min read*

**In short:** The manual said how to draw a world with three.js only. Now it has a page for WebGPU with no library, one for Babylon.js and one for vgpu, each with an example that runs in Chrome and in Safari. All three work with the engine as it is. What would have made them easier to write is small, and the same for all three.

## The story

**What we wanted.** FORCE, the engine, draws nothing: it leaves positions in GPU buffers, and a renderer on the same *device* (the object that stands for the GPU in WebGPU, and owns its memory) reads them in a vertex shader, with no copy ([decision 012](../decisions/012-renderers-read-the-gpu-buffer.md)). That was proven with three.js alone. The question of the day, from the user: does it hold for other renderers as it is, or must the engine expose more? Three agents wrote a page each, in parallel, and each had to run what it wrote.

**Two things every renderer must do.** Share the device, and read in its shaders a buffer it did not make, which WebGPU calls binding it. Each library answers them its own way:

| | the device | a buffer of the world |
| --- | --- | --- |
| three.js r187 | takes ours | a line that writes in a list three.js keeps for itself |
| WebGPU, no library | ours | as any buffer of one's own |
| Babylon.js 9.40 | makes its own: the world is made on it, `engine._device` | a class of 20 lines over its public `StorageBuffer` |
| vgpu 0.6 | takes ours, `initFromDevice(device)` | `draw.set({ centers: buffer })`, public |

Babylon.js cannot be given a device, so the order turns: Babylon first, then `new World({ device })` on the device it made. That works because the world needs no more of a device than any device gives, no larger limit and no optional feature. vgpu, a small library by Vercel Labs where one writes the shaders and it runs them, is the only one where both answers are in the public API.

**With no library** the page is twice as long as the others: the camera matrix, the sphere, the depth texture and the pass that draws (a *render pipeline*: a vertex and a fragment shader with their fixed settings) are all written out. It is also the page that shows what three.js had been doing for us.

**The same word tripped two agents.** Both named the buffer that says where a particle is now `register`, as the manual does. WGSL, the shader language of WebGPU, keeps that word for itself: `'register' is a reserved keyword`. Each page now says so.

**Safari found two things Chrome let pass.** A constant given to a pipeline from outside (an `override`), used by the vertex shader alone, failed in Safari through vgpu: "Fragment library could not be created". The constant said which shape a pipeline draws, a box, a ball or a capsule; it is now written into the shader's text. And when `world.init()` replaces the buffer of the bodies it destroys the old one at once, while frames are still drawn during the wait: Safari refuses those frames, 3 times out of 3, where Chrome said nothing. The pages hide the bodies during `init`. It was seen with Babylon.js, and is the engine's own.

**Two choices made on the way, for the user to confirm.** Babylon's types and three.js's both declare WebXR, and clash inside `node_modules`: `tsconfig.json` now has `skipLibCheck`, which stops TypeScript from checking the libraries' own type files. And `vgpu` brings two packages that run a script when installed, to fetch a native WebGPU for Node; a page in a browser uses neither. It was installed with the scripts off, and `package.json` says never to run them.

## What we take away

- The engine is enough as it is: device from outside, three buffers, a few numbers. With three.js, four renderers now prove it, not one.
- What every page had to do by hand is retype the row of a body in WGSL, 24 numbers in a fixed order. If the row changes, each breaks without a word. That row as a WGSL struct, exported as text by the package, is the first thing worth adding.
- Our buffers have no label: an error of the GPU says `[Buffer (unlabeled)]`, and one cannot tell ours from one's own.
- A library that takes a device from outside is rarer than we thought: of the four, three.js and vgpu do it in public.
- Run it in Safari. Both faults of the day passed in Chrome.

## Open questions

- Should `init` destroy the old buffer of the bodies only when it is done?
- A compound has no triangles of its own to draw, as a hull has. Not tried in any of the three.
- No page was opened on a phone. Ropes, hulls and compounds were drawn only with no library, and compounds not even there.
- The first program of the manual drops a block of 1000 particles. One agent saw some of its layers fly up to 4.7 m in the first second, read from the buffer, with and without drawing. Not looked into.

## Sources

- [Babylon.js, "Writing shaders for WebGPU in WGSL"](https://doc.babylonjs.com/setup/support/webGPU/webGPUWGSL), and the code of `@babylonjs/core` 9.40.0.
- [vgpu](https://vgpu.sh), by Vercel Labs: the docs and types inside the packages `vgpu` and `@vgpu/wgsl` 0.6.0.

## Next step

With the user: what to expose of the list above, then the pages for TypeGPU and PixiJS 3D.
