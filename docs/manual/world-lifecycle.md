---
title: The life of a world
group: How the engine works
order: 1
---

Think of a level of a game. You place the crates, the ropes and the walls; you start it; the
player plays; the level starts again; the player leaves. A `World` goes through the same times,
and each one allows some calls and refuses others.

![The states of a world: not started, starting, running, and gone](./figures/world-states.svg)

## Made

```js
import { Ground, World } from 'force-gpu'

// device: a GPUDevice, see Getting started
const world = new World({ device, ground: new Ground(), particles: { radius: 0.1 } })
```

`new World` asks nothing of the GPU. It only checks the numbers it is given, and throws a
`RangeError` for one that cannot be, such as a radius of 0. Some choices are made here for good:
the radius of the particles, whether they have sizes, the length of a [step](./a-step.md), how
many neighbours a body can have (`neighbours`), the room for contacts (`contactsPerBody`), the
[colors](./rigid-bodies.md#colors) and the iterations of the bodies, and in a world without
particles its [substeps](./a-step.md#substeps). The pages linked say what each of these is.

## Filled

Then you give the world its things, each made with `new`:

- `world.add(thing)` for what is there from the start: a `Body`, a set of `Particles`, a `Rope`,
  a `Cloth`, a `SoftBody`, a `Wall`, a [`Joint`](./joints.md) between two bodies.
- `world.prepare(thing)` for a body or a set of particles that will enter only later, as a ball
  thrown in the middle of the game. Walls, ropes, cloths and soft bodies cannot wait outside.
- `world.tie(one, i, other, j)` for a spring between particle `i` of a rope, a cloth or a soft
  body and particle `j` of another: both must have been added. See [ropes, cloths and soft bodies](./ropes-and-cloths.md#ties-between-them).
- `world.remove(thing)`, here, takes back what was given.

Why announce what comes later? The world keeps its things in *buffers*, blocks of GPU memory like
the array of a three.js `BufferAttribute`, and a buffer never changes size once it is made. The world
keeps room from the start for everything it will ever hold, as an `InstancedMesh` of three.js is
made for a most and draws a count of it ([decision 081](../decisions/081-a-world-is-filled-then-started.md)).
And its *compute shaders*, the programs that run the physics on the GPU, are compiled only for what
the world holds: with no rope, no shader of springs.

## Started

```js
await world.init()
```

`init` does, in order:

1. It requests a GPU device, if none was given.
2. It keeps room for every body added or prepared, and compiles the shaders of the bodies: the
   first time, and again only when it needs more room than before, or when hulls or compounds
   come in that the last shaders were not made for.
3. It compiles the shaders of the particles: those for particles of one size, or those for
   several sizes when the world has sizes, ropes, cloths or soft bodies, or a set of particles
   with a material of its own ([decision 088](../decisions/088-ropes-and-cloths-choose-the-shaders-for-sizes.md)).
4. It lays out the ropes, cloths and soft bodies, now that it knows the radius: their particles
   come first in the buffers, then the sets added, then the sets prepared, which wait after all
   the others ([decision 087](../decisions/087-present-particles-first.md)).
5. It sorts the springs into [groups](./springs.md#groups-that-share-no-particle), and picks 3 substeps if there is a cloth and you did not say
   how many.

While `init` is on its way, the world takes nothing: `add`, `prepare`, `tie` and `remove` throw.
A `clear` in that time stops the start, and `init` rejects.

## Running

```js
// world: a World, filled and started as above; renderer, scene, camera: three.js
function frame(seconds) {
  world.update(seconds) // runs as many fixed steps as the time holds
  renderer.render(scene, camera)
}
```

`update` advances the world by the real time of a frame and returns how many steps it ran: see
[the step](./a-step.md). `run(n)` runs `n` steps now, whatever the time. The steps are sent to
the GPU, and nothing waits for them to finish.

While it runs you can:

- change settings with `world.set({ friction, rolling, restitution, mix, gravity, substeps })` and
  `world.particles.set({ ... })`, from the next step on;
- command a body: `moveTo`, `turnTo`, `place`, `reset`, `reshape`, `gravityScale`. A command does nothing at
  once: it is written on the GPU before the next steps;
- let in a body or a set that was prepared, with `world.add`, and take it out with `remove`;
- let in a joint, also one made just now, if the world started with one, take it out, or change how
  it holds with [`joint.set`](./api-joint.md#set);
- grab a rope, a cloth or a soft body with [`world.grab`](./api-world.md#grab);
- give a [ground with hills](./api-walls.md#a-ground-with-hills) other heights, or have a shader
  write them.

A body that leaves keeps its row, as a hole with no size that nothing meets and a renderer draws
as nothing; the next body to enter fills it. A set of particles that leaves is moved after all the
others at the next step, and the [passes](./a-step.md#the-passes-in-order) no longer run over it. Up to 16 sets can come or go
between two steps ([decision 087](../decisions/087-present-particles-first.md)).

What the world cannot do yet while it runs: take a thing that was never added or prepared, take
a rope, a cloth or a soft body in or out, make a tie, move a wall
([decision 086](../decisions/086-walls-stay-where-they-are.md)).

A tower of crates built touching sinks for a moment at the start, since no [contact](./rigid-bodies.md#a-contact-and-its-three-rules) has yet
learned the weight above it. `world.rehearse(20)`, after `init`, runs 20 steps and puts the bodies back where
they were each time, while their contacts keep what they learned. Those steps are not counted.

## Cleared

`world.clear()` takes every thing out: the world is again as before `init`, and you fill it and
start it again ([decision 083](../decisions/083-starting-again-and-the-room-that-grows.md)). The
things keep how they were last told to be, and can be given again. The buffers of the particles go
with `clear`, and every `init` makes new ones. The buffer of the bodies stays, unless an `init`
needs room for more bodies than before: then it is made again, larger. So a renderer must look at
`world.particles.buffer` after every `init`, and at `world.bodyBuffer` too. The steps already run
stay counted in `world.stepCount`.

## Destroyed

`world.destroy()` frees the GPU memory, and the device too if FORCE requested it. A device you
gave stays yours. The world cannot be used after.

## What each call does, by state

| Call | Before `init` | While `init` runs | After `init` |
| --- | --- | --- | --- |
| `add` | any thing | throws | a prepared thing, or one added and removed; a joint |
| `prepare`, `tie` | yes | throws | throws |
| `remove` | takes it back | throws | a body, a joint or a set; not ropes, cloths, soft bodies, walls |
| `init` | starts it | throws | throws: `clear` first |
| `update` | runs nothing, returns 0 | runs nothing | runs the steps |
| `run` | throws | throws | runs the steps |
| `set` | kept for the start (`substeps` throws in a world without particles) | kept | from the next step (the same) |
| `clear` | empties it | stops the start | back to before `init` |
| `destroy` | yes | yes | yes |
