# 111 · Passes of one's own for the ground

*Accepted · December 15, 2026 · The user, on Claude's proposal, after two ways were built and tried side by side, as the user had asked accepting [decision 109](./109-a-ground-written-by-a-shader.md): a pipeline of one's own for the ground, for behaviours a function cannot say ([chapter 152](../logbook/152-passes-of-ones-own.md)). Both ways stay for now: the user does not yet know which convinces more*

**Decision:** we will let who uses the engine write the heights of the ground with compute passes of their own, through a function the ground calls before each step with an encoder and the textures, `ground.compute(write)`.

## Why

The function of `ground.animate` says a height from a place and a time. It cannot read what it wrote, so it cannot dig where it dug; it cannot read the bodies, so nothing can press the ground; it cannot take two passes. Passes of one's own can: a pipeline, its bind group, and the texture of the heights as a storage texture.

Two ways to give the texture were built, and tried on the same ground, which rises 0.3 m/s and is dug in one place:

| | `ground.compute(write)`: the ground calls | `ground.texture` and `ground.wrote()`: one writes when one likes |
| --- | --- | --- |
| one step for each update | ground at 0.600 m, pit at 0.200, bodies at 0.300 m/s | the same |
| two steps for each update, as at 30 frames a second | the same | bodies at 0.13 and 0 m/s, and 7 mm off the ground |
| the time of a step | given | to work out: a step times the steps the update will run, which is not known before |
| the textures after a change of grid | given again at each call | to ask for again |
| the heights of before | kept by the engine, in the right order | the same |

Called before each step, the passes write the ground of that step, and the ground carries what lies on it from one to the next ([decision 110](./110-a-ground-that-moves-carries.md)). Written once for an update of two steps, the ground makes its whole way in the first, and the bodies read twice the speed, then none.

A pass that reads the bodies was tried with it: the ground gives way under what presses it, and a heavy ball ended in a pit 14 cm deep of its own making.

## Not chosen

- **The texture alone, with `wrote`, as the only way:** right for a change now and then, a crater at one moment; not for a ground that moves: see the table. It is built, works, and stays beside the other for now, by the user's choice, until use says which of the two is worth keeping.
- **The pipeline given to the engine,** which would bind and launch it: the engine would have to know its bind group, which is the user's.

## Consequences

- Who writes the passes makes bind groups for the textures given, and again when they are other ones.
- With passes of one's own, as with a shader, numbers given with `update` are no longer the ground: they reach the passes as `base`.
- three.js has no way to write a texture another library made: this is for compute shaders in plain WebGPU, on the world's device.

## Still open

Whether `ground.texture` and `wrote` stay in the end: settled by [decision 113](./113-one-way-to-write-the-ground-with-passes.md), they do not. A helper that makes the pipeline and the bind group from a shader, for the common case.

## Revisit if

A renderer can write a texture of ours, or nobody uses the texture alone.
