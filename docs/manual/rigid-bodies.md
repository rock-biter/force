---
title: Rigid bodies
group: How the engine works
order: 6
---

A crate never bends: wherever you push it, the whole of it moves and turns together. That is a
*rigid body*. FORCE holds each one as a single block, a position and a turn, with a mass and how
hard it is to turn, and solves it with a solver of its own, not as particles
([decision 053](../decisions/053-rigid-bodies-as-blocks-after-the-particles.md)).

## Boxes, balls and capsules

```js
import { Body } from 'force-gpu'

const crate = new Body({ shape: { box: [1, 0.4, 1] }, position: [0, 3, 0], density: 400 })
const ball = new Body({ shape: { ball: 0.3 }, mass: 2 })
const log = new Body({ shape: { capsule: [0.15, 1.2] }, position: [0, 1, 2] })
```

A box is given by its three sizes, whole, as a `BoxGeometry`; a ball by its radius, as a
`SphereGeometry`; a capsule by its radius and the length of its straight part, along its own y
axis, as a `CapsuleGeometry` ([decision 092](../decisions/092-a-capsule-as-three-js-draws-it.md)),
from the version after 0.2.0. The mass is the density times the volume, 1000 kg/m³ by default, as water, unless
a `mass` is given. On the GPU each body is a row of 96 bytes in `world.bodyBuffer`: where its
center is, its turn as a quaternion, its speed, its spin, its half sizes. A renderer on the same
GPU device draws an `InstancedMesh` from it with no copy.

## Dynamic, kinematic, fixed

Three kinds, as in other engines ([decision 069](../decisions/069-three-kinds-of-bodies.md)):

- **dynamic**, the default: the simulation moves it, by gravity, contacts and particles.
- **fixed**: it never moves, as if its mass had no end.
- **kinematic**: you move it, with `body.moveTo([x, y, z])`. The engine works out the speed that
  takes it there in the next steps, and the others feel it as a body that comes at them at that
  speed. Nothing stops it: it gives way to nothing, goes through walls, and never sleeps.

## How the solver works

Each substep, every body first guesses where it would go alone: on by its speed, and down by
gravity. Then come its contacts, which push it out of what it touches. The solver looks for the
one move and the one turn that balance the two: the pull back toward where the body would go alone,
which is stronger the heavier the body, against the pushes of its contacts. A move is 3 numbers and
a turn is 3: 6 unknowns, found by solving 6 equations, one small system for each body. This is AVBD,
*Augmented Vertex Block Descent*; our code follows its 3D demo, and three-avbd.

## A contact and its three rules

A contact is a point where two bodies touch, or a body and a wall. It has three rules:

![A point of contact: along the normal no overlap, across it no slide up to µ times the push](./figures/contact-rules.svg)

1. **Along the normal**, the two must not overlap. A contact only pushes, never pulls.
2. **Across it**, in two directions, so two rules, they must not slide. The two together are held
   with a force of at most the friction µ times the push along the normal, in whatever direction
   across: beyond that the body slides. While it holds, the contact keeps the two points that stuck
   together: *static friction*.

A contact pushes back by its *stiffness* times how wrong its rule is, plus a force it remembers.
After every round of solves it *learns*: it keeps the force it needed, and gets stiffer where its
rule is still wrong. A new contact starts as stiff as it takes to stop the lighter of the two
bodies in one substep ([decision 058](../decisions/058-contacts-of-blocks-begin-stiff.md)), and
what it learned is kept from substep to substep, and from step to step when the contact is found
again. An overlap that was already there when the substep began is put right slowly, 1% a substep,
so that two bodies found inside each other come apart gently instead of flying apart. And a
contact whose two points move apart forgets the force it remembered, so that a tower that landed
does not bounce back up as on a spring ([decision 061](../decisions/061-a-contact-that-parts-forgets-its-force.md)).

## Colors

Two bodies that touch should not be solved at the same moment: each would move as if the other
stood still. So each body takes a *color*, and each color is solved in a launch of its own, while
the bodies of the others wait. A body takes the smallest color that none of its neighbours with a
lower number had, in two rounds. That keeps most touching bodies apart, but not all: in a chain of
four bodies, the last two can end with the same color. There is room for 10 colors (`colors`); a
body that finds none free takes the last. Two touching bodies of one color are solved at the same
moment, each from where the other was.

![A pile of crates, each with a color; color 0, in red, is solved in one launch](./figures/body-colors.svg)

A *round* solves every color once, then lets the contacts learn. There are 3 rounds in each
substep (`iterations`) and 3 substeps in a step of bodies alone: 9 solves a step. Of six ways tried
to cut a step, this one let a tower built touching hop least, 0.8 cm
([decision 059](../decisions/059-blocks-are-solved-three-times-in-each-substep.md)). In a world
with particles the bodies take the substeps of the particles, 2 by default. A world made with
`particles` that starts with none has no particle passes: its bodies keep 3.

[A tower of crates](../../examples/crates-tower/ "demo")

## Contacts, found once a step

Finding contacts is costly, so it happens once a step, at its start. A grid of cells 2.2 m wide
says which bodies are near each other: a body looks in its cell and the 26 around, and keeps up to
20 neighbours. Two bodies are near when they are within 10 cm, plus how far they will close in by
their speeds within the step: so a pair that will meet during the step is found now. Two boxes meet
by the test of separating axes; a pair has up to 8 points of contact. A ball and a capsule are
both a *core* with a radius around it: a point for a ball, a segment for a capsule. They meet
anything at the point of their core nearest it, a radius out. A capsule that lies along a face of
a box, or beside another capsule, touches along a stretch: it gets a contact at each end of it,
two, or it would rock on one point like a plank on a stone. The point of a box nearest a capsule's
core is found by narrowing a range along the core, 24 times, every thread alike.
Two bodies that have not moved by more than 2 mm since their contacts were found keep them as
they were: in a pile at rest, that is almost every pair. The points are kept as each body sees
them, so they follow the bodies through the substeps.

## Friction and rolling

One µ serves every pair of bodies and the walls: 0.5 by default, `world.set({ friction })`. A ball
that rolls does not slide, so friction alone would let it roll forever. So what presses a ball on
what it touches also brakes its spin, by `rolling` × that force × its radius: 0.03 by default,
about a ball on a carpet ([decision 067](../decisions/067-a-ball-resists-rolling.md)). On a level
floor this slows a ball by 5/7 × rolling × g. A capsule rolls only about its length, and only that
part of its spin is braked.

## Sleep

A pile at rest is most of a scene, and nothing in it changes. A body that has been calm for 45
steps, slower than 3 cm/s at its center and at its corners, sleeps, unless a body that moves faster
than 30 cm/s is within 7 neighbours of it, or one that creeps is next to it
([decision 060](../decisions/060-what-is-at-rest-sleeps.md)). Asleep, it has no speed, the solver
skips it, and to its neighbours it is like the ground. It wakes when a neighbour stirs, when a
particle that moves touches it ([decision 062](../decisions/062-a-particle-that-moves-wakes-a-crate.md)),
when fewer than half the particles that held it up still touch it, when the world's gravity
changes, or when its own `gravityScale` does. `sleepAfter: 0` turns sleep off.

[Crates and balls dropped on the ground: friction, rolling, substeps](../../examples/docs/live/bodies/ "live")

## Limits, from the code

- A cell of the grid holds 63 bodies, and a body keeps 20 neighbours: past that, a body is not
  seen.
- The grid looks only at the 27 cells around a body's center. Two bodies whose centers are farther
  apart than a cell, 2.2 m, along one axis may then not find each other even when they touch: large
  bodies are at risk. This follows from the code; we have not measured it.
- Only boxes and balls in 0.2.0, and capsules after it; one friction for all, no joints yet.
