---
title: Getting started
group: Start
order: 2
---

In this page you install FORCE, make a world with a ground and a block of 1000 particles, start it,
and move it on at every frame. Drawing it depends on your renderer: the end of the page points to a
page for each, with the whole program ready to copy.

Here is the same scene, in a box, with the number of particles and their friction to try:

[A first world](../../examples/docs/live/first-world/ "live")

## Install

```sh
npm install force-gpu
```

FORCE simulates, and draws nothing: you draw with a renderer of your choice, on the same GPU device.
The examples of this manual draw with three.js, as the demos do.

## What you need

- **A browser with WebGPU.** See
  [where it is available](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status).
- **A page on HTTPS, or on localhost.** On plain `http://` the browser hides WebGPU:
  `navigator.gpu` is missing. This matters when you open your dev server from a phone on the same
  Wi-Fi.
- **With TypeScript 5**, also install [`@webgpu/types`](https://www.npmjs.com/package/@webgpu/types),
  for the names `GPUDevice`, `GPUBuffer` and the others.

FORCE counts in meters, seconds and kilograms, with Y pointing up; the one exception is how much a
spring gives, in millimeters per newton. Gravity is 9.81 m/s² down the Y axis unless you say
otherwise.

## A first world, step by step

### 1. A device

In WebGPU every buffer, shader and texture is made from a *device*: a handle on the GPU, the way a
WebGL context is in three.js. A buffer made with one device cannot be used by another one. So the
world and the renderer must share one device: then the renderer draws the particles straight from
the buffer where the world moves them, and nothing travels through the CPU
([decision 010](../decisions/010-device-from-outside.md)).

```ts
import { requestGPUDevice } from 'force-gpu'

const device = await requestGPUDevice()
```

`requestGPUDevice` throws a `WebGPUUnavailableError` when the browser has no WebGPU, or no GPU it
can use: catch it to show a message to the user. See [Device](./api-device.md).

Another way works too: give the world no device, and it requests its own in `init`; then make the
renderer with it, `new WebGPURenderer({ device: world.device })`. Taking the device three.js made
for itself is possible only through a property three.js does not document,
`renderer.backend.device`, and the demos never do it.

### 2. A world

```ts
import { Ground, World } from 'force-gpu'

const world = new World({
  device,
  ground: new Ground(), // a flat floor at y = 0
  particles: { radius: 0.1 }, // this world holds particles, each a sphere of 10 cm radius
})
```

Without `ground`, a world has no floor, and what nothing holds falls for ever. Without
`particles`, it holds only rigid bodies. Every particle of this world has the same radius, 0.1 m.
Making a world asks nothing of the GPU yet: it is a list of what you want, as a three.js `Scene`
is before the first render.

### 3. Particles

A particle is given with four numbers: where it starts, x, y and z in meters, and 1 / its mass, in
1/kg. A particle of 1 kg has 1, one of 2 kg has 0.5, and 0 is a particle that never moves. They go
one after the other in a `Float32Array`, as a `BufferAttribute` of item size 4.

```ts
import { Particles } from 'force-gpu'

const SIDE = 10 // particles along each side of the block: 1000 in all
const GAP = 0.21 // meters from one center to the next: a diameter, and 1 cm of air
const positions = new Float32Array(SIDE ** 3 * 4)
for (let i = 0; i < SIDE ** 3; i++) {
  const jitter = () => (Math.random() - 0.5) * 0.01 // so that no particle is exactly on another
  positions.set(
    [
      ((i % SIDE) - (SIDE - 1) / 2) * GAP + jitter(),
      1 + Math.floor(i / (SIDE * SIDE)) * GAP, // the lowest layer 1 m up
      ((Math.floor(i / SIDE) % SIDE) - (SIDE - 1) / 2) * GAP + jitter(),
      1, // 1 / mass: 1 kg each
    ],
    i * 4,
  )
}
world.add(new Particles({ positions }))
```

That is a block 2 m wide, its lowest layer 1 m above the ground. A world can be given many sets of
particles, rigid bodies, ropes and cloths in the same way, with `world.add`.

### 4. Start

```ts
await world.init()
```

`init` is where the GPU comes in: the world keeps room in GPU memory for everything it was given,
writes the particles there, and compiles the shaders it needs. The *shaders* are the programs
that move things, run on the GPU; *compiling* them turns their text into code for your graphics
card, as three.js does with a material's shaders the first time it draws it. It takes a moment, the first time
most of all. After it, the world can step, and `world.particles.buffer` holds the particles. What
happens in what order is in [The life of a world](./world-lifecycle.md).

### 5. Move it on at every frame

`update` takes the time that passed since the last frame, in seconds. `requestAnimationFrame` (and
three.js's `setAnimationLoop`) gives the time since the page opened, in milliseconds: take the
difference between two frames, and divide it by 1000.

```ts
let last: number | undefined
function frame(now: number) {
  // seconds since the last frame: 0 the first time, a tenth of a second at most after a pause
  const seconds = last === undefined ? 0 : Math.min((now - last) / 1000, 0.1)
  last = now
  world.update(seconds) // the world moves on
  // … then your renderer draws: see below
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
```

The world moves in fixed steps of 1/60 s. `update` spends the time of your frame in whole steps,
keeps what is left for the next frame, and returns how many steps it ran. At 60 frames a second
that is one step per frame; on a 120 Hz screen, one frame in two runs none. After a slow frame it
runs 4 steps at most, and the time beyond is dropped: the simulation falls behind for a moment,
rather than freezing the page to catch up. See [A step, from start to end](./a-step.md).

The steps are sent to the GPU, and `update` returns without waiting for them.

## Drawing it

FORCE draws nothing: a renderer on the same device draws from the world's buffers, with no copy.
How depends on the renderer. Pick yours:

- [three.js](./render-threejs.md), with `WebGPURenderer`: a complete program to copy, with this
  very scene, about 100 lines. Start here if you know three.js.
- [WebGPU, no library](./render-webgpu.md): a render pipeline of your own, nothing to install.
- [Babylon.js](./render-babylonjs.md), with `WebGPUEngine`.
- [vgpu](./render-vgpu.md).
- [TypeGPU](./render-typegpu.md): the shaders in TypeScript.
- [PixiJS 3D](./render-pixijs-3d.md), with its own lights and materials.

What any renderer reads, whatever the library, is in [What a renderer reads](./drawing.md).

## Next

- [What a renderer reads](./drawing.md): every buffer a renderer can read, and when it changes.
- [three.js](./render-threejs.md): drawing particles, rigid bodies, ropes and cloths.
- [World](./api-world.md): every option of a world, and every method.
- [Body](./api-body.md), [Rope](./api-rope.md), [Cloth](./api-cloth.md): the other things a world
  holds.
- [The life of a world](./world-lifecycle.md) and [a step](./a-step.md): how the engine works
  inside, to know which setting to change and why.
