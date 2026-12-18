---
title: Low-level exports
group: API
order: 12
---

> **These are the engine's inside.** The package exports them because some demos and lab pages
> build on them: the page of the crates runs the passes of the bodies with its own options, the lab
> of the heaps runs the passes of the particles. They follow the shaders, and **will change without
> notice**, in any version. Most users need only the [World](./api-world.md) and the things it
> holds.

The world is made of two engines that share a device: the passes of the rigid bodies, and the
passes of the particles, which ropes, cloths and soft bodies use too. A *pass* is one compute shader
run over every body or every particle; a step is more than a hundred of them, in order
([A step, from start to end](./a-step.md)). These exports make those passes and their buffers
directly, with no world around them.

## Functions and classes

| Export | What it is for |
| --- | --- |
| `makeBodyPasses(device, options)` | Makes the buffers and compiles the passes of the rigid bodies, for a fixed number of them; returns a `BodyPasses`, which writes rows, runs whole steps, and gives the body buffer. Async. |
| `makeParticlePipelines(device, options)` | Compiles the shaders of the particles, in the variants a scene asks for: sizes, springs, meeting bodies. Async. A world makes them once, and uses them again at every restart that needs the same ones. |
| `makeParticlePasses(device, pipelines, options)` | Makes the buffers of a scene of particles, ropes and cloths, from the numbers it is given, and encodes their steps; returns a `ParticlePasses`. |
| `Bodies` | The table of the bodies on the CPU: a row of `BODY_FLOATS` numbers for each, holes where bodies left, and the rows to write on the GPU before the next steps. No GPU. |
| `writeBody(row, options)` | Writes one body, as `BodyOptions` say it, in a row of 24 numbers as the GPU holds it. Throws `RangeError` as `new Body` does. |
| `pairTable(materials, mix, pairs)` | The friction and the bounce of every two materials, as the shaders read them: four numbers for the rows a and b, at a × `MATERIALS` + b. Throws `RangeError` if the rule gives a number that cannot be. No GPU. |
| `makeGroundTextures(device, columns, rows)` | Makes the textures of a ground with hills on the GPU, with nothing in them yet; returns `GroundTextures`, which also writes heights into them. A world makes its own: `ground.compute` gives yours the textures, as a [`GroundStep`](./api-walls.md#passes-of-your-own). |
| `gravityTable(gravity)` | A gravity as the shaders read it: how many sources, and 8 numbers for each of the 8 places. Throws `RangeError` for a gravity that cannot be. |

## Numbers

| Export | Value | What it is |
| --- | --- | --- |
| `BODY_FLOATS` | 24 | Numbers in a row of the body buffer: six `vec4f`, 96 bytes. A renderer needs it: see [What a renderer reads](./drawing.md#rigid-bodies). |
| `BODY_WGSL` | a string | From 0.21.1. A row of the body buffer as a WGSL `struct Body`, for the shader of who draws: see [What a renderer reads](./drawing.md#rigid-bodies). |
| `SHAPE_BOX`, `SHAPE_BALL`, `SHAPE_CAPSULE` | 0, 1, 2 | The shape of a body, as its row says it. The capsule from 0.2.1. A hull is 3 or more, a compound below 0, one number each: [`world.shapeOf`](./api-world.md#properties) gives it. |
| `WALLS` | 6 | Walls a world can have, the ground among them. |
| `MATERIALS` | 32 | Materials a world can have, its own among them. |
| `LINKS` | 20 | Neighbours a body can have, in passes made with the default: `makeBodyPasses({ neighbours })` takes another number from 0.21.0, and the passes say it in `neighbours` and `slots`. |
| `SLOTS` | 30 | Sets of contacts of a body: one for each neighbour, one for each wall, and from 0.21.0 one for each slope of a ground with hills (`GROUNDS`); 26 up to 0.2.2. |
| `SET_WORDS` | 8 | Numbers in a set of contacts: a normal, how many contacts, where the first is, and the friction and the bounce of the two things' materials. |
| `CONTACT_FLOATS` | 16 | Numbers in one contact. |
| `NONE` | `0xffffffff` | "Nothing" in a buffer of whole numbers: no neighbour, no set. |
| `GROUNDS` | 4 | From 0.21.0. Slopes of a ground with hills a body can touch at once: a set of contacts each, after those of the walls. |
| `MAX_ROUNDS` | 12 | The most rounds of pushes between particles in a substep. |

## Types

| Type | What it is |
| --- | --- |
| `BodyPasses`, `BodyPassesOptions` | what `makeBodyPasses` returns, and takes |
| `ParticlePipelines`, `ParticlePipelinesOptions` | what `makeParticlePipelines` returns, and takes |
| `ParticlePasses`, `ParticlePassesOptions` | what `makeParticlePasses` returns, and takes |
| `Link` | one spring as the passes take it: two particle names, its group, its rest length, whether it resists folding, its compliance in m/N, its damping |
| `ParticleNet` | a cloth as a sheet, for the trial of its surface |
| `Profile` | a GPU timer and the names of the passes it times |
| `BodyChange` | a row of `Bodies` to write on the GPU before the next steps, and what changed in it |
| `GroundOnGpu`, `GroundTextures` | a ground with hills as the passes take it: its grid and its textures |
| `WovenThing` | `Rope \| Cloth \| SoftBody`: what a [tie](./api-soft-body.md#ties) joins |

The options of these functions, and what each returned member does, are documented in the source,
in `src/body-passes.ts`, `src/particle-pipelines.ts`, `src/particle-passes.ts` and `src/bodies.ts`.
Some options there are trials that the world does not use.
