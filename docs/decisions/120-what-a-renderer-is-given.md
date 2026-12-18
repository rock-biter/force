# 120 · What a renderer is given

*Accepted · December 18, 2026 · The user, after three renderers more drew a world and each asked for the same small things ([chapter 172](../logbook/172-three-other-renderers.md)); built in [chapter 173](../logbook/173-a-struct-a-label-a-buffer-that-lasts.md)*

**Decision:** we will give who draws a world three things: the row of a body as a WGSL struct in text, `BODY_WGSL`; a label that starts with `force-gpu` on every buffer of the world; and a buffer of the bodies that, when `init` replaces it, lasts until that `init` ends.

## Why

A renderer reads the world's buffers on the same device ([decision 012](./012-renderers-read-the-gpu-buffer.md)). Writing the pages for WebGPU with no library, Babylon.js and vgpu showed what that costs by hand:

- **The row.** Each page retyped the 24 numbers of a body, in order, as a struct of its own. If the row changes, each breaks with no error: a box drawn with its speed as its size.
- **The label.** An error of the GPU said `[Buffer (unlabeled)]`: ours or one's own, nobody could tell.
- **The buffer.** An `init` that needs more room destroyed the old buffer as it began, then waited for shaders to compile. Frames are drawn in that wait, and a frame that reads a destroyed buffer is refused: by Safari 26.3 in 3 runs of 3, and by Chrome 160 too. With the old buffer kept, neither refuses any.

## Not chosen

- **The engine's shaders made from the same text.** One source, no test to hold two together; but the shaders are files read whole, and a struct pasted in by code would be the first exception. A test compares the fields of the two instead.
- **Names for the offsets** (`BODY_TURN = 4`). They serve a shader that reads the buffer as an array of `vec4f`, and a struct serves it better.
- **A call when a buffer is replaced.** A renderer compares `world.bodyBuffer` with the one it reads, after `init`: one line, and no new thing to learn.
- **Hiding the bodies during `init`,** as the pages said: a rule for every user to know, where the engine can keep it from being needed.

## Consequences

- The names of the fields of a row are now public: `position`, `turn`, `half`, `shape`. Changing one breaks who uses it, with an error of the shader, which is better than none.
- For the length of an `init` that replaces them, the buffers of the bodies are on the GPU twice.
- The row has three fields that are the engine's own, `fall`, `moved` and `row`: they are in the text, and said to be the engine's.

## Still open

- The buffers of the particles are still destroyed by `clear()`, at once: who draws them stops before.
- `world.bodyBuffer` throws before the first `init`, where `world.particles.buffer` is undefined.
- Triangles for a body of several parts, as a hull has; what the world needs of a device, as a constant.
