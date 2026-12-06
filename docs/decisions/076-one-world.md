# 076 · One world

*Accepted · December 6, 2026 · The user, once bodies and particles were both in the package ([chapter 108](../logbook/108-the-particles-move-in.md), [chapter 111](../logbook/111-what-the-trials-left.md))*

**Decision:** we will have one `World` in the package, that holds the rigid bodies and the particles and runs their passes together in fixed steps. The first `World`, of particles that fall on a floor, and `BodyWorld` leave the package. In this first cut the particles are given as numbers, all at once, before a step; how one says a heap, a rope or a cloth is a decision of its own, after.

## Why

The package had three things that ran a simulation and did not know each other ([decision 071](./071-a-world-for-the-bodies.md) said the two worlds would become one). What held them together was a page of the examples: the clock, the rows of the bodies written before the steps, the order in which the passes of bodies and particles take turns. Someone who installs the package could not write that. Two cuts, since the world can be compared with what the demos do today, and the way to say ropes and cloths asks for more thought than a move.

## Not chosen

- **A new name next to the old two:** nothing on npm breaks, and three worlds stay in the package.
- **Particles added one by one while the world runs:** their buffers are made of the size of the scene today; it waits for a need.
- **The whole API of the particles now:** a move and a design at once.

## Consequences

- The next version on npm breaks who uses 0.1: it will be 0.2.0.
- The first world stays in `examples/first-world/`, as it was, for the two demos made with it and for the guides that teach from its code.
- What kind of particles a world has, of one size or of many, is said when the world is made ([decision 075](./075-one-radius-unless-sizes-are-asked-for.md)).
- A world with particles always runs the passes of the bodies, at least for one ([decision 074](./074-nothing-in-a-simulation-outside-the-engine.md)).
- Ropes, cloths, the box that tilts and every slider of the demos are not in the world yet: the page of the heaps still calls the passes by itself.

## Still open

The page of the heaps on the world, with its tools that measure. How to say a heap, a rope, a cloth. Whether the passes stay public. Gravity as a vector, and a floor that is not at y = 0.

## Revisit if

A demo needs something the world cannot give without opening its inside.
