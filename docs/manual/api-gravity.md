---
title: Gravity
group: API
order: 10
---

Gravity is an option of the world. By default it is 9.81 m/s² down the Y axis, as on Earth. It can
be any vector, the same everywhere, or a pull toward a point, a planet or a black hole, or up to 8
of these whose pulls add up ([decision 078](../decisions/078-gravity-as-sources-that-add-up.md)).
It pulls bodies and particles alike. Told from the start, with examples: [materials and gravity](./materials-and-gravity.md).

```ts
import { PointGravity, World } from 'force-gpu'

// the Moon: 1.62 m/s² down
const moon = new World({ device, gravity: [0, -1.62, 0] })

// no gravity at all
const space = new World({ device, gravity: [0, 0, 0] })

// a planet of radius 5 m at the origin, with no ground: 9.81 m/s² at its surface,
// a quarter of that at 10 m from its center
const planet = new PointGravity({ position: [0, 0, 0], falloff: 'inverse-square', radius: 5 })
const world = new World({ device, gravity: [planet], particles: { radius: 0.1 } })
```

[A point that pulls](../../examples/docs/live/point-gravity/ "live")

## The gravity option

```ts
type Gravity = Vec3 | readonly GravitySource[]
type GravitySource = Vec3 | PointGravity
```

| Given | What it is |
| --- | --- |
| `[x, y, z]` | One pull, the same everywhere, in m/s². |
| a list of sources | Their pulls added up at every point: vectors, and `PointGravity`. 8 sources at most (`MAX_GRAVITY_SOURCES`). |
| `[0, 0, 0]`, or `[]` | No gravity. |

A body can feel more or less of it, or none, with its `gravityScale`: see [Body](./api-body.md).

## PointGravity

```ts
new PointGravity(options: PointGravityOptions)
```

A pull toward a point. How strong it is at a distance from the point depends on its falloff.

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `position` | `Vec3` | m | required | The point things fall toward. |
| `strength` | `number` | m/s² | 9.81 | How strong the pull is. Less than 0 pushes away. |
| `range` | `number` | m | no limit | Beyond this distance from the point, no pull. |
| `falloff` | `Falloff` | | `'none'` | How the pull changes with the distance: see below. |
| `radius` | `number` | m | 0 | For `'inverse-square'`: the distance at which the pull is `strength`. |

### Falloff

At a distance `d` from the point, in meters, inside the range:

| Falloff | The pull, in m/s² | Like |
| --- | --- | --- |
| `'none'` | `strength`, at every distance | a well with steep sides |
| `'linear'` | `strength × (1 − d / range)`: full at the point, nothing at `range` | a pull that fades out |
| `'inverse-square'` | `strength` up to `radius`; beyond, `strength × radius² / d²` | a planet: a quarter of it at twice the radius |

At the point itself, less than 0.1 mm from it, there is no way to fall, and no pull.

### Changing it while the world runs

The fields of a `PointGravity`, `position`, `strength`, `range`, `falloff` and `radius`, can be
changed at any time. The world reads them before its next steps, and wakes the bodies that sleep,
since what held them still may no longer do. A planet that goes around the sun is a point gravity
whose `position` you change at every frame:

```ts
planet.position = [orbit * Math.cos(angle), 0, orbit * Math.sin(angle)]
world.update(seconds)
```

To put another gravity in place of the one the world has, use `world.set`:

```ts
world.set({ gravity: [0, 9.81, 0] }) // upside down
```

### Throws

A source that cannot be is refused at once, with a `RangeError`: by `new PointGravity`, by the
field of a `PointGravity` when it is set, which then keeps the value it had, by `new World` and by
`world.set`. Only what two fields say together waits for the next `world.update` or `world.run`:
a `'linear'` falloff whose range you then set to no limit. Up to 0.2.2 `new PointGravity` and its
fields checked nothing, and every error came at the next step. What is refused:

- more than 8 sources;
- a vector, a position or a strength with a number that is not a finite number;
- a range that is not more than 0;
- `'linear'` with no range;
- `'inverse-square'` with a radius that is not more than 0.

## Types and constants

| Name | What it is |
| --- | --- |
| `Gravity` | the gravity option: a vector, or a list of sources |
| `GravitySource` | a vector or a `PointGravity` |
| `Falloff` | `'none' \| 'linear' \| 'inverse-square'` |
| `PointGravityOptions` | what `new PointGravity` takes |
| `MAX_GRAVITY_SOURCES` | 8 |
| `gravityTable` | the sources as the shaders read them: see [Low-level exports](./api-low-level.md) |
