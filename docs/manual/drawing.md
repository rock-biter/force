---
title: What a renderer reads
group: Rendering
order: 1
---

FORCE draws nothing. The world keeps where everything is in GPU buffers, and a renderer on the same
device draws from them, with no copy: the positions never travel to the CPU and back
([decision 012](../decisions/012-renderers-read-the-gpu-buffer.md)). This page says what is in each
buffer and when a buffer is replaced by another, for any renderer. How to draw with a library is in
a page of its own:

- [three.js](./render-threejs.md);
- [WebGPU, no library](./render-webgpu.md);
- [Babylon.js](./render-babylonjs.md);
- [vgpu](./render-vgpu.md);
- [TypeGPU](./render-typegpu.md);
- [PixiJS 3D](./render-pixijs-3d.md), which reads a copy made on the GPU.

## Why the renderer must share the device

A WebGPU buffer belongs to the device that made it, and no other device can read it. If the
renderer drew with one device and FORCE simulated on another, every position would have to be
copied to the CPU and up again at every frame: 16 bytes per particle, a frame late. So you give the
world the device your renderer draws with, or the other way round
([decision 010](../decisions/010-device-from-outside.md)):

```ts
const device = await requestGPUDevice()
const world = new World({ device /* , … */ })
// then the renderer, on `device`: three.js takes it as new WebGPURenderer({ device })
```

## At every frame

Two calls, in this order: `world.update(seconds)`, with the seconds since the last frame, then your
renderer draws. Nothing to copy, nothing to wait for: one device has one queue, and the GPU runs
what it is sent in that order, so the steps that `update` sends run before the render that
follows reads their results.

```ts
world.update(seconds) // sends the steps to the GPU, and returns at once
renderer.render(scene, camera) // reads the buffers the steps wrote
```

The vertex shader of each mesh reads the world's buffers: for each copy of a sphere, the center of
its particle; for each copy of a box, the position, turn and sizes of its body. The pages of each
library show how.

## Between two steps

The world moves in steps of 1/60 s, and a screen draws when it wants. At 120 Hz every other frame
runs no step, and at 50 Hz one frame in five runs two. Draw things just where the buffers say, and
what moves at a steady speed stutters. A crate at 1 m/s, measured in Chrome 160:

| Frames a second | The picture moves, for each mm it should | With `world.alpha` |
| --- | --- | --- |
| 60, even | 1 mm | 1 mm |
| 50 | 0.8 or 1.7 mm | 1 mm |
| 120 | 0 or 2 mm | 1 mm |
| 144 | 0 or 2.4 mm | 1 mm |

`world.alpha`, from 0.23.1, is how much of a step is still [waiting to be
simulated](./a-step.md#the-time-left-over), from 0 to 1. Turn it into seconds, after `update`, and
move on what you draw by its speed:

```ts
world.update(seconds)
const ahead = world.alpha * world.step // seconds not simulated yet: less than one step
// in the vertex shader of each thing, with `ahead` as a uniform:
//   center + velocity × ahead
```

The speeds are in the same rows as the places: `world.particles.velocityBuffer` for a particle,
also of a rope or a cloth, and numbers 8 to 10 of the row of a [body](#rigid-bodies), whose spin,
12 to 14, turns it on the same way. With three.js: [between two
steps](./render-threejs.md#between-two-steps).

Good to know:

- **It changes the picture alone.** What the world simulates, and what you read from its buffers,
  is the same with it or without.
- **A `kinematic` body** drawn ahead is where you last told it to be, after 0.24.0; in a frame that ran
  no step, as near as its last speed says. So if the page draws it as a mesh of its own, where it told
  it to be, that mesh and the bodies drawn ahead agree. If the page draws the bodies as they are in
  the buffer, that mesh must be drawn behind by the same `ahead`.
- **It is a guess,** that things go on as they were going. What is about to hit does not know it yet,
  and is drawn past the surface for a frame, by less than its speed × `world.step`: a ball that
  landed at 4.3 m/s was drawn 28 mm into the floor, where the simulation had it 1.4 mm in. What is
  at rest has no speed, and does not tremble.
- **In slow motion it still works.** If you call `world.update(seconds * 0.2)`, `ahead` is in the
  world's time, as the speeds are. There it matters most: at a fifth of the speed, on a screen at
  60 Hz, four frames of five run no step.
- **A soft body given as a `shape` cannot use it:** `world.softBuffer` has no speeds.
- The other way is to blend the last two steps, which never goes past a surface but shows
  everything a step late and wants a copy of the step before. FORCE keeps no such copy
  ([decision 133](../decisions/133-the-time-left-over-is-public.md)).

## The buffers

| Buffer | Exists | One row | Rows to draw |
| --- | --- | --- | --- |
| `world.particles.buffer` | in a world started with particles | `vec4f`: the center in xyz, in meters; 1 / mass in w, in 1/kg, 0 for a particle held still | the first `world.particles.count` |
| `world.particles.sizesBuffer` | with `particles: { sizes: true }`, a rope, a cloth or a soft body, or a set of particles given a material of its own | `vec4f`: radius, name, body, out (below) | the same rows |
| `world.particles.velocityBuffer` | with particles | `vec4f`: the velocity in xyz, in m/s | the same rows |
| `world.particles.registerBuffer` | with springs: a rope, a cloth, a soft body, a tie | `u32`: for each name, the row its particle is in now | one per name |
| `world.softBuffer` | from 0.23.0, with a soft body that [holds its shape](./api-soft-body.md#drawing-a-mesh-on-it) | four `vec4` a node: where it is, and three columns that say how the body is bent there | four per node |
| `world.bodyBuffer` | after `init` | six `vec4f`, 96 bytes (below) | the first `world.bodyCount` |

All of them can be read, none written: what you write there is overwritten at the next step, or
breaks it.

## Particles

### The rows move

The world keeps its particles sorted by the cell of space they are in, so that particles near each
other in space are near each other in memory, and the GPU reads less scattered memory
([decision 033](../decisions/033-particles-in-order-by-default.md)). So a particle changes row as it
moves: the particle in row 5 now may be in row 812 after the next step. How the cells work is in
[Particles and cells](./particles-and-cells.md).

For loose particles drawn all alike this changes nothing: draw the rows from 0 to
`world.particles.count - 1`, as [Getting started](./getting-started.md) does. The mass, in w,
moves with its particle, so coloring by mass works too. The heap demo colors each particle from
light blue to red by `log(1 / w)`.

The particles that are not in the world now, sets prepared and not yet added, or removed, wait in
the rows after `count`. So if sets come and go, make the drawing for every row there is room for,
`world.particles.buffer.size / 16` (16 bytes a row), and draw the first `count` at every frame.

### What each particle is

`world.particles.sizesBuffer` holds four numbers for each particle, in the same rows as the
positions. Its name says sizes, but it holds more:

| | What |
| --- | --- |
| x | the radius, in meters |
| y | the name: a number that never changes, stored as a float |
| z | the body: 0 for a loose particle; 1 for one of the first rope, cloth or soft body added, 2 for the second, and so on |
| w | 0 or more for a particle that is in the world now: the number of its [material](./api-material.md). Less than 0 for one that is not (before 0.2.2: 0 in the world, 1 out of it) |

Without sizes, ropes, cloths, soft bodies or a set of particles with a material of its own it does not exist, and every particle has the radius the world was
made with.

### Names and the register

A rope is a chain: to draw it as a line or a tube you need its particles in order, from its first to
its last, and the rows mix them up at every step. So every particle has a *name*, a number that
never changes, and the world keeps a *register*: for each name, the row that particle is in now
([decision 036](../decisions/036-names-and-a-register.md)). Reading the register is one more step
of indirection, like reading an index buffer before the vertices.

The names are given when the world starts. Ropes, cloths and soft bodies come first, in the order
they were added; each says the name of its first particle in `first`, and particle `i` of it is
name `thing.first + i`. In a shader:

```ts
const row = register[thing.first + i] // u32
const center = positions[row].xyz
```

Sets of loose particles are named after them, but have no `first` in 0.21.1: their names are not
yours to use yet.

## Rigid bodies

`world.bodyBuffer` has a row of 24 numbers for each body (`BODY_FLOATS`), six `vec4f`, 96 bytes
([decision 066](../decisions/066-a-body-says-its-shape.md)):

| `vec4f` | Numbers | What |
| --- | --- | --- |
| 0 | 0–2 | where its center is, in meters |
| | 3 | its mass, in kg; 0 for a fixed or kinematic body |
| 1 | 4–7 | how it is turned: a quaternion, x y z w |
| 2 | 8–10 | its velocity, in m/s |
| | 11 | the engine's |
| 3 | 12–14 | its spin: radians a second, around the direction of the vector |
| | 15 | the engine's |
| 4 | 16–18 | half its sizes, in meters; a ball has its radius three times; a capsule those of the box around it, its radius, its radius plus half its length, its radius; a hull those of the box around it, from its center of mass |
| | 19 | 0 awake; 1 or 2 asleep |
| 5 | 20 | its shape: 0 a box (`SHAPE_BOX`), 1 a ball (`SHAPE_BALL`), 2 a capsule (`SHAPE_CAPSULE`, from 0.2.1); 3 or more a [convex hull](./shape-hull.md#drawing), from 0.21.0, each hull with a number of its own that `world.shapeOf(hull)` gives; below 0 a [body of several parts](./shape-compound.md#drawing), `world.shapeOf(compound)` |
| | 21 | the engine's: the row of its [material](./api-material.md) in the world's table |
| | 22 | 1 for a kinematic body |
| | 23 | its gravity scale |

For a shader in WGSL the package gives the row as a struct, in text, from 0.21.1: `BODY_WGSL`,
with the fields `position`, `mass`, `turn`, `velocity`, `spin`, `half`, `asleep`, `shape`,
`kinematic` and `gravityScale`, and three of the engine's own: `fall`, `moved` and `row`.

```ts
import { BODY_WGSL } from 'force-gpu'

const code = /* wgsl */ `
${BODY_WGSL}
@group(0) @binding(0) var<storage, read> bodies: array<Body>;
// … bodies[i].position, bodies[i].turn, bodies[i].half, bodies[i].shape
`
```

Every buffer of the world has a label that starts with `force-gpu`, from 0.21.1: `force-gpu
bodies`, `force-gpu particles`, `force-gpu register`. The browser names it in its errors.

A body keeps its row while it is in the world: the row is `body.index`. When a body is removed, its
row becomes a *hole*: a body with no size, far above the scene at y = 5000 m, that nothing meets.
The next body added takes it. So draw the first `world.bodyCount` rows, holes included: a hole has
half sizes of 0, and a shader that scales a mesh by them draws nothing there.

To draw a body: scale a mesh of its shape by the half sizes, turn it by the quaternion, and move it
to its center, in the vertex shader. A capsule is not scaled whole: its straight part takes the
body's length, `2 × (half.y − half.x)`, and its two half balls its radius, `half.x`. With three.js: [rigid bodies](./render-threejs.md#rigid-bodies).

## Ropes and cloths

A rope, a cloth or a soft body is drawn through the register: particle `i` of it is the name
`thing.first + i`, and the register gives its row now.

- **A cloth** is laid out as a three.js `PlaneGeometry`, whatever the renderer: particle `i` of a
  cloth of `columns` × `rows` is vertex `i` of a grid of `columns − 1` × `rows − 1` squares, row
  after row from the top ([Cloth](./api-cloth.md)). So the triangles of such a grid join the right
  particles, and a vertex shader only has to find where each one is.
- **A rope** is its names in order, from `rope.first` to `rope.first + rope.count − 1`: a line, or
  a tube with a ring of vertices around each particle.
- **A net or a soft body** of your own: you know which particles each line or triangle joins, since
  you gave them.

With three.js: [ropes and cloths](./render-threejs.md#ropes-and-cloths). How they are made:
[ropes, cloths and soft bodies](./ropes-and-cloths.md).

## When a buffer is replaced

A GPU buffer never changes size once it is made. So when a world needs more room, it makes new
buffers, and a renderer must read the new ones.

| Buffer | A new one | Destroyed by |
| --- | --- | --- |
| the four buffers of `world.particles` | at every `init` | `clear()`, `destroy()` |
| `world.bodyBuffer` | at an `init` that needs room for more bodies than any before | that `init`, when it ends, and `destroy()` |

While an `init` that replaces `world.bodyBuffer` waits, the old buffer is still there, and still
what `world.bodyBuffer` gives: what draws the bodies goes on drawing, and reads the new one when
`init` is done ([decision 120](../decisions/120-what-a-renderer-is-given.md)). Up to 0.21.0 the old one was destroyed as that `init`
began, and Safari refused the frames drawn meanwhile.

Between `clear()` and the next `init`, `world.particles.buffer` is `undefined`. The rule the demos
follow:

- Before `world.clear()` or `world.destroy()`, take out of the scene what reads the particles: the
  renderer would go on reading a buffer that no longer exists.
- After `await world.init()`, make the meshes of the particles again, and those of the bodies if
  `world.bodyBuffer` is not the one they read.

## Reading on the CPU

For a game you sometimes need a number on the CPU: whether a crate fell off the table. Copy the
buffer into one the CPU can map, and wait for it:

```ts
import { BODY_FLOATS, type World } from 'force-gpu'

/** The rows of the bodies as they are once the steps sent so far are done. */
async function readBodies(world: World): Promise<Float32Array> {
  const { device } = world
  const size = world.bodyCount * BODY_FLOATS * 4 // bytes
  const copy = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
  const encoder = device.createCommandEncoder()
  encoder.copyBufferToBuffer(world.bodyBuffer, 0, copy, 0, size)
  device.queue.submit([encoder.finish()])
  await copy.mapAsync(GPUMapMode.READ)
  const rows = new Float32Array(copy.getMappedRange().slice(0))
  copy.destroy()
  return rows
}

// where a body is: its row, then the first three numbers
const rows = await readBodies(world)
const y = rows[body.index * BODY_FLOATS + 1]
```

It waits for the GPU to finish every step sent so far, and the answer arrives a frame or more
late: fine now and then, not for every body at every frame. The particles' buffers can be copied
the same way, 16 bytes a row.
