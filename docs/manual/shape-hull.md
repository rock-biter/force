---
title: Convex hulls
group: Rigid body shapes
order: 4
---

A convex hull is the shape a film takes when stretched around a set of points: a cylinder, a
cone, a stone, a die of twenty faces. It stands for everything that has no dent and is not a
[box](./shape-box.md), a [ball](./shape-ball.md) or a [capsule](./shape-capsule.md). It is one of
the shapes a [rigid body](./rigid-bodies.md) can have. From 0.21.0
([decisions 114](../decisions/114-how-a-hull-is-kept.md) and
[115](../decisions/115-a-hull-from-points.md)).

## Giving one

```js
import { Body, Hull } from 'force-gpu'
import { CylinderGeometry } from 'three'

// the hull of a three.js geometry: a log of 16 sides, 30 cm of radius, 90 cm long
const log = new Hull(new CylinderGeometry(0.3, 0.3, 0.9, 16).getAttribute('position').array)

// one hull, as many bodies as you like (world: a World, see Getting started)
world.add(new Body({ shape: { hull: log }, position: [0, 3, 0] }))
world.add(new Body({ shape: { hull: log }, position: [1, 5, 0] }))
```

A `Hull` is made once and shared, as a geometry is shared by meshes. It takes points in meters:
flat, three numbers each, as the `position` attribute of a geometry holds them, or as triples
`[x, y, z]`. three.js is not needed: any list of points works, and a geometry is only a handy
source of them. Four points make a pyramid on a triangle:

```js
const pyramid = new Hull([[0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]])
```

Points inside the film do not count, and neither does a dent: the hull of a slab cut as a
star is a slab of five sides. Fewer than 4 points, or points all on one plane, throw `RangeError`.

Its mass is its density times its volume, and how hard it is to turn is worked out from its shape
when it is made.

[Convex hulls](../../examples/hulls/ "demo")

## 32 vertices at most

A hull keeps 32 vertices at most, which is exactly a cylinder of 16 sides. Given more, it keeps
the 32 that lie farthest from one another: the shape left is inside the first, a little smaller.
A ball of 8000 points keeps 81% of its volume, a cylinder of 64 sides becomes one of 16.
`new Hull(points, { vertices: 12 })` keeps fewer, which costs less: see below.

## Where a body with a hull is

A body is where its *center of mass* is, the point it balances on, turned along the three axes
it spins most simply about. For a box that is its middle. For a cone it is a quarter of the way
up from its base. So a hull does not keep its points as you gave them: it keeps them as measured
from that center, along those axes.

| | |
| --- | --- |
| `positions`, `indices` | The hull as it collides, for a `BufferGeometry`: vertices from its center of mass, and triangles over them. Draw this, and the drawing is where the body is. |
| `center` | Where the center of mass is, among the points you gave. |
| `turn` | How the hull's own axes are turned from yours, a quaternion. |
| `volume` | In m³. |
| `count` | How many vertices it kept. |

A body made at `position: hull.center, turn: hull.turn` lies exactly on the points you gave. To
draw a finer mesh of your own on the body, move it once the other way: translate its geometry by
minus `center`, then turn it by the inverse of `turn`.

## How it meets things

Two hulls, or a hull and a box, are tried along a list of directions, as two boxes are along 15:
the normals of the faces of both, and one direction for each pair of an edge of one and an edge
of the other. The direction along which they are least far in says which way to push them
apart. Then a face of one is cut along the outline of a face of the other, and the corners left
are the points of contact, 8 at most; or two edges give the one point where they pass nearest.
On a wall or the floor, a hull touches with its vertices.

A ball or a capsule meets a hull at the point of the hull nearest its core, on a face, an edge
or a corner: a ball set on the ridge of a roof rests a radius above the ridge. A capsule lying
along a face gets a contact at each end, as on a [box](./shape-capsule.md#one-contact-or-two).

In tests told in the logbook ([chapters 159](../logbook/159-a-hull-on-the-floor.md) and
[160](../logbook/160-hull-against-hull.md)): a cylinder lying on the floor rested at 0.4904 m, as
a prism of 16 sides of radius 0.5 m must; a tower of six cubes made as hulls stood at the same
heights as one of six boxes, to a tenth of a millimeter; two bars crossed edge on edge rested
1.2828 m up, where arithmetic says.

## What it costs

A hull costs much more than a box, and the more edges it has the more it costs. Nearly all of
it is in finding the contacts. In a heap of 120 bodies falling together, on a Mac with an Apple M1 in
Chrome, that took 0.4 ms a step with boxes, 1 ms with cubes made as hulls, 2.4 ms with
cylinders of 8 sides, 4 ms with cones of 16 sides and 5.5 ms with cylinders of 16 sides; the
rest of a step took 4 to 6 ms for all of them
([chapters 163](../logbook/163-where-the-time-of-a-hull-goes.md) to [165](../logbook/165-only-the-edges-that-are-near.md)). One run each, in a browser with
no window open: they say which is more, not what your scene will take. Fewer sides cost less: a wheel of 8 sides
rolls worse and collides twice as fast.

The number of bodies costs less than it seems. With 16 times as many, 1920, a whole step took
19 ms with cylinders of 16 sides, 13 ms with cylinders of 8 sides and 8 ms with boxes; with
7680, 64, 45 and 22 ms ([chapter 166](../logbook/166-how-many-hulls.md)).

## Drawing

In the body's row the shape is a number of 3 or more, and each hull has its own:
`world.shapeOf(hull)` gives it, once a body with that hull was given to the world. Draw an
instanced mesh for each hull, from its `positions` and `indices`, and show an instance only where
the row says that number: see [what a renderer reads](./drawing.md#rigid-bodies). The half sizes
in the row are those of the box around the hull, measured from its center of mass.

## Limits

- **A particle meets a hull by the planes of its faces:** right over a face, and near an edge or
  a corner as if the hull were sharp there and a hair wider, by a part of the particle's radius.
- **On a ground with hills a hull touches with 8 of its vertices,** and does not feel a ridge of
  the ground between them: on a ground rough at the scale of the hull it can sink onto a ridge.
- **A world started with no hull cannot take one later:** add or `prepare` a body with a hull
  before `init`, or `reshape` throws.
- All the bodies that share a hull are the same size: no scale for each body yet.
- A cylinder of 16 sides rolls on its edges, not smoothly.
- Deep heaps of cones and cylinders creep for a long time before they sleep, as heaps of
  capsules do.
- Not run on a phone yet.
