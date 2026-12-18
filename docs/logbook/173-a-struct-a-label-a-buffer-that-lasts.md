# 173 · A Struct, a Label, a Buffer That Lasts

*December 18, 2026 · 3 min read*

**In short:** The three renderers of the last chapter each asked the engine for the same small things. They are built: the row of a body as text to paste in a shader, a name on every buffer of the world, and an old buffer that lasts until its replacement is ready, where Safari had refused the frames drawn in between. Checked in Chrome and in Safari, against the engine as it was.

## The story

**What was asked.** FORCE, the engine, draws nothing: it keeps a *world*, the scene it simulates, in buffers on the GPU, and a renderer, the library that draws, reads them in a shader of its own. Writing the pages for WebGPU with no library, Babylon.js and vgpu ([chapter 172](./172-three-other-renderers.md)) showed three things done by hand each time. The user asked for all three, then a new version of the package ([decision 120](../decisions/120-what-a-renderer-is-given.md)).

**The row as text.** A rigid body is a row of 24 numbers in a buffer: where it is, how it is turned, its half sizes, its shape. A shader in WGSL, the shader language of WebGPU, reads such a row as a `struct`, as GLSL would, and each page had typed that struct again, with names of its own. Now the package has it as a string, `BODY_WGSL`, to paste where the shader's text begins:

```ts
const code = `${BODY_WGSL}
@group(0) @binding(0) var<storage, read> bodies: array<Body>;`
// then bodies[i].position, bodies[i].turn, bodies[i].half, bodies[i].shape
```

The engine's own shaders have the same struct in their files. So that the two cannot part, a test reads both and compares their fields, name by name, and counts that they make 24 numbers. The examples with no library and with vgpu now use it: a few lines less in each, and no name to make up. The one of Babylon.js still reads the row as six `vec4f`, by their place.

**A name on every buffer.** WebGPU lets a buffer carry a `label`, a name that does nothing but appear in errors. Ours had none. The first proof came by itself, while checking the buffer that lasts, below: where Chrome had said `[Buffer (unlabeled)] used in submit while destroyed`, it now says `[Buffer "force-gpu bodies"]`.

**A buffer that lasts.** A buffer on the GPU never changes size. When a world starts again with more bodies than it had room for, `world.init()`, the call that starts it, makes a larger one, and the renderer must then read that. `init` used to destroy the old one first and then wait, for shaders to compile; the page goes on drawing in that wait, from a buffer that is gone. Both browsers refuse such a frame, and Safari says so loudest. Now the old buffer stays, and is still what `world.bodyBuffer` gives, until `init` ends: the renderer draws the old picture meanwhile, and reads the new buffer after.

**Checked** in Chrome with a page made for it: a world with one body, started again with 40. During the wait the old buffer was read twice with no error, and `world.bodyBuffer` was still the old one; after it, it was another, the old one answered as destroyed, and the world ran 30 steps with 40 bodies.

**And in Safari, against the engine as it was.** A second page draws a triangle for each frame from the buffer of the bodies, into a texture, and goes on while a world of 1 body starts again with 40. It runs with the engine of today or with a copy of the one of version 0.21.0. Three runs each, in Safari and one in Chrome:

| | frames drawn in the wait | 0.21.0 | now |
| --- | --- | --- | --- |
| Safari | 16 or 17 | `Invalid CommandEncoder`, 3 runs of 3 | no error, 3 of 3 |
| Chrome | 6 | all 6 refused: `used in submit while destroyed` | no error |

So Chrome had not let it pass, as we thought: it refused each frame too, as a warning in its console that our page did not show. In both, a frame drawn from the old buffer after `init` is refused, as it should: the old one is gone by then.

## What we take away

- The best list of what a library lacks comes from using it from outside, three times, by three who had not written it.
- The struct is written twice, in the package's text and in the engine's shaders. That is fine while a test compares the two, and it was less to build than making one from the other.
- A label costs nothing and is read only on the worst day. That is the day it is wanted.
- "Destroy, then wait" is a different thing from "wait, then destroy" as soon as someone else holds what is destroyed.

## Open questions

- The buffers of the particles are still destroyed at once by `clear()`.

## Next step

With the user: version 0.21.1, then the pages for TypeGPU and PixiJS 3D.
