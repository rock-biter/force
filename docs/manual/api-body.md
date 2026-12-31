---
title: Body
group: API
order: 2
---

A `Body` is a rigid body: a box, a ball, a capsule, a convex hull or several of them as one that keeps its shape, falls, slides, rolls and
stacks. It
is made with `new`, and given to a world with `world.add`, or with `world.prepare` to come in later
([decision 081](../decisions/081-a-world-is-filled-then-started.md)). How the engine solves bodies
is in [Rigid bodies](./rigid-bodies.md).

```ts
import { Body, Ground, World } from 'force-gpu'

const world = new World({ device, ground: new Ground() })

// a crate of 1 m of light wood, a ball of 20 cm thrown sideways, a table top that never moves
world.add(new Body({ shape: { box: [1, 1, 1] }, position: [0, 3, 0], density: 400 }))
world.add(new Body({ shape: { ball: 0.2 }, position: [-3, 1, 0], velocity: [6, 2, 0], mass: 1 }))
// a log: a capsule of 15 cm of radius, its straight part 1.2 m long, lying along x
world.add(
  new Body({
    shape: { capsule: [0.15, 1.2] },
    position: [2, 1, 0],
    turn: [0, 0, -0.707, 0.707],
  }),
)
world.add(new Body({ type: 'fixed', shape: { box: [4, 0.1, 2] }, position: [0, 1, -3] }))

// a ball that you move, and the simulation does not
const hand = world.add(new Body({ type: 'kinematic', shape: { ball: 0.6 }, position: [0, 0.6, 3] }))
await world.init()

// at every frame
hand.moveTo([x, 0.6, z])
world.update(seconds)
```

[Crates and balls](../../examples/docs/live/bodies/ "live")

## Constructor

```ts
new Body(options: BodyOptions)
```

### BodyOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `shape` | `BodyShape` | m | required | `{ box: [x, y, z] }`, its whole sizes as a three.js `BoxGeometry`; `{ ball: radius }`, as a `SphereGeometry`; or `{ capsule: [radius, length] }`, as a `CapsuleGeometry(radius, height)`: `length` is its straight part, along its own y axis ([decision 092](../decisions/092-a-capsule-as-three-js-draws-it.md)). Capsules from 0.2.1. From 0.21.0, `{ hull }`: a convex hull made once with `new Hull(points)` and shared by bodies ([decision 115](../decisions/115-a-hull-from-points.md)). Each shape has a page: [boxes](./shape-box.md), [balls](./shape-ball.md), [capsules](./shape-capsule.md), [convex hulls](./shape-hull.md), and from 0.21.0 `{ compound }`, [several parts as one body](./shape-compound.md). |
| `type` | `BodyType` | | `'dynamic'` | Who moves it: see below. |
| `position` | `Vec3` | m | `[0, 0, 0]` | Where its center is. |
| `turn` | `Quat` | | `[0, 0, 0, 1]`, not turned | How it is turned, as a quaternion x, y, z, w. Any length: it is made of length 1. |
| `velocity` | `Vec3` | m/s | `[0, 0, 0]` | How fast it goes at the start. Not for a kinematic body, whose speeds come from `moveTo` and `turnTo`. |
| `spin` | `Vec3` | rad/s | `[0, 0, 0]` | How fast it turns at the start, around the direction of the vector. As above. |
| `density` | `number` | kg/m³ | 1000, as water | Its mass is this times its volume. |
| `mass` | `number` | kg | from the density | In place of a density: when both are given, the mass wins. |
| `gravityScale` | `number` | | 1 | What gravity is multiplied by for this body: 0 none, 2 twice, less than 0 falls the other way. |
| `material` | `Material` | | the world's own | From 0.2.2. What it is made of: how much it grips and bounces where it touches another thing. See [Material](./api-material.md). |

A crate of 1 × 1 × 1 m with the default density weighs 1000 kg; a ball of radius 0.2 m, 33.5 kg; a
capsule of radius 0.15 m and length 1.2 m, a cylinder and a ball, 99 kg.
`mass` and `density` count only for a dynamic body: the others have none.

`Vec3` is `readonly [number, number, number]` and `Quat` is `readonly [number, number, number,
number]`: a three.js `Vector3` or `Quaternion` gives them with `toArray()`.

### BodyType

| Type | Moved by | Use it for |
| --- | --- | --- |
| `'dynamic'` | the simulation: gravity, contacts, particles | crates, balls, bricks |
| `'fixed'` | nothing: it never moves, as if its mass had no end | a floor, a table, a pillar |
| `'kinematic'` | you, with `moveTo` and `turnTo`; nothing in the simulation stops it | a hand, a paddle, a moving platform, a turntable |

A kinematic body pushes what it meets as a body that moves at its speed and never gives way, and it
goes through walls ([decision 069](../decisions/069-three-kinds-of-bodies.md)). A body's type is
fixed when it is made.

### Throws

`RangeError` if a size or the radius is not more than 0, the mass of a dynamic body (given, or from
the density) is not more than 0, the turn has a length of 0, or the gravity scale is not a number. After 0.24.0, also if the position or
the turn is not made of numbers.

## Properties

| Property | Type | What it is |
| --- | --- | --- |
| `type` | `BodyType` | Read only. |
| `index` | `number` | Its row in the world's body buffer while it is in a world, -1 when it is in none. Read only. A renderer finds the body there: see [What a renderer reads](./drawing.md#rigid-bodies). |
| `shape` | `BodyShape` | Read only: the shape last given, in `new Body`, `reset` or `reshape`. |
| `material` | `Material \| undefined` | Read only: the material it was made with, `undefined` for one that takes the world's own. |
| `gravityScale` | `number` | Read and written. Changed while the world runs, the body goes on from where it is, and wakes if it slept. Throws `RangeError` if it is not a number. |

## Methods

A command does nothing at once: it is written on the GPU before the next steps. Before the body
is in a world, a command changes how it will come in.

### moveTo

```ts
moveTo(position: Vec3): void
```

For a kinematic body: where its center must be now, in meters. It travels there at the speed that
takes it there, so what it meets on the way is pushed as by a body that comes at it, and what lies
on it is carried. Call it at every frame, before `world.update`; with no new `moveTo`, it stops where
you last said.

After `update` it is up to a step behind, as every body is: see
[`world.alpha`](./drawing.md#between-two-steps).

Up to 0.24.0 it covered the whole way since the last step in the steps of its own frame, none, one or
two. Unless frames and steps kept the same pace it went by jerks, and what lay on it slid: after
0.24.0 a steady move is steady, down to 15 frames a second, where the world starts to lose time.

Throws `TypeError` if the body is not kinematic, and after 0.24.0 `RangeError` if the position is not
made of numbers.

### turnTo

```ts
turnTo(turn: Quat): void
```

After 0.24.0. For a kinematic body: how it must be turned now, as a quaternion of any length. It turns
there about its center, at the speed that takes it there: it carries what lies on it, and
pushes what it hits at the speed of the point that hits. Call it at every frame, as `moveTo`; each of the two leaves the other
as it was.

```ts
turned.setFromAxisAngle(up, angle) // three.js: a Quaternion, a Vector3, radians
table.turnTo(turned.toArray())
```

It takes the short way, so it must have less than half a turn to go: at 30 frames a second or more,
under 10 turns a second is safe. For a hull or a compound the center is
its center of mass. To turn a body about another point, as a door about its hinges, give it both its place
and its turn.

Throws `TypeError` if the body is not kinematic, `RangeError` if the turn has a length of 0 or is not
made of numbers.

### place

```ts
place(position: Vec3): void
```

Puts the body somewhere at once, at rest, without travelling: a teleport. What is there finds the
body inside it, and is not pushed by how fast it came. For a start, not for a move: a kinematic
body that must push things moves with `moveTo`. If it was told to turn in the same frame, it is turned
so at once too.

### reset

```ts
reset(options: Partial<Omit<BodyOptions, 'type' | 'material'>>): void
```

Makes the body again, with what is given in place of what it had: where it is, how it is turned,
its shape, its mass, its speed. Not its type, nor its material: those stay as the body was made. It
is at rest unless a `velocity` or a `spin` is given. For a body
used again, as a ball shot a second time:

```ts
ball.reset({ position: [0, 2, 5], velocity: [0, 3, -8] })
world.add(ball) // if it was prepared, or removed
```

### reshape

```ts
reshape(shape: BodyShape): void
```

Changes its shape. The contacts see a larger or smaller body at once, not a surface that comes at a
speed. The demos use it to grow and shrink the kinematic ball under the pointer.

A dynamic body goes on from where it is, as fast as it went, and wakes if it slept; its mass
follows its new volume if it was made with a `density`, and stays if it was made with a `mass`.
What it now overlaps pushes it out over the next steps, as it does a body made inside another.

Throws `RangeError` at once for a size that cannot be: the body keeps the shape it had. Throws
`Error` for a dynamic body in a world that runs, given a hull or a compound when the world was
started with no body of that kind: the code that meets such a shape was not compiled. Add or
prepare one before `init`.

## What the CPU knows of a body

FORCE does not read back where the GPU has moved a body. So "where it was last put" is the last
position you gave: in `new Body`, `place` or `reset`, or for a kinematic body the last `moveTo`.
How it is turned goes the same way: the last `turn` you gave, or the last `turnTo`.
This matters in two places:

- `reset` with no `position`, and `world.add` of a body that was removed, put it back there, not
  where it was when it left.
- Up to 0.2.2, `reshape` on a dynamic body did the same: it went back to the last position you
  gave, with the velocity last given. From 0.21.0 it changes the shape where the body is.

To know where a body is now, read the body buffer: [Reading on the CPU](./drawing.md#reading-on-the-cpu).

A body that is placed, made again with `reset`, given another shape, or added to a world that runs
wakes if the row it has was asleep, and its contacts are found again. Up to 0.2.2 a body asleep
that was moved with `place` stayed asleep where it was put, in the air too, and so did a body
added in the row of one that had left asleep.

`reset` and `reshape` throw `RangeError` at once for what cannot be, a size of 0 or a mass below
0, and the body stays as it was. Up to 0.2.2 the error came only when the body was written: from
the next `world.update` or `world.run`.

## Methods for the engine

`madeOf`, `enter`, `leave`, `prepare` and `takeParts` are the world's: calling them breaks the
table of bodies. From 0.21.0 they are no longer in the types of the package. `body.prepare` has
nothing to do with `world.prepare`.

## Limits in 0.21.1

- Four shapes: boxes, balls, capsules from 0.2.1 and [convex hulls](./shape-hull.md#limits) from 0.21.0, and [several of them as one body](./shape-compound.md). What holds two bodies together is a [joint](./api-joint.md), from 0.24.0.
- A body finds 20 neighbours at most, the bodies near it it can touch, unless the world was made with another number: [how many neighbours](./rigid-bodies.md#how-many-neighbours).
- A body keeps the [material](./api-material.md) it was made with: `reset` does not change it.
- Bodies meet particles in a world made with `particles`: see [Particles meet bodies](./particles-meet-bodies.md).

## Types

| Type | What it is |
| --- | --- |
| `BodyOptions` | what `new Body` takes |
| `BodyShape` | `{ box: Vec3 } \| { ball: number } \| { capsule: [radius, length] } \| { hull: Hull } \| { compound: Compound }` |
| `BodyType` | `'dynamic' \| 'fixed' \| 'kinematic'` |
| `Vec3`, `Quat` | three and four numbers |
