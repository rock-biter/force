---
title: Balls
group: Rigid body shapes
order: 2
---

A ball is round all over: it rolls whichever way it is pushed, and touches anything at one point.
It is one of the shapes a [rigid body](./rigid-bodies.md) can have.

## Giving one

```js
import { Body } from 'force-gpu'

// a ball of 30 cm of radius, 2 kg, thrown sideways
const ball = new Body({ shape: { ball: 0.3 }, position: [0, 1, 0], velocity: [4, 0, 0], mass: 2 })
```

The number is its radius, as a three.js `SphereGeometry` takes it. With no `mass`, its mass is its
density times its volume, 4/3 π r³: a ball of 20 cm of radius at the default 1000 kg/m³ is 33.5 kg.
It is as hard to turn about any axis through its center: 2/5 of its mass times its radius squared.

[Crates and balls](../../examples/docs/live/bodies/ "live")

## A point and a radius

A ball is every point within its radius of its center. To the engine that center is a *core* with
no length, and a ball is a [capsule](./shape-capsule.md) whose straight part is 0: one piece of code
finds the contacts of both.

- **Two balls** touch along the line between their centers, when the centers are nearer than the
  two radii.
- **A ball and a box**: the point of the box nearest the ball's center; from inside the box, out of
  the face the center is least deep under.
- **A wall or the ground**: the point of the plane under the center.

![Two balls along the line between their centers; a box at its point nearest the ball's center; the ground under the center, as the ball rolls](./figures/ball-contacts.svg)

A ball has one point of contact with each thing it touches. The direction toward the other is found
once a [step](./a-step.md), and the point is put a radius out along it each time the contact is used, whatever way
the ball has turned: not kept on the ball. So a ball that rolls is held at the point under it, not
at one that has turned away.

## Rolling

A ball that rolls does not slide, so friction alone would let it roll forever. What presses it on
what it touches also brakes its spin, by `rolling` × that push × its radius: 0.03 by default, about
a ball on a carpet ([decision 067](../decisions/067-a-ball-resists-rolling.md)). On a level floor
this slows a ball by 5/7 × rolling × g, 0.21 m/s² by default. Change it with `world.set({ rolling })`.

## Particles

A particle leaves a ball straight away from its center ([particles meet
bodies](./particles-meet-bodies.md)); a particle of a cloth with a `thickness`, along the cloth's
normal ([decision 094](../decisions/094-a-cloth-with-a-thickness.md)).

[Crates and balls dropped one by one](../../examples/balls-drop/ "demo")

## Drawing

A ball is drawn from a `SphereGeometry(1)` scaled by its radius, turned by its quaternion and moved
to its center: see [rigid bodies with three.js](./render-threejs.md#rigid-bodies). Turn its normals
by the quaternion too, or it will not look round. In the body's row its shape is 1 (`SHAPE_BALL`)
and its half sizes are its radius three times ([what a renderer reads](./drawing.md#rigid-bodies)).
