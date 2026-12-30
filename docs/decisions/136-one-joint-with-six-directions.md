# 136 · One joint with six directions, and ties solved where the finer thing is

*Accepted · December 30, 2026 · The user, on Claude's proposal, after [chapter 203](../logbook/203-six-ways-to-move.md) and the [theory of joints](../topics/joint.md)*

**Decision:** we will build one joint inside, with six directions each locked, limited, driven or free, solved with the contacts in the 6 equations of each body, and give the user its common cases by name; what ties a rope, a cloth or a soft body to a rigid one is solved where the finer thing is solved, and the body gets the push.

## Why

A hinge, a drawer, a weld differ only in which directions are free. One function on the GPU is less to write, to test and to run than one for each type: PhysX, Rapier and Newton chose this. And FORCE's solver already gathers rules on a body into 6 equations ([decision 053](./053-rigid-bodies-as-blocks-after-the-particles.md)), where a joint is a contact that also pulls.

Which names, in this order, each a step with a demo:

1. **point** and **distance**, a longest or a fixed length or a spring: chains, wrecking balls. Heavy on light comes first because it is what fails.
2. **hinge**, with limits, a motor and friction: doors, wheels, mills.
3. **a rope or a cloth tied to a rigid body**, both ways: cranes, sacks, hammocks between two crates.
4. **slider**, and **fixed** with a force that breaks it.
5. **ball with a cone and a twist:** ragdolls.

How they are solved, from the trial in [`joint.mjs`](../topics/joint.mjs): the growing stiffness and the remembered force of our contacts; for chains a **tether**, a distance joint from end to end, which cut the gaps under 100 times the load from 386 mm to 62; and the pull that turns (*geometric stiffness*), which our contacts leave out and without which a chain with no tether blew up at 1000 times.

## Not chosen

- **One stiffness for every joint,** as Newton since version 1.9. At its 1e5 N/m the joints were too soft for our heavy loads; at 1e6 the gaps were smaller than ours, but at 9 rounds a step chains with light loads gained up to a quarter of their fall in energy, from nothing. In the steps of 1/600 s Newton advises both go away, for eleven times the work.
- **A joint never less stiff than its load,** as three-avbd offers: the smallest gaps without a tether, but in our trial it made up to five times the energy of the fall. It may be our version of it.
- **More rounds alone:** twice the rounds halve the gaps, for twice the time.
- **A solver for a whole chain at once, or bodies that keep only their angles:** exact, but a second engine beside ours, for trees and chains alone.
- **Gears, racks, pulleys, rails, one joint that copies another:** one request in all the issues we read.
- **Following only,** as Jolt and Godot do with cloth: a cloak follows, but a load cannot hang.

## Consequences

- Two joined bodies do not touch each other, unless asked. They must have different colors and wake together, which is work to do: today a body that finds no color free [shares one](../open-points.md).
- The pass that solves bodies has 7 storage buffers of 8, one of them never used by it: joints take that place first ([decision 052](./052-room-to-spare-in-every-shader.md)).
- A rope tied to a soft body given as a shape goes through a small rigid one.
- A tether is right only for a chain that hangs free, not for one that goes round something.

## Still open

- **The words.** Our guess: `world.add(new Joint({ type: 'hinge', a: frame, b: door, at: [0, 1, 0], axis: [0, 1, 0], limits: [0, 1.6] }))`, with the place given once, in the world, as things stand at the start.
- How fast a gap is closed: 10% a substep did better than the 1% of our contacts, but with no tether it made energy at 1000 to 1, and with one a little in a chain of 50.
- Whether the tether of a chain is made by the engine or asked for. A spring in newtons per meter, or as how fast it swings. How the page learns that a joint broke.

## Revisit if

Limits or motors shake, or contacts and joints on the same body fight: neither was tried.
