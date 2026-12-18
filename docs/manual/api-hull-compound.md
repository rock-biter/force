---
title: Hull and Compound
group: API
order: 3
---

Two shapes of a [body](./api-body.md) are made before the body, once, and shared by as many bodies
as you like, as one three.js geometry is shared by many meshes: a `Hull`, a convex shape around
points, and a `Compound`, several shapes held together as one body. What they are, how they meet
other things and what they cost is on their pages: [convex hulls](./shape-hull.md) and
[bodies of several parts](./shape-compound.md). This page lists what they take and what they have.

```ts
import { Body, Compound, Hull, World } from 'force-gpu'
import { ConeGeometry } from 'three'

const world = new World({ device })

// a cone of 12 sides, 40 cm of radius and 1 m high, as a hull
const cone = new Hull(new ConeGeometry(0.4, 1, 12).getAttribute('position').array)

// a dumbbell: a bar along x with a ball at each end
const dumbbell = new Compound([
  { shape: { capsule: [0.03, 0.8] }, turn: [0, 0, 0.707, 0.707] },
  { shape: { ball: 0.15 }, position: [-0.5, 0, 0], density: 7800 },
  { shape: { ball: 0.15 }, position: [0.5, 0, 0], density: 7800 },
])

world.add(new Body({ shape: { hull: cone }, position: [0, 2, 0] }))
world.add(new Body({ shape: { compound: dumbbell }, position: [2, 1, 0] }))
await world.init()
```

## Hull

```ts
new Hull(points: ArrayLike<number> | ArrayLike<Vec3>, options?: HullOptions)
```

`points` in meters: flat, three numbers each, as the `position` attribute of a three.js geometry
holds them (`geometry.getAttribute('position').array`), or as triples `[x, y, z]`. Points inside
the shape do not count. You do not need three.js: any list of points will do.

### HullOptions

| Option | Type | Default | What it is |
| --- | --- | --- | --- |
| `vertices` | `number` | 32 | The most vertices it keeps, from 4 to 32. Given more points, it keeps those that lie farthest from one another: fewer vertices, a cheaper body. |

### Throws

`RangeError` for fewer than 4 points, points that all lie on one plane, a point that is not three
numbers, or a `vertices` that is not a whole number from 4 to 32.

### Properties

| Property | Type | What it is |
| --- | --- | --- |
| `positions` | `Float32Array` | The vertices it kept, three numbers each, in meters, measured from its center of mass along its own axes. Read only. |
| `indices` | `Uint16Array` | Triangles over `positions`, three vertex numbers each, counterclockwise seen from outside: with `positions`, a three.js `BufferGeometry` of the shape that collides. Read only. |
| `count` | `number` | How many vertices it kept. |
| `center` | `Vec3` | Where its center of mass is, among the points as you gave them. Read only. |
| `turn` | `Quat` | How its own axes are turned from those of the points you gave. Read only. |
| `volume` | `number` | In m³. Read only. |

A body made at `position: hull.center, turn: hull.turn` lies exactly where the points were. Why a
hull moves its points to its center of mass is in [where a body with a hull is](./shape-hull.md#where-a-body-with-a-hull-is).

## Compound

```ts
new Compound(parts: readonly CompoundPart[])
```

From 1 to 16 parts (`COMPOUND_PARTS`), placed as you would place meshes in a three.js `Group`.

### CompoundPart

| Field | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `shape` | `PartShape` | m | required | A box, a ball, a capsule or a hull, given as to a body: `{ box }`, `{ ball }`, `{ capsule }`, `{ hull }`. Not another compound. |
| `position` | `Vec3` | m | `[0, 0, 0]` | Where the part's center is among the parts. |
| `turn` | `Quat` | | not turned | How the part is turned. |
| `density` | `number` | kg/m³ | 1000 | How dense the part is against the others: an iron head on a wooden handle is 7800 and 600. Only the ratios count: the body says its own `density` or `mass`. |

### Throws

`RangeError` for no part or more than 16, or a part whose sizes or density cannot be; `TypeError`
for a part that is itself a compound.

### Properties

| Property | Type | What it is |
| --- | --- | --- |
| `parts` | `readonly PlacedPart[]` | The parts as the compound keeps them, each a `{ shape, position, turn }` measured from its center of mass along its own axes: draw each part there and the drawing is where the body is. Read only. |
| `center` | `Vec3` | Where its center of mass is, among the parts as you placed them. Read only. |
| `turn` | `Quat` | How its own axes are turned from yours. Read only. |

A body made at `position: compound.center, turn: compound.turn` lies exactly where you placed the
parts.

## In a world

- **Give one before `init`.** A world compiles the code that meets hulls, or compounds, only if a
  body added or prepared before `init` has one. A body with a hull or a compound given to a world
  that started without one throws `Error`, from `world.add` and from `body.reshape`.
- **Drawing.** In the row of a body, the shape is 3 or more for a hull and below 0 for a compound,
  one number for each: `world.shapeOf(hull)` or `world.shapeOf(compound)` gives it. See
  [what a renderer reads](./drawing.md#rigid-bodies).
- **One size.** All the bodies that share a hull or a compound have its size: for a larger one,
  make another.

## Types

| Type | What it is |
| --- | --- |
| `HullOptions` | what `new Hull` takes after the points |
| `CompoundPart` | a part, as `new Compound` takes it |
| `PlacedPart` | a part as the compound keeps it: `{ shape, position, turn }` |
| `PartShape` | the shape of a part: any `BodyShape` but `{ compound }` |
| `HULL_VERTICES` | 32, the most vertices a hull keeps |
| `COMPOUND_PARTS` | 16, the most parts a compound has |
| `HullFace`, `HullEdge` | types of the engine's own: what a hull keeps of its faces and edges for the shaders. Not needed to use a hull. |
