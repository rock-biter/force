---
title: Rigid bodies
group: How the engine works
order: 6
---

A crate never bends: wherever you push it, the whole of it moves and turns together. That is a
*rigid body*. FORCE holds each one as a single block, a position and a turn, with a mass and how
hard it is to turn, and solves it with a solver of its own, not as particles
([decision 053](../decisions/053-rigid-bodies-as-blocks-after-the-particles.md)).

## Shapes

```js
import { Body } from 'force-gpu'

const crate = new Body({ shape: { box: [1, 0.4, 1] }, position: [0, 3, 0], density: 400 })
const ball = new Body({ shape: { ball: 0.3 }, mass: 2 })
const log = new Body({ shape: { capsule: [0.15, 1.2] }, position: [0, 1, 2] })
```

A body is a [box](./shape-box.md), given by its three sizes, whole, as a `BoxGeometry`; a
[ball](./shape-ball.md), by its radius, as a `SphereGeometry`; or a [capsule](./shape-capsule.md),
by its radius and the length of its straight part, as a `CapsuleGeometry`; a
[convex hull](./shape-hull.md), the smallest convex shape around points you give, as a rock or a
cone; or a [compound](./shape-compound.md), several of these held together as one body, as a
table or a hammer. Each has a page of its own: how heavy and how hard to turn it is, how it meets the others, how it is drawn.
The mass is the density times the volume, 1000 kg/m³ by default, as water, unless
a `mass` is given. On the GPU each body is a row of 96 bytes in `world.bodyBuffer`, a block of GPU
memory like the array of a three.js `BufferAttribute`: where its
center is, its turn as a quaternion, its speed, its spin, its half sizes. A renderer on the same
GPU device draws an `InstancedMesh` from it with no copy.

## Dynamic, kinematic, fixed

Three kinds, as in other engines ([decision 069](../decisions/069-three-kinds-of-bodies.md)):

- **dynamic**, the default: the simulation moves it, by gravity, contacts and particles.
- **fixed**: it never moves, as if its mass had no end.
- **kinematic**: you move it, with `body.moveTo([x, y, z])`. The engine works out the speed that
  takes it there, and the others feel it as a body that comes at them at that
  speed. Nothing stops it: it gives way to nothing, goes through walls, and never sleeps.

```js
// a table top that never moves, and a paddle you slide along x
world.add(new Body({ type: 'fixed', shape: { box: [2, 0.1, 1] }, position: [0, 1, 0] }))
const paddle = world.add(
  new Body({ type: 'kinematic', shape: { box: [0.2, 1, 4] }, position: [-1.5, 0.5, 0] }),
)
// at every frame, before world.update
paddle.moveTo([Math.sin(time) * 1.5, 0.5, 0])
```

### Turning it

After 0.24.0. `body.turnTo` says how a kinematic body is turned, as `moveTo` says where it is. What lies
on it goes round with it by friction alone, until it turns too fast to hold it:

```js
const table = world.add(new Body({ type: 'kinematic', shape: { box: [3, 0.1, 3] }, position: [0, 0.5, 0] }))
// at every frame, before world.update: 1.5 radians a second
angle += 1.5 * seconds
table.turnTo(turned.setFromAxisAngle(up, angle).toArray()) // three.js: a Quaternion and a Vector3
```

[A table that turns](../../examples/docs/live/turntable/ "live")

A crate at a distance r from the middle stays while speed² × r is less than µ × 9.81: with a friction
of 0.5, at 1.3 m up to 1.9 radians a second, at 40 cm up to 3.5. Joints, ropes, cloths and soft bodies
held by a body that turns go with it.

Something that bounds the whole scene, a floor, a side of a box, a slope, is better a
[wall](./ground-and-walls.md#walls-never-move) than a fixed body: it has no end, while a body
much wider than 2.2 m may not be found by what touches it far from its center
([limits](#limits-from-the-code)).

## How the solver works

The *solver* is the part of the engine that works out where each body goes. Each
[substep](./a-step.md#substeps), a small slice of a step, every body first guesses where it would go alone: on by its speed, and down by
gravity. Then come its contacts, which push it out of what it touches. The solver looks for the
one move and the one turn that balance the two: the pull back toward where the body would go alone,
which is stronger the heavier the body, against the pushes of its contacts. A move is 3 numbers and
a turn is 3: 6 unknowns, found by solving 6 equations, one small system for each body. This is AVBD,
*Augmented Vertex Block Descent*, a method published in 2025 that solves each body on its own, many
at once on the GPU, with contacts that grow stiffer until they hold
([the paper](https://graphics.cs.utah.edu/research/projects/avbd/)). FORCE's code learned it from
the authors' [3D demo](https://github.com/savant117/avbd-demo3d) and from
[three-avbd](https://github.com/sbobyn/three-avbd), another engine on WebGPU.

## A contact and its three rules

A contact is a point where two bodies touch, or a body and a wall. It has three rules:

![A point of contact: along the normal no overlap, across it no slide up to µ times the push](./figures/contact-rules.svg)

1. **Along the normal**, the two must not overlap. A contact only pushes, never pulls.
2. **Across it**, in two directions, so two rules, they must not slide. The two together are held
   with a force of at most the friction µ times the push along the normal, in whatever direction
   across: beyond that the body slides. While it holds, the contact keeps the two points that stuck
   together: *static friction*.

A contact pushes back by its *stiffness* times how wrong its rule is, plus a force it remembers.
After every round of solves (see [colors](#colors), below) it *learns*: it keeps the force it needed, and gets stiffer where its
rule is still wrong. A new contact starts as stiff as it takes to stop the lighter of the two
bodies in one substep ([decision 058](../decisions/058-contacts-of-blocks-begin-stiff.md)), and
what it learned is kept from substep to substep, and from step to step when the contact is found
again. An overlap that was already there when the substep began is put right slowly, 1% a substep,
so that two bodies found inside each other come apart gently instead of flying apart. And a
contact whose two points move apart forgets the force it remembered, so that a tower that landed
does not spring back up ([decision 061](../decisions/061-a-contact-that-parts-forgets-its-force.md)).

## Colors

Two bodies that touch should not be solved at the same moment: each would move as if the other
stood still. So each body takes a *color*, and each color is solved in a launch of its own (one run
of a compute shader over the bodies: see [the step](./a-step.md#the-passes-in-order)), while
the bodies of the others wait. A body takes the smallest color that none of its neighbours with a
lower number had, worked out twice over. That keeps most touching bodies apart, but not all: in a chain of
four bodies, the last two can end with the same color. There is room for 10 colors (`colors`); a
body that finds none free takes the last. Two touching bodies of one color are solved at the same
moment, each from where the other was.

![A pile of crates, each with a color; color 0, in red, is solved in one launch](./figures/body-colors.svg)

A *round* solves every color once, then lets the contacts learn. There are 3 rounds in each
substep (`iterations`) and 3 substeps in a step of bodies alone: 9 solves a step. Of six ways tried
to cut a step, this one let a tower built touching hop least, 0.8 cm
([decision 059](../decisions/059-blocks-are-solved-three-times-in-each-substep.md)). In a world
made with `particles` the bodies take the substeps of the particles, 2 by default and 3 with a
cloth, also while it holds no particle.

[A tower of crates](../../examples/crates-tower/ "demo")

## Contacts, found once a step

Finding contacts is costly, so it happens once a step, at its start. A grid of cells 2.2 m wide
says which bodies are near each other: a body looks in its cell and the 26 around, and keeps up to
20 neighbours, or as many as the world was made for: see [below](#how-many-neighbours). Two bodies are near when they are within 10 cm, plus how far they will close in by
their speeds within the step: so a pair that will meet during the step is found now. How two
bodies meet depends on their shapes: two boxes by separating axes, with up to 8 points of contact;
a ball or a capsule at the point of its core nearest the other, with one point or two. The pages of
the [shapes](./shape-box.md) tell each pair. Two bodies that have not moved by more than 2 mm since their contacts were found keep them as
they were: in a pile at rest, that is almost every pair. The points are kept as each body sees
them, so they follow the bodies through the substeps.

## How many neighbours

A body keeps a list of the bodies near it that it can touch, and a set of contacts for each. The
list is as long for every body, 20 places unless you say otherwise when you make the world, from
0.21.0 ([decision 118](../decisions/118-how-many-neighbours-a-body-has.md)):

```js
// plus the other options of your world, see Getting started
const world = new World({ neighbours: 64 })
```

A body that touches more bodies than it has places loses contacts, and nothing says so. What to
give:

| The scene | `neighbours` |
| --- | --- |
| Bodies of about one size: crates, balls, stones | 20, the default. Crates in a heap use 10 to 15. |
| Long or pointed bodies in a heap: cones, logs, capsules several times longer than wide | 32 |
| One body much larger than those around it: a tray, a raft, a slab with crates on it | As many as can touch it at once, up to 256 |

A slab 6 m wide on 144 small crates, with 100 more on it, rested 30 cm too high with 20 or 32
places, and at 0.549 m, where it should, with 48 or more. A crate has room for the slab in its
list; the slab has not room for every crate.

Each place costs 72 bytes a body, and little time: a step of 120 crates took 4.4 ms with 20 places
and 5.1 ms with 256, on a Mac with an Apple M1 (measured as told in the logbook,
[chapter 167](../logbook/167-how-many-neighbours.md)). Past 256, make the
large thing a [`Wall`](./api-walls.md) or the ground, not a body.

## Friction and rolling

Each body, wall and ground has a [material](./api-material.md), and each two materials a friction
µ: by default the root of the product of theirs, 0.5 for what is given no material. A ball
that rolls does not slide, so friction alone would let it roll forever. So what presses a ball on
what it touches also brakes its spin, by `rolling` × that force × its radius: 0.03 by default,
about a ball on a carpet ([decision 067](../decisions/067-a-ball-resists-rolling.md)). On a level
floor this slows a ball by 5/7 × rolling × g. A [capsule](./shape-capsule.md#rolling) rolls only
about its length, and only that part of its spin is braked.

## Bounce

From 0.2.2. By default nothing bounces: the solver moves bodies until they no longer overlap, and reads their
speed from how far they moved, so a body that hits the floor is left on it. `restitution` gives the
bounce: the share of the speed two bodies, or a body and a wall, meet with that they part with. A
ball dropped from 1 m with 0.5 leaves the floor at half its speed and comes back to 0.5² × 1 m,
25 cm. It is a number of the [material](./api-material.md): `new Material({ restitution })`, or
`new World({ restitution })` for what is given none. Of two materials that touch, the larger
counts, unless the world is told otherwise.

It is given on speeds, in a pass after each substep ([decision 095](../decisions/095-bodies-bounce-in-a-pass-on-speeds.md)).
A contact bounces if it pushed in the substep and the speed it would part with is more than twice
what gravity adds in a substep, 0.11 m/s with the defaults: below that things come to rest. A body
with such a contact goes back to the speed it had when the substep began, and each of those
contacts gives it a *kick*, a sudden change of speed, equal and opposite on the two bodies: along
the normal for the bounce, and across it for friction, so that a ball thrown forward leaves its
first bounce rolling.

Measured in the demo below: a ball comes back 2 to 3% short of its height,
7% with 0.2; a box dropped flat rises as it should and does not spin; a tower at rest stays at
rest; a heap of 4096 crates comes to rest with 0.5 as it does with none, and costs the same. With
0.8 the same heap was still moving after 25 s in two runs of four. With 1 and no friction, 4 of
196 cubes thrown at random gained energy, the worst a quarter more than it had: a bounce of 1 is
not safe.

[Balls and crates that bounce](../../examples/bounce/ "demo")

## Sleep

A pile at rest is most of a scene, and nothing in it changes. A body that has been calm for 45
steps, slower than 3 cm/s at its center and at its corners, sleeps, unless a body that moves faster
than 30 cm/s is within 7 neighbours of it, or one that creeps is next to it
([decision 060](../decisions/060-what-is-at-rest-sleeps.md)). Asleep, it has no speed, the solver
skips it, and to its neighbours it is like the ground. It wakes when a neighbour stirs, when a
particle that moves touches it ([decision 062](../decisions/062-a-particle-that-moves-wakes-a-crate.md)),
when fewer than half the particles that held it up still touch it, when the world's gravity
changes, when its own `gravityScale` does, or when it is placed, made again or given another
shape. `sleepAfter: 0` turns sleep off.

[Crates and balls dropped on the ground: friction, rolling, substeps](../../examples/docs/live/bodies/ "live")

## Limits, from the code

- A cell of the grid holds 63 bodies, and a body keeps 20 neighbours unless the world was made
  with another number: past that, a body is not seen.
- The grid looks only at the 27 cells around a body's center. Two bodies whose centers are farther
  apart than a cell, 2.2 m, along one axis may then not find each other even when they touch: large
  bodies are at risk. In a test, a fixed board 12 m long let the cubes on it fall through
  ([chapter 141](../logbook/141-eight-cubes-eight-balls.md)): for a large slope or floor use a
  [wall](./api-walls.md).
- 32 materials in a world, its own counted.
