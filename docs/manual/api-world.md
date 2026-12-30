---
title: World
group: API
order: 1
---

A `World` holds everything that is simulated: rigid bodies, particles, ropes, cloths, soft bodies,
walls, and a ground. It moves them on the GPU one fixed step at a time. You fill it, start it with
`init`, then call `update` at every frame ([decision 081](../decisions/081-a-world-is-filled-then-started.md)).

```ts
import { Body, Ground, Particles, World } from 'force-gpu'

const world = new World({ device, ground: new Ground(), particles: { radius: 0.1 } })
world.add(new Body({ shape: { box: [1, 1, 1] }, position: [0, 3, 0], density: 400 }))
world.add(new Particles({ positions: new Float32Array([0, 6, 0, 1, 0.3, 7, 0, 1]) }))
const ball = new Body({ shape: { ball: 0.2 }, mass: 1 })
world.prepare(ball) // it will come in later: the world keeps room for it
await world.init()

// at every frame
world.update(seconds)

// later
ball.reset({ position: [0, 2, 5], velocity: [0, 3, -8] })
world.add(ball)
```

The order of the calls, and what each does on the GPU, is in [The life of a world](./world-lifecycle.md).

## Constructor

```ts
new World(options?: WorldOptions)
```

Makes a world with nothing in it. It asks nothing of the GPU: `init` does.

### WorldOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `device` | `GPUDevice` | | one FORCE requests at `init` | The device to simulate on. Give the one your renderer draws with ([decision 010](../decisions/010-device-from-outside.md)). |
| `particles` | `WorldParticlesOptions` | | none | Lets the world hold particles, ropes, cloths and soft bodies of springs. Rigid bodies, and from 0.23.0 soft bodies given as a [`shape`](./api-soft-body.md#a-body-that-holds-its-shape), need none. See below. |
| `gravity` | `Gravity` | m/s² | `[0, -9.81, 0]` | A vector, the same everywhere, or up to 8 sources whose pulls add up. See [Gravity](./api-gravity.md). |
| `ground` | `Ground` | | none | The ground: a flat floor at y = 0, or a land with hills. Without one, what nothing holds falls for ever. See [Walls and ground](./api-walls.md). |
| `friction` | `number` | µ | 0.5 | The friction of the world's own material: what a body, a wall or the ground is made of when it is given no [material](./api-material.md). |
| `restitution` | `number` | 0 to 1 | 0 | From 0.2.2. How much the world's own material bounces: the share of the speed two things meet with that they part with. 0 is not at all. Particles bounce off what is made of it too. See [Bounce](./rigid-bodies.md#bounce). |
| `mix` | `Mix` | | √(a × b) for friction, the larger bounce | From 0.2.2. How the numbers of two materials that touch become one. See [Two materials that touch](./api-material.md#two-materials-that-touch). |
| `step` | `number` | s | 1/60 | Simulated time in one step. |
| `maxStepsPerFrame` | `number` | steps | 4 | The most steps one `update` runs; the time beyond is dropped. |
| `sleepAfter` | `number` | steps | 45 | Steps of calm after which a body sleeps: it is not solved until something near it moves ([decision 060](../decisions/060-what-is-at-rest-sleeps.md)); 0 for never. |
| `rolling` | `number` | | 0.03 | How much a ball, or a capsule about its length, resists rolling: 0 not at all, 0.03 about a ball on a carpet. |
| `substeps` | `number` | | 3, or 2 with particles or a soft body, or 3 with a cloth | Equal parts each step is split into: more is steadier and slower. |
| `iterations` | `number` | | 3 | Times every body is solved in a substep. |
| `contactsPerBody` | `number` | | 16 | Places for contacts, for each body on average. A brick in a thick wall uses 18. |
| `neighbours` | `number` | | 20 | From 0.21.0. Neighbours a rigid body can have: the bodies near it it can touch at once. A whole number from 4 to 256. See [how many neighbours](./rigid-bodies.md#how-many-neighbours). |
| `colors` | `number` | | 10 | The most groups (colors) the bodies are split into: the bodies of a group, which mostly touch none of each other, are solved at the same time, one group after the other ([rigid bodies](./rigid-bodies.md)). |

The substeps of a world of rigid bodies alone default to 3. In a world made with `particles` they
default to 2, and to 3 if it has a cloth, for its bodies too and also while it holds no particle. Bodies among particles take the particles' substeps. What
substeps and iterations change is in [Stability](./stability.md).

### WorldParticlesOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `radius` | `number` | m | required | The radius of every particle; with `sizes`, of the largest. |
| `sizes` | `boolean` | | `false` | Particles of different sizes: a set of particles may then give a radius for each. The shaders for one size are lighter, so this is said before anything is given ([decision 075](../decisions/075-one-radius-unless-sizes-are-asked-for.md)). |
| `friction` | `number` | µ | 0.5 | The friction of the particles' own [material](./api-material.md#particles-ropes-and-cloths), `world.particles.material`: what a set of particles, a rope, a cloth or a soft body is made of when it is given none. |

A world keeps its radius: for particles of another size, make another world.

### Throws

`RangeError` if `step` is not more than 0, `maxStepsPerFrame` or `substeps` is not a whole number of
at least 1, `neighbours` is not a whole number from 4 to 256, the radius of the particles is not
more than 0, a friction is less than 0, the restitution is not from 0 to 1, or the gravity cannot
be (more than 8 sources, a number that is not one).

## Filling the world

These come before `init`, except `add` and `remove` of things that were prepared.

### add

```ts
add<T extends Thing>(thing: T, ...more: Thing[]): T
```

Gives the world things that are there from the start, and returns the first one, so that you can
keep it: `const rope = world.add(new Rope({ … }))`. A `Thing` is a `Body`, `Particles`, `Rope`,
`Cloth`, `SoftBody`, `Wall`, `Mesh` or, after 0.23.2, a `Joint`.

After `init`, `add` lets in a body or a set of particles that was prepared, or that was in the
world and was removed. A body enters where it was last told to be (its `position`, or the last
`place` or `reset`), not where it was when it left. A set of particles enters from what its
`positions` and `velocities` hold now. Up to 16 sets can come in or go out between two steps.

A [joint](./api-joint.md) comes in at any time, also one made just now, if the world started with one,
added or prepared. Its bodies must be in the world.

| Throws | When |
| --- | --- |
| `TypeError` | the thing is not one a world holds |
| `Error` | it was already given to this world; a body or a joint is in another world; a joint whose bodies are not in this one, or, after `init`, in a world started with none; particles, a rope, a cloth or a soft body of springs in a world made without `particles`; particles with sizes in a world made without `sizes: true`; after `init`, a thing that was not prepared, a wall, a rope, a cloth or a soft body; after `init`, a body with a hull or a compound in a world started with no body of that kind; while `init` is on its way |
| `RangeError` | a seventh wall, the ground counted; a seventeenth set coming or going between two steps; a particle larger than the world's `radius`; a thing made of a 33rd material, the world's own counted |

### prepare

```ts
prepare(...things: (Body | Joint | Particles)[]): void
```

Announces bodies and sets of particles that will come in only later, with `add`. The world keeps
room for them in its buffers, and they wait out of it. Before `init`. Ropes, cloths and soft bodies
cannot be prepared: they are added, and stay. A joint needs no room kept for it: prepare one only
in a world that starts with none and will have some.

Throws `Error` after `init`, for a wall, a rope, a cloth or a soft body, for a thing already given,
and for the same reasons as `add`.

### remove

```ts
remove(...things: Thing[]): void
```

After `init`, takes bodies and sets of particles out of the world. A body leaves a hole in the body
buffer, which the next body added fills; a set of particles leaves from the next step on. Either
can be added again. Before `init`, it takes back what was added or prepared, and the ties of a rope,
cloth or soft body taken back. A joint can be removed at any time, and a body that leaves takes its
joints with it.

Throws `Error` for a wall ([decision 086](../decisions/086-walls-stay-where-they-are.md)), a thing
not in the world, and, after `init`, a rope, a cloth or a soft body, or a rigid body that holds
[a soft one](./api-soft-body.md#holding-it-by-a-rigid-body), [a rope or a
cloth](./ropes-and-cloths.md#on-a-rigid-body).

### tie

```ts
tie(one: Rope | Cloth | SoftBody, i: number, other: Rope | Cloth | SoftBody, j: number, options?: TieOptions): void
```

Joins particle `i` of one thing to particle `j` of another, or of the same one, with a spring.
Before `init`, and after both were added. See [Soft body and ties](./api-soft-body.md#ties).

### init

```ts
init(): Promise<void>
```

Starts the world with what it was given. It requests a device if none was given, keeps the room
every thing needs, those prepared too, writes the things added in its buffers, lays out ropes and
cloths now that it knows the radius, and compiles the shaders they need. It waits for the device and
the shaders. After it, the world steps, and its buffers exist.

Call it again after `clear`. The room for bodies only grows: an `init` that needs no more keeps the
body buffer it has ([decision 083](../decisions/083-starting-again-and-the-room-that-grows.md)). The
particles get new buffers at every `init`.

| Throws | When |
| --- | --- |
| `WebGPUUnavailableError` | no device was given, and WebGPU is not available |
| `Error` | the world has started already; `init` is already on its way; `clear` was called while it waited; the contacts of so many bodies need more memory than one buffer of the device holds; the shader of the bodies does not compile; the shader given to `ground.compute` does not compile |
| `RangeError` | a rope pinned at a particle it does not have; a tie that names a particle its thing does not have; a mass of a rope or cloth that is not more than 0; two particles tied, or joined by a soft body's spring, that start in the same place with no rest length; squares of a ground with hills narrower than the particles' radius; cloths given different thicknesses |

### clear

```ts
clear(): void
```

Takes every thing out, bodies, particles, ropes, cloths, walls and ties, and brings the world back
to before `init`, ready to be given things again. The things keep what they were last told, and can
be given again; the ground, an option of the world, stays. The steps already run stay counted. A
scene starts again with `clear`, the things added again, and `init`.

The particles' buffers are destroyed: take out of your scene what draws them before you call it.

### destroy

```ts
destroy(): void
```

Frees the GPU memory of the world, and the device too if FORCE requested it; a device you gave
stays yours. The world cannot be used after this.

## Running

### update

```ts
update(frameTime: number): number
```

Moves the world on by the real time of one frame, in seconds, and returns the steps it ran. It runs
as many whole steps as the time holds, keeps the rest for the next frame (`world.alpha` says how
much), and runs `maxStepsPerFrame` at most. The steps are sent to the GPU without waiting for them. Before `init`
it does nothing and returns 0. See [A step, from start to end](./a-step.md).

Throws `RangeError` if `frameTime` is less than 0 or not a number, once the world has started.

### run

```ts
run(steps: number): void
```

Runs so many whole steps now, whatever the time: for a test, or a world with a clock of its own.
Throws `RangeError` if `steps` is not a whole number of at least 1, `Error` before `init`.

### rehearse

```ts
rehearse(steps?: number): void
```

Lets the contacts of a scene learn the forces they must hold before it starts: so many steps run
(20 if not said), and after each the bodies are put back as they were added, with the speed they
were given, if any, while
the contacts keep what they learned. Without it a tower built with its crates touching sinks for a
moment at the start, since no contact yet holds the weight above it. Call it after `init`. The
steps are not counted in `stepCount`. Particles are not put back: in a world with particles, they
move during these steps.

Throws `RangeError` if `steps` is not a whole number of at least 0, and `Error` before `init`
unless `steps` is 0, which does nothing.

### grab

```ts
grab(origin: Vec3, direction: Vec3, options?: GrabOptions): Promise<Grip | undefined>
```

Takes hold of the rope, cloth or soft body that a ray meets, as three.js's `Raycaster` gives it
([decision 093](../decisions/093-a-hand-that-grabs-a-cloth.md)), from 0.2.1:

```ts
raycaster.setFromCamera(pointer, camera)
const grip = await world.grab(raycaster.ray.origin.toArray(), raycaster.ray.direction.toArray())
// while the pointer drags: where the hand goes, here on a plane facing the camera
grip?.moveTo([x, y, z])
// when it is let go
grip?.release()
```

It picks, of their particles within 1.5 radii of the ray, the one nearest the origin, and holds it
with those of the same thing within `reach`, measured along a cloth or a rope and straight through a
soft body: firmly in the middle, less and less toward the rim, so a fold under the hand is not
taken along. From 0.23.0 also a soft body given as a `shape`, by the nodes of its lattice within
most of a `cell` of the ray, in a world with no particles too. It reads the particles back from the GPU, so it is async, a few milliseconds. It gives
nothing if the ray meets none, or if the world was cleared or started again meanwhile.

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `reach` | `number` | m | 10 radii; 2.5 cells for a `shape` | How far around the particle picked the hand holds. |
| `pull` | `number` | | 0.9 | The share of the way to its point the hand pulls what it holds in a step, more than 0 and 1 at most. |

The `Grip` it gives has `point`, where it took hold, `moveTo(point)` and `release()`. The hand
follows its point a part of the way at each step, never faster than a particle may go, and what it
holds can resist it. A world has one hand: a new `grab` lets the last go, and `clear` or `init`
let it go too. Which plane the hand moves on is the page's choice:
[`examples/kit/grab.ts`](../../examples/kit/grab.ts) moves it on the plane facing the camera through
the point it took.

Throws `Error` before `init` or in a world with neither particles nor a soft body, and `RangeError` for a direction of
length 0, a `reach` of 0 or less, or a `pull` outside (0, 1].

### set

```ts
set(settings: WorldSettings): void
```

Changes how the world behaves, from the next step on: only what is given. It can be called before
`init` too.

| Setting | Type | What it changes |
| --- | --- | --- |
| `friction` | `number` | µ of the world's own material |
| `rolling` | `number` | how much a ball or a capsule resists rolling |
| `restitution` | `number` | how much the world's own material bounces, 0 to 1 |
| `mix` | `Mix` | how the numbers of two materials that touch become one |
| `gravity` | `Gravity` | the gravity, in place of the one the world had; bodies that sleep wake |
| `substeps` | `number` | the substeps, in a world made with `particles` or that holds a soft body given as a `shape`: of its particles and of its bodies, also while it holds no particle |
| `softSteps` | `number` | from 0.23.0: the small steps the soft bodies given as a [`shape`](./api-soft-body.md#its-numbers) take in each substep, on their own, 1 to 16. 3 if never set |

Throws `RangeError` at once for a number that cannot be: a friction less than 0, a restitution not
from 0 to 1, a `substeps` that is not a whole number of at least 1, a gravity that cannot be; the
world keeps what it had. Throws `Error` for `substeps` in a world made without `particles`: there
they are fixed when it is made. A [`PointGravity`](./api-gravity.md) whose fields you change
afterwards refuses each bad value when it is set.

### pair

```ts
pair(a: Material, b: Material, numbers: { friction?: number; restitution?: number }): void
```

Gives two materials numbers of their own for when they touch, in place of what the rule mixes from
theirs. See [Two materials that touch](./api-material.md#two-materials-that-touch).

Throws `TypeError` if `a` or `b` is not a `Material`, and `RangeError` if the friction is less than
0 or the restitution not from 0 to 1.

## Properties

| Property | Type | What it is |
| --- | --- | --- |
| `material` | `Material` | The world's own [material](./api-material.md#the-worlds-own-material): what is given none is made of it. |
| `particles` | `WorldParticles \| undefined` | The particles: how they are solved, and their buffers. `undefined` in a world made without `particles`. |
| `device` | `GPUDevice` | The device the world simulates on. Throws `Error` before `init` if none was given. |
| `isStarted` | `boolean` | Whether `init` has run and the world steps. |
| `step` | `number` | Seconds of simulated time per step. |
| `stepCount` | `number` | Steps run so far. |
| `time` | `number` | Seconds of simulated time so far: `stepCount × step`. |
| `alpha` | `number` | From 0.23.1. The share of a step that `update` has not simulated yet, from 0 to 1, 1 left out. `alpha × step` is that time in seconds: draw things that much ahead, by their speed, and motion is smooth on any screen. See [between two steps](./drawing.md#between-two-steps). Not the `alpha` of [`world.particles.set`](#particlesettings), which is about masses. |
| `bodyBuffer` | `GPUBuffer` | The bodies on the GPU, a row of 96 bytes each, for a renderer: see [What a renderer reads](./drawing.md#rigid-bodies). Throws `Error` before `init`. |
| `softBuffer` | `GPUBuffer \| undefined` | From 0.23.0. The nodes of the soft bodies given as a `shape`, four `vec4f` each, for who draws a mesh on them: see [drawing a mesh on it](./api-soft-body.md#drawing-a-mesh-on-it). Another after each `init`; nothing in a world with none. |
| `bodyCount` | `number` | Rows of `bodyBuffer` in use: the bodies, and the holes that bodies which left keep among them. |
| `bodyRoom` | `number` | Rows there is room for: the bodies added and prepared, at least. 0 before `init`. |
| `shapeOf(shape)` | `(shape: Hull \| Compound) => number \| undefined` | From 0.21.0. The number the rows of `bodyBuffer` hold as the shape of a body with this [convex hull](./shape-hull.md#drawing), 3 or more, or with this [compound](./shape-compound.md#drawing), below 0; nothing for one no body of this world has. |

## world.particles

In a world made with `particles`, `world.particles` is how its particles are solved, and where
they are on the GPU.

| Member | Type | What it is |
| --- | --- | --- |
| `set(settings)` | `(settings: ParticleSettings) => void` | Changes how the particles are solved, from the next step on: only what is given. |
| `material` | `Material` | The particles' own [material](./api-material.md#particles-ropes-and-cloths): what a set of particles, a rope, a cloth or a soft body given none is made of. |
| `count` | `number` | How many particles are in the world now: those of ropes, cloths and soft bodies of springs too. 0 before `init`. |
| `buffer` | `GPUBuffer \| undefined` | A `vec4f` per particle: the center in xyz, in meters, 1 / mass in w. |
| `sizesBuffer` | `GPUBuffer \| undefined` | A `vec4f` per particle: radius, name, body, and its material or, less than 0, that it is out. With sizes, ropes, cloths or soft bodies, or a set of particles with a material of its own. |
| `velocityBuffer` | `GPUBuffer \| undefined` | A `vec4f` per particle: the velocity in xyz, in m/s. |
| `registerBuffer` | `GPUBuffer \| undefined` | A `u32` per name: the row that particle is in now. With springs. |

The buffers are `undefined` until the world starts with particles, and new after each `init`. The
rows change order at every step. What each holds, and how to draw from them, is in
[What a renderer reads](./drawing.md#particles).

### ParticleSettings

All of them can also be set before `init`. A number less than 0 throws `RangeError`, and then
nothing is changed.

| Setting | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `friction` | `number` | µ | the one of `WorldParticlesOptions` | The friction of the particles' own material: the same as `world.particles.material.friction = `. |
| `rest` | `boolean` | | `true` | A particle that friction would hold still stays exactly where it is, so a heap stops creeping ([decision 064](../decisions/064-a-particle-that-hardly-moved-stays.md)). With a friction of 0 it holds nothing. |
| `rounds` | `number` | | 3 | Rounds of pushes between particles in a substep. Rounded, and kept between 1 and 12. |
| `levels` | `number` | | 0.5 | How much harder a particle with others above it pushes, so that the bottom of a pile does not sink; 0 turns it off ([decision 028](../decisions/028-level-strength.md)). Decision 068 chose 0.5 for the demos of heaps; the World uses it everywhere. |
| `alpha` | `number` | | 0.5 | The solver sees a mass m as m^α: with 0.5, a particle of 100 kg pushes as one of 10 kg, which keeps piles of very different masses steady; 1 is the real masses ([decision 015](../decisions/015-half-and-half-on-positions.md)). |
| `maxSpeed` | `number` | m/s | a radius per substep | The fastest a particle can go; 0 for no limit. The default is 12 m/s for particles of 10 cm and 2 substeps, three quarters of a radius per substep from 3 substeps on ([decision 027](../decisions/027-the-safe-speed-limit-by-default.md)). |
| `springRounds` | `number` | | 4 with a cloth, 3 without | Passes over the springs of ropes, cloths and soft bodies in a substep: more, stiffer. |
| `drag` | `number` | 1/s | 0 | How fast the air slows every particle: with 1, a particle left alone loses about two thirds of its speed in a second. It is what stops a rope from swinging. |

Why these exist, and how to set them for a scene, is in [Particles and cells](./particles-and-cells.md),
[Springs](./springs.md) and [Stability](./stability.md).

```ts
world.particles?.set({ friction: 0.3, drag: 0.5 })
```

## Types

| Type | What it is |
| --- | --- |
| `Thing` | `Body \| Joint \| Particles \| Wall \| Mesh \| Rope \| Cloth \| SoftBody`: what `add` takes. |
| `WorldOptions`, `WorldParticlesOptions`, `WorldSettings`, `ParticleSettings`, `WorldParticles` | the objects of this page. |
| `GrabOptions`, `Grip` | what `grab` takes and gives. |

[A fountain](../../examples/fountain/ "demo")

The fountain prepares 200 sets of 25 particles, lets one in at every frame, and when all are out
removes the oldest, aims it again, and adds it back.
