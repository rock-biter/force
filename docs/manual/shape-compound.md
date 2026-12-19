---
title: Bodies of several parts
group: Rigid body shapes
order: 5
---

A table is a top and four legs. A cup is a bottom and four sides. As a
[convex hull](./shape-hull.md) each would be a solid block, since a film stretched around a table
closes the room under it. A *compound* is one rigid body made of several parts: it moves and
turns as one thing, and meets other things with the shape of each part, so a ball rolls under the
table and sand fills the cup. It is one of the shapes a [rigid body](./rigid-bodies.md) can have.
From 0.21.0
([decision 119](../decisions/119-a-body-of-several-parts.md)).

## Giving one

```js
import { Body, Compound } from 'force-gpu'

// a hammer: a handle, a capsule along y, and a head of iron across its top
const hammer = new Compound([
  { shape: { capsule: [0.035, 0.6] }, density: 600 },
  { shape: { box: [0.3, 0.12, 0.12] }, position: [0, 0.36, 0], density: 7800 },
])

// one compound, as many bodies as you like (world: a World, see Getting started)
world.add(new Body({ shape: { compound: hammer }, position: [0, 2, 0] }))
world.add(new Body({ shape: { compound: hammer }, position: [1, 3, 0] }))
```

A `Compound` is made once and shared, as a geometry is shared by meshes. It takes its parts as
you would place meshes in a three.js `Group`:

| Of a part | | Default | |
| --- | --- | --- | --- |
| `shape` | a box, a ball, a capsule or a hull | required | As for a body: `{ box }`, `{ ball }`, `{ capsule }`, `{ hull }`. Not another compound. |
| `position` | `[x, y, z]`, m | the origin | Where the part's center is among the parts. |
| `turn` | a quaternion | not turned | How the part is turned. |
| `density` | kg/m³ | 1000 | How dense the part is against the others. Only the ratios count: the body says its own `density`, or its `mass`. |

From 1 to 16 parts. The weights of the parts add up, a part that lies in another counted twice.

[Bodies of several parts](../../examples/compounds/ "demo")

## Where a compound is

A body is where its *center of mass* is, the point it balances on, turned along the axes it
turns most simply about. A hammer balances near its head. So a compound does not keep its parts
where you placed them: it keeps them as placed from that center, along those axes.

| | |
| --- | --- |
| `parts` | The parts as the compound keeps them, each with its `shape`, `position` and `turn`: draw each part there and the drawing is where the body is. |
| `center` | Where the center of mass is, among the parts as you placed them. |
| `turn` | How the compound's own axes are turned from yours. |

A body made at `position: compound.center, turn: compound.turn` lies exactly where you placed
the parts. A dumbbell of 1 kg and 3 kg, 2 m long, has its center 0.5 m from the heavy end.

## How it meets things

Each part is tried as a body of its own: a box part as a box, a ball part as a ball. What two
parts find is a direction and some points. Two bodies without dents touch in one place; a
compound can touch another body in several, along different directions: a ball in the corner of
a cup rests on the bottom and against two sides. So a pair of bodies with a compound keeps up to
4 directions, 8 points each, and the parts that push the same way share one: the four legs of a
table on a floor are one direction.

For that, a body keeps four places of its list of neighbours (the bodies near it that it may
touch) for a neighbour that is a compound:
give the world more than the default 20 where compounds are close together,
`new World({ neighbours: 48 })`: see [how many neighbours](./rigid-bodies.md#how-many-neighbours).
In a heap of 120 dumbbells, 94 had no place free with 24, 13 with 48, none with 96.

## What it costs

A compound costs more than a box and less than its parts would as bodies of their own: what is
paid for is the directions it touches along, each a set of contacts to solve. In a heap of 120 bodies falling together, on a
Mac with an Apple M1 in Chrome, a step took 5.5 ms with boxes, 7 ms with boxes made as compounds of one
part, 11 ms with dumbbells of three parts and 15.5 ms with tables of five; with 1920 bodies,
10 ms with boxes and 28 ms with tables ([chapter 171](../logbook/171-a-lever-under-a-ball.md)).
One run each, in a browser with no window open: they say which is more, not what your scene will take.

In tests told in the logbook ([chapter 169](../logbook/169-parts-that-touch.md)): a table set on the floor
rested with its center where arithmetic puts it, 0.5822 m; a ball rolled under it and a crate
rested on it; a table on a table stood 0.70 m higher; a ball dropped in a cup came to rest in a
corner, on the bottom; a ball thrown at the cup from outside stopped at its side; of 2000
particles let fall on a cup, 750 filled it and none ended in its walls.

## Drawing

In the body's row the shape is a number below 0, one for each compound:
`world.shapeOf(compound)` gives it. Draw an instanced mesh for each compound, its parts merged in
one geometry from `compound.parts`, and show an instance only where the row says that number.

## Limits

- **On a ground with hills a compound touches with 8 points of its parts,** those nearest the
  ground, and with the ridges of the ground under each part that is a box, 8 squares each way at
  most. A part that is a hull, a ball or a capsule does not feel a ridge. Many compounds of many
  parts on a ground much finer than the parts are costly: each box part pays what a box pays.
- **A world started with no compound cannot take one later:** add or `prepare` a body with one
  before `init`.
- A contact of a compound remembers its force from step to step, not the two points that held,
  as a ball's: a compound at rest on a slope may creep.
- A compound that rolls, a dumbbell, is braked by `rolling` as a ball is, with the smallest of
  its half sizes as its radius: one that rolls on something larger is braked less than it
  should be. A dumbbell with balls of 0.3 m, set rolling at 2 m/s, stops after 9.22 m, for 9.26
  worked out by hand.
- More than 4 directions between two bodies, or more than 24 points along one, are left out.
- A particle of a cloth with a thickness leaves a compound along the part's face, not along the
  cloth's normal.
- Not run on a phone.
