---
title: Joints
group: How the engine works
order: 7
---

From 0.24.0. In three.js a door is a mesh inside a `Group` placed at the hinges: you turn the group,
and the door follows. Here the door is a rigid body as free as any other, and a *joint* is a rule the
solver keeps true at every step: "this edge of the door stays on the frame". What the rule leaves
free, turning about the hinges, is up to gravity, to hits, to who pushes.

```ts
import { Body, Ground, Joint, World, requestGPUDevice } from 'force-gpu'

const device = await requestGPUDevice()
const world = new World({ device, ground: new Ground() })

// a door 80 cm wide, and its hinges along its left edge
const door = world.add(
  new Body({ shape: { box: [0.8, 2, 0.05] }, position: [0, 1.05, 0], mass: 20 }),
)
world.add(new Joint({ type: 'hinge', b: door, at: [-0.4, 1.05, 0], axis: [0, 1, 0] }))
await world.init()
```

A joint holds the body `b` to the body `a`, or to the world when there is no `a`, as here. Every
option is in [Joint](./api-joint.md).

[Every joint in one place](../../examples/joints/ "demo")

## Five types

Beside another, a body can move in six ways: along three lines, and around three. A joint takes some
away, and its type says which.

| Type | What stays free | For |
| --- | --- | --- |
| `'ball'` | the three turns; within a `cone` and a `twist`, if given | the links of a chain, shoulders and hips |
| `'distance'` | everything but the length between two points | rods, springs, a rope that weighs nothing |
| `'hinge'` | one turn, about an `axis` | doors, wheels, elbows |
| `'slider'` | one move, along an `axis` | drawers, lifts, pistons |
| `'fixed'` | nothing | what must break, or be held for a while |

Two things that never part are better as [one body of several parts](./shape-compound.md): it costs
less, and cannot come loose.

## Where it is

You say it once, in the world, as the two bodies stand when the joint enters: `at` for a place, `axis`
for a direction. From then on each body carries its own half of it. So put the bodies where they
belong first: a joint does not pull together two that start apart, it holds them at that distance.

A `distance` has two points, `from` on `a` and `to` on `b`: the centers of the two if you say nothing.

## Limits, motors, springs, friction

A `hinge`, a `slider` and a `distance` leave one number free: how far it turned, in radians; how far
it moved, in meters; how long it is, in meters. The first two are 0 where the bodies are when the
joint enters. That number can have limits, a lowest and a highest, and one *drive*:

```ts
// opens up to 90° one way, and not at all the other: point your right thumb along the axis, and
// your fingers curl the way it can turn
new Joint({ type: 'hinge', b: door, at, axis: [0, 1, 0], limits: [0, Math.PI / 2] })

// a rope of 2 m: any length up to there. With no limits a distance is a rod
new Joint({ type: 'distance', a: hook, b: load, limits: [0, 2] })
```

- **`motor: { speed, to, maxForce }`** pushes toward a speed, as a wheel that turns, or with `to`
  toward a place, where it stays: a lift. It pushes as hard as it must, up to `maxForce`: with no
  `maxForce` nothing stops it.
- **`spring: { frequency, damping, to }`** pulls back to a place. You say how many times a second it
  swings with what it holds, not how stiff it is: 1 is soft, 10 is stiff, for a feather and for a
  car. A `damping` of 1 comes back with no bounce, less swings longer. Not for ever, even at 0: the
  steps take something, and the more the quicker it swings. With 3 substeps one swing a second loses a
  tenth of its width in a second, five a second nearly all of it.
- **`friction`** is a rusty hinge: it resists, up to so many newtons, or newton meters for a hinge.

One of the three at a time. A `ball` has its `cone`, its `twist` and a `friction`.

[A door, and what drives it](../../examples/docs/live/joint-door/ "live")

## Heavy loads on long chains

A chain of twenty links of 1 kg holds a weight of 1 kg well. With 100 kg at its end its links come
apart as it swings: in each pass of the solver a link hears only its two neighbours, and the hook
learns late how heavy the load is. We let such a chain go from level and added up all its gaps at the
worst moment: 60 mm with 1 kg at its end, 174 with 100 kg, 724 with 1000.

The cure is one joint more, a *tether*, from the hook straight to the load:

```ts
// never farther from the hook than the chain is long
new Joint({ type: 'distance', a: hook, b: load, from: top, to: loadAt, limits: [0, chainLength] })
```

With it the gaps, added up, are 50, 60 and 70 mm. A tether knows only a straight line: if the chain goes
around a pole, the load can go farther than it should.

[A chain with a load](../../examples/docs/live/joint-chain/ "live")

A rope or a cloth can be tied to a rigid body too, and a rope gets its tether by itself: see
[on a rigid body](./ropes-and-cloths.md#on-a-rigid-body).

## Joints that break

With `breakForce`, in newtons, or `breakTorque`, in newton meters, a joint lets go when it must hold
more. It breaks on the GPU, in that step; the page knows a few frames later:

```ts
if (weld.broken) world.remove(weld) // it holds nothing any more: this only frees its place
```

Once it is out, `broken` is `false` again, so this line can run at every frame.

How much a joint holds now is in `await joint.read()`, a good way to choose the number: a beam of 10
kg and 1 m welded by one end weighs on its weld with 98 N and 49 N·m. A hit asks for much more than a
weight, for a moment.

Leave some room over what it must hold: in the first step of a world a joint asks for up to a tenth
more than the weight. In 0.24.0 it asked for up to two thirds more where its body was less than 10 cm
from the ground or from another body, without touching it, and could break at once. After 0.24.0 this
is so only under 1 mm, where the two count as touching.

## While the world runs

Joints come and go at any time, with `world.add` and `world.remove`, also those made just now: they
need not be prepared. But the world must have started with one joint at least, added or prepared,
so that the code for joints is there. A rope tied to a body counts too, since its tether is one.

`joint.set({ motor: { speed: 2 } })` changes what you give, from the next step; `false` takes away a
motor or a spring. A body that leaves the world takes its joints with it.

To move a thing by hand, join it to a `kinematic` body and move that: this is how the demo holds what
the pointer takes, with a `distance` and a spring.

## What to know

- **Two joined bodies do not touch each other,** except for a `distance`; `touch` says otherwise. Two
  bodies joined to the same third do touch: leave room between them.
- **They [sleep](./rigid-bodies.md#sleep) and wake together:** a body at rest is skipped by the solver,
  and one that is joined to a body that moves is not at rest. A motor that has somewhere to go keeps its
  two bodies awake; one that has arrived does not.
- **Under a fast swing or a hit the parts open a little,** and close again: the joint that opened the
  most, in a doll that falls on the floor, opened by 4 mm; in a heap of 64 dolls, by 24 to 35.
- **`place` moves one body,** not what is joined to it: the joint then pulls them together again,
  hard. Move all of them, or take the joint out first.
- **Cost,** on a Mac M1 in Chrome: 400 dolls, 4400 parts and 4000 joints, 6 ms a step, where 4400
  loose boxes take 4.8. A single joint among those boxes brings them to 6.2; a world with none pays
  nothing.
- Not there: gears, pulleys, a wheel and its suspension in one joint, joints on soft bodies (they are
  [held by a body](./api-soft-body.md#holding-it-by-a-rigid-body)), a way to ask which body is under
  the pointer.

How it works inside: all five types are one joint with six directions, each locked, limited, driven or
free, solved with the contacts of each body ([decision 136](../decisions/136-one-joint-with-six-directions.md),
[theory](../topics/joint.md)).
