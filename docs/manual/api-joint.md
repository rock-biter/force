---
title: Joint
group: API
order: 4
---

After 0.23.2. A `Joint` holds two rigid bodies together, or one and the world: a door on its frame, the
links of a chain, a lift on its rail. What each type is for, and how to choose: [joints](./joints.md).

```ts
import { Body, Joint } from 'force-gpu'

// a wheel that turns by itself, on a stand. The stand is a body of type 'fixed', one that never
// moves: not to be confused with the joint of that name, a weld between two bodies
const stand = world.add(new Body({ type: 'fixed', shape: { box: [0.2, 2, 0.2] }, position: [0, 1, 0] }))
const wheel = world.add(new Body({ shape: { ball: 0.4 }, position: [0, 2, 0.6], mass: 10 }))
const axle = world.add(
  new Joint({
    type: 'hinge',
    a: stand,
    b: wheel,
    at: [0, 2, 0.6],
    axis: [0, 0, 1],
    motor: { speed: 1, maxForce: 50 },
  }),
)
```

## Constructor

```ts
new Joint(options: JointOptions)
```

### For every type

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `type` | `JointType` | | | `'ball'`, `'distance'`, `'hinge'`, `'slider'` or `'fixed'`. |
| `b` | `Body` | | | The body it holds. |
| `a` | `Body` | | the world | The body `b` is joined to. |
| `touch` | `boolean` | | `false`; `true` for a `distance` | Whether the two bodies can still touch each other. |
| `breakForce` | `number` | N | never | It breaks if it must hold more. |
| `breakTorque` | `number` | N·m | never | It breaks if it must hold a turn of more. |

All places and directions are in the world, as the bodies stand when the joint enters: at `world.init`,
or at the `world.add` of a world that runs.

### ball

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `at` | `Vec3` | m | | Where the two are held. |
| `axis` | `Vec3` | | `[0, 1, 0]` | The direction `cone` and `twist` are about: along the arm, for a shoulder. |
| `cone` | `number` | rad | no limit | How far the axis can lean from where it starts. |
| `twist` | `[number, number]` | rad | no limit | How far `b` can turn about the axis, from where it starts. |
| `friction` | `number` | N·m | 0 | How much it resists turning, any way. |

### distance

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `from` | `Vec3` | m | the center of `a` | The point on `a`, or in the world: with no `a` it must be there. |
| `to` | `Vec3` | m | the center of `b` | The point on `b`. |
| `limits` | `[number, number]` | m | its length when it enters, a rod; with a motor or a spring, any | The shortest and the longest it can be. |
| `motor`, `spring`, `friction` | | | none | See [below](#motor-and-spring). |

### hinge

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `at` | `Vec3` | m | | A point of the axis. |
| `axis` | `Vec3` | | | What it turns about, of any length but 0. |
| `limits` | `[number, number]` | rad | no limit | How far `b` can turn from where it starts, thumb of the right hand along the axis. Turns add up: 7 is more than a whole one. |
| `motor`, `spring`, `friction` | | | none | See [below](#motor-and-spring). |

### slider

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `axis` | `Vec3` | | | The way it goes, of any length but 0. |
| `at` | `Vec3` | m | the center of `b` | Where the two are held. |
| `limits` | `[number, number]` | m | no limit | How far `b` can go from where it starts. |
| `motor`, `spring`, `friction` | | | none | See [below](#motor-and-spring). |

### fixed

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `at` | `Vec3` | m | the center of `b` | Where the two are held: where it bends when it gives, and what `breakTorque` is about. |

### Motor and spring

One at most of `motor`, `spring` and `friction`. The numbers are radians and newton meters for a
hinge, meters and newtons for a slider and a distance.

| `motor` | Unit | Default | What it is |
| --- | --- | --- | --- |
| `speed` | rad/s, m/s | | How fast. Below 0 goes the other way, if there is no `to`. |
| `to` | rad, m | goes on and on | Where to go and stay, counted as `limits` are. |
| `maxForce` | N·m, N | no limit | The most it pushes. |

| `spring` | Unit | Default | What it is |
| --- | --- | --- | --- |
| `frequency` | Hz | | How many times a second it swings with what the joint holds. |
| `damping` | | 0.5 | How fast the swing dies: 1 with no bounce, 0 as slowly as [the steps let it](./joints.md#limits-motors-springs-friction). |
| `to` | rad, m | where it is when the spring is given | Where it rests, counted as `limits` are. |

`friction` is a number, in newton meters for a hinge and newtons for the others.

### Throws

- `TypeError` if the `type` is not one of the five, `b` is missing, a `ball` or a `hinge` has no `at`,
  a `hinge` or a `slider` has no `axis`, or a `distance` has neither `a` nor `from`.
- `RangeError` for an `axis` of length 0; `limits` in the wrong order, or a length below 0; two of
  `motor`, `spring` and `friction`; a `motor`, a `spring` or `limits` on a `ball` or a `fixed`, a
  `friction` on a `fixed`, a `cone` or a `twist` on what is not a `ball`; a `frequency`,
  a `breakForce` or a `breakTorque` that is not more than 0; a `friction`, a `cone`, a `damping` or a
  `maxForce` below 0.
- `Error` if `a` and `b` are the same body.

## Methods

### read

```ts
read(): Promise<JointReading | undefined>
```

How the joint is now, read back from the GPU in a few milliseconds: `value`, the number left free (the
angle of a hinge or the twist of a ball in radians, how far a slider moved or how long a distance is in
meters); `force`, how hard it holds, in newtons; `torque`, how hard it holds from turning, in newton
meters. A motor, a spring and the friction of what is not a `ball` are counted in the two, as they are
for `breakForce` and `breakTorque`. `undefined` if the joint is in no world that runs.

### set

```ts
set(settings: JointSettings): void
```

Changes how it holds while the world runs, from the next step on: any of `limits`, `cone`, `twist`,
`motor`, `spring`, `friction`, `breakForce`, `breakTorque`. Only what is given changes, and a `motor`,
a `spring` or a `friction` takes the place of another. `false` takes away a motor or a spring, and
`limits: undefined` the limits; a `distance` left with no limits, motor or spring is a rod, as long
as it is then. Its two bodies wake.

```ts
lift.set({ motor: { speed: 0.7, to: 2.2 } }) // to the floor above
```

Throws `RangeError` as the constructor does, and then the joint stays as it was.

## Properties

| Property | Type | What it is |
| --- | --- | --- |
| `type`, `a`, `b` | | As given. |
| `broken` | `boolean` | Whether it broke, under `breakForce` or `breakTorque`. Known a few frames after, and `false` again once it is removed. |
| `index` | `number` | Its row in the world's table, -1 while it is in none. |

## In a world

- `world.add(joint)` before `init`, or at any time after it in a world that started with a joint,
  added or [prepared](./api-world.md#prepare), or with a rope tied to a body. Its bodies must be in the
  same world: `init` throws `Error` otherwise, and `add` after it.
- `world.remove(joint)` lets the two go, and they wake. It can be added again, but its places are the
  ones it was made with: if its bodies have moved since, make another.
- `world.remove(body)` removes the joints of the body too.
- `world.clear()` takes the joints out with everything else.

## Types

| Type | What it is |
| --- | --- |
| `JointOptions` | what `new Joint` takes: `BallJointOptions`, `DistanceJointOptions`, `HingeJointOptions`, `SliderJointOptions` or `FixedJointOptions` |
| `JointType` | the five names |
| `Motor`, `JointSpring` | what `motor` and `spring` take |
| `JointSettings` | what `set` takes |
| `JointReading` | what `read` gives |
