---
title: Materials and gravity
group: How the engine works
order: 11
---

Push a rubber ball and an ice cube across a wooden table. The ball rolls, the cube slides far and
stops late. Drop both from 1 m: the ball comes back up, the cube does not. Two numbers say this:
how much a thing grips, its *friction*, and how much it bounces, its *restitution*. Together they
make a *material*. Every option is in [Material](./api-material.md) and [Gravity](./api-gravity.md).

## Friction and bounce

```ts
import { Body, Ground, Material, World, requestGPUDevice } from 'force-gpu'

const device = await requestGPUDevice()
const rubber = new Material({ friction: 1, restitution: 0.8 })
const ice = new Material({ friction: 0.05 })

const world = new World({ device, ground: new Ground({ material: ice }) })
world.add(new Body({ shape: { ball: 0.2 }, position: [0, 2, 0], material: rubber }))
await world.init()
```

**Friction**, µ, is 0 or more: 0 slides on anything, about 0.05 is ice on ice, 1 is rubber on
rubber. The more grip, the steeper the slope a crate stays still on. The default is 0.5.

**Restitution** is from 0 to 1: the share of its speed a thing keeps when it bounces. A ball of
0.5 dropped from 1 m comes back to 0.5² × 1 m, 25 cm: the height goes with the square of the
speed. The default is 0, no bounce.

One material serves as many things as are made of it: make it once and give the same one to all.
Bodies, walls, the ground, sets of particles, ropes, cloths and soft bodies take one. Its numbers
can change while the world runs, and everything made of it follows from the next step:

```ts
rubber.restitution = 0.4
```

[Materials on a slope](../../examples/slope/ "demo")

[A row of balls that bounce](../../examples/bounce-row/ "demo")

## The world's own, and the particles' own

What is given no material is not without one:

- **A body, a wall or the ground** is made of the world's own, `world.material`: `friction` and
  `restitution` of `new World`, 0.5 and 0 by default. `world.set({ friction: 0.8 })` changes it.
- **Particles, ropes, cloths and soft bodies** are made of the particles' own,
  `world.particles.material`: `particles: { radius, friction }`, 0.5 by default.
  `world.particles.set({ friction: 0.3 })` changes it.

[A pile, its friction, rounds and levels](../../examples/docs/live/pile-friction/ "live")

## Two materials that touch

Friction and bounce belong to two things together, not to one: rubber grips much on wood and
little on wet glass. So where two things touch, the world mixes the numbers of their two
materials by a rule:

- **friction:** the root of the product, √(a × b). Rubber at 1 on ice at 0.05 gives 0.22. A
  material with no friction slides on everything.
- **bounce:** the larger of the two. A rubber ball bounces on any floor.
- A material against itself is what it says, whatever the rule.

You can give another rule, as two functions of the two numbers, `mix`; or give the numbers of one
pair that no rule would find, with `world.pair`:

```ts
// the smaller friction and the product of the bounces, in place of the default rule
world.set({ mix: { friction: Math.min, restitution: (a, b) => a * b } })

world.pair(rubber, ice, { friction: 0.1 }) // only what is given: the bounce stays the rule's
const sand = new Material({ friction: 0.6 })
world.pair(sand, rubber, { restitution: 0 }) // sand that does not bounce off a rubber floor
```

`mix` can also be given to `new World`.

The rule is asked once for each two materials, not at every contact, and must give the same
whichever comes first. `pair` works before and after `init`.

**32 materials at most in a world**, its own among them: the world keeps a
number for every pair, and their count grows with the square. One more throws `RangeError` when
the thing made of it is given to the world.

What is not there yet: two particles do not bounce off each other, only off walls, the ground and
bodies. How much a ball resists rolling is one number for the whole world, `rolling`.

## Gravity is a vector

By default gravity is 9.81 m/s² down the Y axis, `[0, -9.81, 0]`: every second, what falls goes
9.81 m/s faster. It can be any vector, the same everywhere, and pulls bodies and particles alike.

```ts
const moon = new World({ device, gravity: [0, -1.62, 0] })
const space = new World({ device, gravity: [0, 0, 0] }) // none
const windy = new World({ device, gravity: [2, -9.81, 0] }) // a pull to +x too
```

## A pull toward a point

A `PointGravity` pulls toward a point: a planet, a black hole, a magnet. Up to 8 sources, vectors
and points, add up at every place.

```ts
import { PointGravity } from 'force-gpu'

// a planet of radius 5 m at the origin: 9.81 m/s² at its surface, a quarter at 10 m from its center
const planet = new PointGravity({ position: [0, 0, 0], falloff: 'inverse-square', radius: 5 })
const world = new World({ device, gravity: [planet], particles: { radius: 0.1 } })
```

How strong the pull is at a distance `d` from the point, its *falloff*, with `strength` 9.81 m/s²
by default:

| Falloff | The pull |
| --- | --- |
| `'none'`, the default | `strength`, at every distance |
| `'linear'` | full at the point, down to nothing at `range`: it needs a `range` |
| `'inverse-square'` | `strength` up to `radius`, then `strength × radius² / d²`: it needs a `radius` |

A `range`, in meters, cuts the pull to nothing beyond it. A `strength` less than 0 pushes away.

[A point that pulls](../../examples/docs/live/point-gravity/ "live")

[A solar system](../../examples/gravity-points/ "demo")

## Changing gravity

The fields of a `PointGravity` can change at any time: the world reads them before its next steps
and wakes the bodies that sleep. A planet that goes around is a point whose `position` you change
at every frame. To put another gravity in place of the world's, use `world.set`:

```ts
planet.position = [orbit * Math.cos(angle), 0, orbit * Math.sin(angle)]
world.set({ gravity: [0, 9.81, 0] }) // upside down
```

A body can feel more or less of it with `gravityScale`: 1 by default, 0 none, 2 twice, less than 0
falls the other way. It can be changed while the world runs, and the body wakes.

```ts
const balloon = world.add(new Body({ shape: { ball: 0.3 }, gravityScale: -0.2 }))
balloon.gravityScale = 0 // from the next step, no gravity: it goes on from where it is
```

Particles have no scale of their own: they all feel the world's gravity in full.
