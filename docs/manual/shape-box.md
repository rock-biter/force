---
title: Boxes
group: Rigid body shapes
order: 1
---

A box is a crate, a brick, a table top: six flat faces, square corners. Of the shapes a
[rigid body](./rigid-bodies.md) can have, it is the one that stacks best.

## Giving one

```js
import { Body } from 'force-gpu'

// a crate of light wood, 1 m wide, 40 cm tall, 60 cm deep
const crate = new Body({ shape: { box: [1, 0.4, 0.6] }, position: [0, 2, 0], density: 400 })
```

The three numbers are its whole sizes along its own x, y and z, as a three.js `BoxGeometry` takes
them, not half of them. Its mass is its density times its volume: this crate, 0.24 m³ at 400
kg/m³, is 96 kg. How hard it is to turn about each of its axes is the mass of a solid box: about
x, a twelfth of the mass times the sum of the squares of its other two sizes, and so on.

[Crates and balls](../../examples/docs/live/bodies/ "live")

## Meeting another box

Two boxes are tested along directions where a gap could show between them, their *separating
axes*: if their shadows on one of these directions do not overlap, they do not touch. There are 15:
the 3 axes of the faces of each box, and the 9 made by an edge of one and an edge of the other. The
direction where they are farthest apart, or overlap least, says how they touch:

![Two boxes apart along one of 15 directions; face on face, up to 8 points; edge on edge, one point](./figures/box-contacts.svg)

- **face on face**, the most common: the face of the other box that looks most toward this face
  is cut to the sides of this face, and what is left of its outline, up to 8 corners, gives the
  points of contact, each against the point of the face right under it;
- **edge on edge**: one point, where the two edges pass nearest each other. Only when the edges are
  clearly what touches, by more than 1 cm: a face gives several points and a steadier contact.

A contact that holds still keeps the two points that stuck together, step after step: that is how
a crate stays put on a slope its friction can hold.

## Walls, balls, capsules, particles

- **A wall or the ground**: each of its 8 corners within 10 cm of the plane, or that will be within
  the [step](./a-step.md), is a point of contact: the 4 under it when it lies flat, all 8 if it is thinner than
  10 cm.
- **A ball or a capsule**: see [balls](./shape-ball.md) and [capsules](./shape-capsule.md); the
  point of the box nearest the other's core.
- **A particle** leaves by the shortest way: from the nearest point of the box, or, from inside, out
  of the face it is least deep under ([particles meet bodies](./particles-meet-bodies.md)). A particle
  of a cloth with a `thickness` leaves along the cloth's normal instead
  ([decision 094](../decisions/094-a-cloth-with-a-thickness.md)).

[A tower of crates](../../examples/crates-tower/ "demo")

## Drawing

A box is drawn from a `BoxGeometry(2, 2, 2)` scaled by the body's half sizes, turned by its
quaternion and moved to its center, in the vertex shader: see
[rigid bodies with three.js](./render-threejs.md#rigid-bodies). In the body's row its shape is 0
(`SHAPE_BOX`) and its half sizes are half the sizes it was given
([what a renderer reads](./drawing.md#rigid-bodies)).
