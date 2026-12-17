---
title: Capsules
group: Rigid body shapes
order: 3
---

A capsule is a pill: a cylinder with half a ball at each end. It stands for what is long and round,
a log, a bottle, a limb, and it rolls about its length as a ball rolls. It is the third shape of a
rigid body, after the [box](./shape-box.md) and the [ball](./shape-ball.md), from 0.2.1
([decision 092](../decisions/092-a-capsule-as-three-js-draws-it.md)).

## Giving one

```js
import { Body } from 'force-gpu'

// a log 15 cm of radius, its straight part 1.2 m long, lying along x
const log = new Body({
  shape: { capsule: [0.15, 1.2] },
  position: [0, 1, 0],
  turn: [0, 0, -0.707, 0.707],
})
```

The two numbers are those three.js's `CapsuleGeometry(radius, height)` takes: the radius, and the
length of the straight part between the two half balls, which three.js calls `height`. Not the
whole length: this log is 1.5 m from end to end. Its axis is its own y, as three.js draws it, so a
capsule is upright until it is turned. A length of 0 meets things as a ball does, but rolls as a
capsule, braked only about its own y: for a ball, give `{ ball }`.

Its mass is its density times its volume: a cylinder and one whole ball, 99 kg for this log at the
default 1000 kg/m³. How hard it is to turn is worked out the same way, the cylinder and the two half
balls each with their share of the mass: it turns easily about its length, and less easily end over
end.

[Capsules](../../examples/docs/live/capsules/ "live")

## A core and a radius

A capsule is every point within its radius of a segment, its *core*. A ball is the same around a
point. So the engine treats the two as one thing, a core with a radius, and a [ball](./shape-ball.md)
is a capsule whose core has no length.

![A ball is a point with a radius, a capsule a segment with a radius; two of them touch where their cores pass nearest](./figures/capsule-core.svg)

Two of them touch where their cores pass nearest, if those two points are nearer than the sum of
the two radii; the contact is a radius out from each core, along the line between them. Against a
box, the engine looks for the point of the core that goes deepest into the box, or comes nearest
it. The distance from a box along a straight line falls, then rises, so it narrows a range along
the core, keeping each time the part where the distance is smaller, 24 times: every thread of the
GPU does the same work. Against a wall, each end of the core.

## One contact, or two

A capsule lying flat touches what is under it along a stretch, not at one point. One contact in
the middle would let it rock, as a plank on a stone. So a capsule gets two:

- on a wall or the ground, one at each end of its core;
- on a face of a box, one at each end of the stretch of its core over that face, when the face looks
  within about 25 degrees of straight at the core and the core's nearest point is over it;
- beside another capsule, within about 6 degrees of parallel, one at each end of the stretch where
  the two lie side by side.

![A capsule lying on a crate, half past its edge: a contact at its end, and one at the edge](./figures/capsule-on-face.svg)

A capsule that leans touches with one end only: the other is dropped once it is more than 10 cm
away, the margin within which every contact is made. In the
tests of [chapter 132](../logbook/132-capsules.md), a capsule dropped flat rested at its radius to
the tenth of a millimeter, one with its middle over the crate stayed and one past the edge fell off,
and in piles of 400 balls, capsules and crates the deepest overlap was 1.6 mm.

## Rolling

A capsule rolls only about its length. So only that part of its spin is braked by `rolling`, the
resistance of [rigid bodies](./rigid-bodies.md#friction-and-rolling): what presses it, times
`rolling`, times its radius. Set rolling at 2 m/s on a level floor with the default 0.03, a log of
radius 25 cm and length 1 m stopped 10.00 m on; worked out by hand, 10.02 m.

## Particles

A particle meets a capsule as it meets a ball, around the point of the core nearest it: it leaves
straight away from that point. A particle of a cloth with a `thickness` leaves along the cloth's
normal instead ([decision 094](../decisions/094-a-cloth-with-a-thickness.md)). Under a heap of 2000 particles, a capsule lying on the floor stayed
at its radius.

[Capsules](../../examples/capsules/ "demo")

## Drawing

A capsule is drawn from a `CapsuleGeometry(1, 2)`, but not scaled whole: its ends would stretch into
points on a long capsule and flatten on a short one. Its straight part is stretched to the body's,
and each end is scaled by the radius: see [rigid bodies with three.js](./render-threejs.md#rigid-bodies).
In the body's row its half sizes are those of the box around it: the radius, the radius plus half
the length, the radius ([what a renderer reads](./drawing.md#rigid-bodies)).

## Limits

- The contacts of a capsule are measured in the scenes of chapter 132, not proven for every case.
- Cylinders and cones are made as [convex hulls](./shape-hull.md), after 0.2.2
  ([decision 091](../decisions/091-the-order-of-new-shapes.md)).
