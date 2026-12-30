---
title: Rope
group: API
order: 6
---

A `Rope` is a chain of particles, one diameter apart, each joined to the next by a spring. It
swings, drapes over bodies and piles up on the ground. The rope says how long it is and where it
lies; the world lays out its particles when it starts, since only then does it know their radius
([decision 082](../decisions/082-a-cloth-and-a-rope-placed-like-a-mesh.md)). How springs are
solved is in [Springs](./springs.md). How ropes, cloths and soft bodies are made and held, from the start: [ropes, cloths and soft
bodies](./ropes-and-cloths.md).

```ts
import { Ground, Rope, World } from 'force-gpu'

// particles of 5 cm: a rope of 3 m has 31 of them, 10 cm apart
const world = new World({ device, ground: new Ground(), particles: { radius: 0.05 } })

// from a point 4 m up to one 3 m to the side, held by its first particle: it swings down
const rope = world.add(new Rope({ from: [0, 4, 0], to: [3, 4, 0] }).pinStart())
await world.init()

rope.first // the name of its first particle: 0, the first thing of springs added
rope.count // 31
```

A world takes ropes only if it was made with `particles: { radius }`.

[A rope's give](../../examples/docs/live/rope-give/ "live")

## Constructor

```ts
new Rope(options: RopeOptions)
```

A rope is said in one of three ways: by `particles`, by `length`, or by `from` and `to`.

### RopeOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `particles` | `number` | | | How many particles: 2 at least. |
| `length` | `number` | m | | How long: as many particles as fit one diameter apart, so up to half a diameter shorter or longer than asked. |
| `position` | `Vec3` | m | `[0, 0, 0]` | Where its middle is, with `particles` or `length`. |
| `turn` | `Quat` | | not turned | How it is turned, with `particles` or `length`: the rope lies along Z before it is turned. |
| `from`, `to` | `Vec3` | m | | Its first particle at `from`, and the others one diameter apart toward `to`. In place of a size, a position and a turn. |
| `give` | `number` | mm/N | 0 | How much a spring gives: 0 is a rod. |
| `damping` | `number` | | 0 | How fast a spring's own swing dies, a damping ratio: 0 never, 1 with no bounce. |
| `material` | `Material` | | the particles' own | From 0.2.2. What it is made of: how much it grips where it touches another thing. See [Material](./api-material.md#particles-ropes-and-cloths). |
| `mass` | `number \| (k: number) => number` | kg | 1 | The mass of every particle, or of particle k, from 0. |

**Laying out.** With `particles` or `length`, the rope is a straight line along the Z axis through
`position`, turned by `turn`. With `from` and `to`, particle 0 is at `from`, and the rope has
`round(distance / diameter) + 1` particles, at least 2: its last particle is within half a diameter
of `to`. When `from` and `to` are given, `position` and `turn` are not read.

**Give.** A spring with a give of 1 mm/N stretches about 1 mm for each newton that pulls it: holding
up a particle of 1 kg, which weighs 9.81 N, it is about 1 cm longer. The give is the inverse of
stiffness (its technical name is *compliance*), so 0 is a spring that does not stretch at all. How
close the springs come to it depends on `springRounds`: see [World](./api-world.md#particlesettings).

**Damping.** It slows how fast a spring stretches and shrinks back, not how the whole rope swings.
To stop a rope from swinging, give the particles some `drag` with `world.particles.set`.

### Throws

At once, `RangeError` if the rope is said by none of the three ways or by more than one, `particles`
is not a whole number of at least 2, `length` is not more than 0, `give` or `damping` is less
than 0, or `mass` is a number that is not more than 0.

At `world.init`, `RangeError` if `mass` is a function that gives one that is not more than 0, or
if a pinned particle is past the end of a rope said by its `length` or its two ends: how many
particles such a rope has depends on the radius of its world. A rope said by `particles` refuses
it in `pin`.

## Methods

Each returns the rope, so they chain: `new Rope({ … }).pinStart().pinEnd()`. Call them before
`world.init`.

| Method | What it does |
| --- | --- |
| `pin(...particles: number[])` | Holds these particles where they start, as if their mass had no end. Particle 0 is the first. Throws `RangeError` for a number that is not a whole number of 0 or more, or past the end of a rope said by `particles`. |
| `pinStart(body?: Body)` | Holds its first particle. |
| `pinEnd(body?: Body)` | Holds its last particle. |

A held particle has 1 / mass of 0 in the world's buffer, and stays where it started. It cannot be
let go, or moved, once the world runs.

After 0.23.2, with a [`Body`](./api-body.md), given last to `pin` as in `pin(4, crate)`, the
particles are tied to it where they are on it when the world starts, and each pulls the other: see
[on a rigid body](./ropes-and-cloths.md#on-a-rigid-body). They keep their mass, which the body
carries. `world.init` throws `Error` if the body was not added to the same world.

## Properties

| Property | Type | What it is |
| --- | --- | --- |
| `first` | `number` | The name of its first particle in the world, once the world has started; -1 before. Particle `k` of the rope is name `first + k`. |
| `material` | `Material \| undefined` | As given; `undefined` for one made of the particles' own. Read only. |
| `count` | `number` | How many particles it has, once the world has started; 0 before, since a rope said by its length learns its count from the radius. |

A renderer finds particle `k` in the row `registerBuffer[first + k]`: see
[What a renderer reads](./drawing.md#names-and-the-register). Both are plain fields: do not write them.

`weave`, which lays the particles out when the world starts, is the world's: it is not in the
types of the package.

## In a world

- A rope is added before `init`, and stays: it cannot be prepared, or removed while the world runs.
- Its particles have the world's radius. Two particles of the same rope can pass each other where
  the rope crosses itself, as the springs pull them
  ([decision 088](../decisions/088-ropes-and-cloths-choose-the-shaders-for-sizes.md)).
- A rope can be tied to another rope, a cloth or a soft body with `world.tie`: see
  [Soft body and ties](./api-soft-body.md#ties).
