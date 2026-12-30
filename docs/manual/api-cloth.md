---
title: Cloth
group: API
order: 7
---

A `Cloth` is a sheet of `columns` × `rows` particles, one diameter apart, each joined to its
neighbours by springs. It hangs, folds over bodies and lies on the ground. It is laid out as a
three.js `PlaneGeometry` is, so that a plane with the same number of vertices draws it
([decision 082](../decisions/082-a-cloth-and-a-rope-placed-like-a-mesh.md)). How springs are
solved is in [Springs](./springs.md). How ropes, cloths and soft bodies are made and held, from the start: [ropes, cloths and soft
bodies](./ropes-and-cloths.md).

```ts
import { Cloth, Ground, World } from 'force-gpu'

const world = new World({ device, ground: new Ground(), particles: { radius: 0.05 } })

// 40 × 30 particles, 10 cm apart: 3.9 × 2.9 m, upright, its middle 4 m up, held by its top row
const cloth = world.add(new Cloth({ columns: 40, rows: 30, position: [0, 4, 0] }).pinRow(0))
await world.init()
```

A world takes cloths only if it was made with `particles: { radius }`.

[A cloth's links](../../examples/docs/live/cloth-links/ "live")

## Constructor

```ts
new Cloth(options: ClothOptions)
```

### ClothOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `columns` | `number` | | required | Particles across, along x before it is turned: 2 at least. |
| `rows` | `number` | | required | Particles down, along y before it is turned: 2 at least. |
| `position` | `Vec3` | m | `[0, 0, 0]` | Where its middle is. |
| `turn` | `Quat` | | not turned | How it is turned, as a quaternion. Before it is turned it faces +z, as a `PlaneGeometry`. |
| `links` | `4 \| 8 \| 12` | | 12 | Springs for each particle: see below. |
| `give` | `number` | mm/N | 0 | How much a spring gives: 0 is a rod. |
| `bendGive` | `number` | mm/N | 1 | How much a link against folding gives. |
| `damping` | `number` | | 0 | How fast a spring's own swing dies, a damping ratio: 0 never, 1 with no bounce. |
| `mass` | `number \| (column: number, row: number) => number` | kg | 1 | The mass of every particle, or of the one in that column of that row. |
| `thickness` | `number` | m | none | Rigid bodies and loose particles meet the cloth as a surface this thick, pushed along its normal blended over its neighbours, not as its spheres ([decision 094](../decisions/094-a-cloth-with-a-thickness.md)). As thick as its particles, no corner of a crate passes between two of them; thinner, some do. The cloths of a world given a thickness must all have the same one: `init` throws `RangeError` otherwise. From 0.2.1. |
| `material` | `Material` | | the particles' own | From 0.2.2. What it is made of: how much it grips where it touches another thing. See [Material](./api-material.md#particles-ropes-and-cloths). |

### Links

![The springs of one particle with 4, 8 and 12 links: its row and column, then the diagonals, then the particles two places along](./figures/cloth-links.svg)

| `links` | Each particle is joined to | What it does |
| --- | --- | --- |
| 4 | its neighbours along its row and its column | keeps the cloth from stretching |
| 8 | the same, and the diagonals | keeps its squares from slanting |
| 12 | the same, and the particles two places away along the row and the column | resists folding: the cloth bends in curves, not creases ([decision 041](../decisions/041-bend-by-distance.md)) |

The links against folding have their own give, `bendGive`, so a cloth can be stiff along its
threads and still soft to fold: 1 mm/N by default, more for a cloth that falls in finer folds.
`give` and `damping` work as for a [rope](./api-rope.md#ropeoptions).

### Throws

At once, `RangeError` if `columns` or `rows` is not a whole number of at least 2, `links` is not 4,
8 or 12, `give`, `bendGive` or `damping` is less than 0, `mass` is a number that is not more
than 0, or `thickness` is not more than 0. At `world.init`, `RangeError` if `mass` is a function that gives one that is not more than
0: the world asks it then.

## The layout

The particles are numbered as the vertices of a `PlaneGeometry`: row after row from the top, each
row from left to right. Particle `i` is in column `i % columns` of row `floor(i / columns)`, and
the particle in column `a` of row `b` is number `a + b × columns`. Before it is turned, the cloth
lies in its own XY plane: row 0 on top, along +y, column 0 on the left, along −x.

So the vertex `i` of

```ts
new PlaneGeometry(width, height, cloth.columns - 1, cloth.rows - 1)
```

is particle `i` of the cloth, and the plane's triangles join the right particles. Its size does not
matter to a renderer that reads the positions from the world:
[three.js](./render-threejs.md#ropes-and-cloths) shows how, with three.js.

## Methods

Each returns the cloth, so they chain. Call them before `world.init`.

| Method | What it holds still |
| --- | --- |
| `pin(column: number, row: number, body?: Body)` | The particle in that column of that row. Throws `RangeError` if there is none. |
| `pinRow(row: number, body?: Body)` | A whole row: 0 is the top one. |
| `pinColumn(column: number, body?: Body)` | A whole column: 0 is the left one. |
| `pinCorners(size = 1, body?: Body)` | Its four corners: `size` × `size` particles at each. |

A held particle stays where it starts, as if its mass had no end. It cannot be let go, or moved,
once the world runs.

After 0.23.2, with a [`Body`](./api-body.md), they are tied to it where they are on it when the world
starts, and each pulls the other: see [on a rigid body](./ropes-and-cloths.md#on-a-rigid-body).
`world.init` throws `Error` if the body was not added to the same world.

## Properties

| Property | Type | What it is |
| --- | --- | --- |
| `columns`, `rows` | `number` | As given. Read only. |
| `count` | `number` | `columns × rows`. |
| `first` | `number` | The name of its first particle in the world, once the world has started; -1 before. Particle `i` is name `first + i`. A plain field: do not write it. |
| `material` | `Material \| undefined` | As given; `undefined` for one made of the particles' own. Read only. |
| `thickness` | `number \| undefined` | As given, in meters, if any. Read only. |

`weave`, which lays the particles out when the world starts, is the world's: it is not in the
types of the package.

## In a world

- A cloth is added before `init`, and stays: it cannot be prepared, or removed while the world runs.
- A world with a cloth runs 3 substeps and 4 passes over the springs in each, unless you say
  otherwise ([decision 043](../decisions/043-three-substeps-for-cloths.md)): set `substeps` in the
  world's options, and `springRounds` with `world.particles.set`.
- Two particles of the same cloth can pass each other where it folds over itself, as the springs
  pull them ([decision 088](../decisions/088-ropes-and-cloths-choose-the-shaders-for-sizes.md)).
- Two cloths can be sewn together with `world.tie`: see [Soft body and ties](./api-soft-body.md#ties).
