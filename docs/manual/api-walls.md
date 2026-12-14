---
title: Walls and ground
group: API
order: 7
---

A `Wall` is a flat plane with no end that bodies and particles meet: the four sides of a box that
keeps a heap in, a slope, a ceiling. The `Ground` is the floor at y = 0, which is a wall too. Walls
set the limits of a scene, and never move: what moves and pushes is a kinematic body
([decision 086](../decisions/086-walls-stay-where-they-are.md)).

```ts
import { Ground, Wall, World } from 'force-gpu'

const world = new World({ device, ground: new Ground(), particles: { radius: 0.1 } })

// a box with no lid, 12 m from its middle to each side: four walls that face inward
world.add(
  new Wall({ normal: [1, 0, 0], constant: 12 }), // the wall at x = −12, facing +x
  new Wall({ normal: [-1, 0, 0], constant: 12 }), // at x = 12, facing −x
  new Wall({ normal: [0, 0, 1], constant: 12 }), // at z = −12, facing +z
  new Wall({ normal: [0, 0, -1], constant: 12 }), // at z = 12, facing −z
)
await world.init()
```

Walls are not drawn: FORCE draws nothing. Draw your own, a `GridHelper` for the floor, the edges of
a box, in the same place.

## Wall

```ts
new Wall(options: WallOptions)
```

A wall is said as three.js says a `Plane`: a normal and a constant. The points `p` on the wall are
those where `normal · p + constant = 0`. The normal points out of the wall, toward where things
are. Everything behind the plane is solid: a particle that finds itself there is pushed out to the
front. Start bodies in front of every wall.

A concrete case: a wall at x = −12 that faces +x. Its normal is `[1, 0, 0]`. A point on it is
(−12, 0, 0), and 1 × (−12) + constant = 0, so the constant is 12.

### WallOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `normal` | `Vec3` | | required | The way out of the wall, toward where things are. Any length: it is made of length 1. |
| `constant` | `number` | m | 0, a wall through the origin | Where the plane is: `normal · p + constant = 0` on it. |
| `material` | `Material` | | the world's own | From 0.2.2. What it is made of, for the bodies and the particles that touch it. See [Material](./api-material.md). |

From a three.js plane:

```ts
const plane = new Plane(new Vector3(0, 1, 1).normalize(), 2)
const slope = new Wall({ normal: plane.normal.toArray(), constant: plane.constant })
```

### Throws

`RangeError` if the normal has a length of 0, or a number of the normal or the constant is not a
finite number.

### Properties and methods

| Member | Type | What it is |
| --- | --- | --- |
| `normal` | `Vec3` | As given. Read only. |
| `constant` | `number` | As given. Read only. |
| `material` | `Material \| undefined` | As given. Read only. |
| `plane()` | `() => [number, number, number, number]` | The wall as the shaders read it: the normal made of length 1, then the constant divided by the same length. |

## Ground

```ts
new Ground(options?: { material?: Material })
```

A flat floor at y = 0, which bodies and particles rest on ([decision 079](../decisions/079-a-ground-one-adds.md)).
Its one option is what it is made of, a [material](./api-material.md): the world's own unless
given. It is given to the world with the `ground` option, not with `add`:

```ts
const world = new World({ device, ground: new Ground() })
```

| Property | Type | What it is |
| --- | --- | --- |
| `height` | `number` | 0, in meters: the only height there is for now. |
| `wall` | `Wall` | The wall it is: normal `[0, 1, 0]`, constant 0. |

A ground with hills, as a grid of heights, is for later. Without a ground a world has no floor at
all, and what nothing holds falls for ever: a scene in space, with [gravity](./api-gravity.md)
toward a point, has none.

## Walls in a world

- **Six at most, the ground among them** (`WALLS`, [decision 084](../decisions/084-walls-as-things-met-by-bodies-and-particles.md)).
  So with a ground, the sixth wall added throws `RangeError`; without one, the seventh.
- **Given before `init`**, with `world.add`. After `init`, `add` of a wall throws `Error`.
- **They stay where they are.** A wall cannot be moved, and `world.remove` of a wall throws
  `Error`. `world.clear` takes the walls out with everything else: give them again before the next
  `init`. The ground, an option of the world, stays.
- **Bodies and particles meet them.** A kinematic body goes through them, as the demos' hand does.
- The friction and the bounce between a body and a wall are those of their two
  [materials](./api-material.md); so is the friction between a particle and a wall.
