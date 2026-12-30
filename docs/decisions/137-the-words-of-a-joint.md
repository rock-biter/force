# 137 · The words of a joint, and ropes pinned to a body

*Accepted · December 30, 2026 · The user, on Claude's proposal, after [chapter 204](../logbook/204-a-wheel-a-door-a-doll.md), on the points [decision 136](./136-one-joint-with-six-directions.md) left open*

**Decision:** we will give the user one class, `Joint`, of five types, told where it is once, in the world, as its bodies stand; a spring told by its swings a second; `pin(…, body)` for a rope or a cloth held by a body; and we will make the tether of a rope ourselves, and leave that of a chain to the user.

```ts
world.add(new Joint({ type: 'hinge', a: frame, b: door, at: [0, 1, 0], axis: [0, 1, 0], spring: { frequency: 1 } }))
world.add(new Rope({ from: hook, to: top }).pinStart().pinEnd(crate))
```

## Why

- **One place, in the world.** Who builds a scene knows where the hinge is in it, not where it is on each of two turned bodies. Angles and ways start at 0 there.
- **Swings a second, not newtons per meter.** The same number is right for a feather and for a car, and none is too stiff for a step. The price: a spring loses some of its swing by itself, more if it is quick.
- **The tether.** Without it a box of 100 kg on a rope of 1 kg goes 20 m away. Between two places a rope is held at it can only be right, so we make it, unless the rope was made to stretch (`give`). In a set of joints we cannot tell a chain from a doll.
- **`pin`, with a body,** is what a soft body has ([decision 135](./135-a-rigid-body-can-hold-a-soft-one.md)).
- **A joint closes 10% of a gap a substep,** a contact 1%, and forgets its force at the same pace: with the two apart a loaded chain made energy from nothing.

## Not chosen

- **A class for each type:** five names to import for one thing.
- **A place on each body,** as most engines ask: two sums to do by hand, and a door that jumps if one is wrong.
- **An event when a joint breaks:** the page looks at every frame already. `joint.broken` is asked of the GPU while the world runs, and true a few frames late, false again once the joint is taken out.
- **Joints with no limit on when they come,** in a world that started with none: every world would carry their code.

## Consequences

- A joint made while the world runs asks where its bodies are then, and only the GPU knows: the page reads them back, or leaves the places out, for the centers.
- Joined bodies do not touch, but for a `distance`; two joined to the same third do.
- A body that holds a rope or a cloth cannot leave a world that runs.
- A world with one joint pays for the launches of all: 4400 loose boxes take 6.2 ms a step, and 4.8 with none, on a Mac M1. 400 dolls take 6.0.

## Still open

- A tether for a cloth, which stretches under a heavy body; a rope over a pulley, where a straight tether is not enough; `place` of a body that something hangs from.
- Which body is under the pointer: in the demos the page finds it.
- A motor that brings a hand, or all the joints of a doll, to a given pose. A phone.
