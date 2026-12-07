# 084 · Walls as things, met by bodies and particles

*Accepted · December 7, 2026 · The user, who chose a class for walls, the ground made with it, walls that bodies meet too and the convention of three.js, and accepted the rest, proposed by Claude*

**Decision:** we will have a class `Wall`, a plane with no end, made with `new Wall({ normal, constant })` as three.js makes a `Plane`: the normal points to where things are, and the plane holds the points p where `normal · p + constant = 0`, so a wall at x = −12 that faces +x has a constant of 12. Walls are given to a world with `world.add`, before `init`, like every other thing ([decision 081](./081-a-world-is-filled-then-started.md)), and moved by changing their fields, which the world reads before every step, as it does for `PointGravity` ([decision 078](./078-gravity-as-sources-that-add-up.md)): a wall that changes wakes every body. `Ground` stays the class of the ground ([decision 079](./079-a-ground-one-adds.md)), and a level ground makes a `Wall` facing up inside it. Rigid bodies meet walls as they meet the floor today, and particles as they do now; a kinematic body goes through them. A world has 6 walls at most, the ground among them. The walls said with the particles, `particles: { walls }` and `world.particles.setWalls` ([decision 083](./083-starting-again-and-the-room-that-grows.md)), go.

*Walls that move by their fields are superseded by [decision 086](./086-walls-stay-where-they-are.md): walls stay where they are made.*

## Why

A wall is a thing in the world, as a body is, and the ground is a wall that faces up: the user wants them said that way, and wants a box of walls to hold crates as it holds particles. Today a world has two ideas of the same plane: a floor at y = 0 that only bodies meet, and planes that only particles meet. In the engines read in [chapter 116](../logbook/116-gravity-and-ground-in-other-engines.md), a plane with no end is a shape given to a body that does not move (Jolt, PhysX, Godot); our bodies are kept in a grid by their center, and a plane has neither a center nor an end, so a plane as a shape of a body asks for more than this step. Moving a wall by its fields is what a box that turns needs. The `Ground` class stays apart because the user wants it to hold, later, ground with hills, which is not a plane. Six is what the shaders of the particles have room for.

## Not chosen

- **A plane as the shape of a fixed body,** `new Body({ type: 'fixed', shape: new Plane(…) })`, as the engines read do: later, with the classes of shapes the user wants (a box, a sphere, a capsule…).
- **Walls met by particles alone,** as today: a box of walls would not hold crates.
- **A distance from the center of the world along the normal,** as the walls of the particles have it today: the same number as three.js's `constant` with its sign turned. A developer who knows three.js would have to turn it each time; the shaders turn it once.

## Consequences

- In the shader of the bodies, a set of contacts for each wall in place of the one for the floor: 26 sets a body in place of 21, about a quarter more memory for the sets, and a few more points to test once a step.
- A wall that moves does not push with a speed: a body it moves into is pushed out as from an overlap, a little at each step. Pressing a pile against another wall, it sinks into the crates: 5 cm at 12 cm/s, 20 cm at 30 cm/s, 36 cm at 60 cm/s, and 2 cm are still in at rest after it stops; a kinematic slab at 30 and 60 cm/s, 3 and 26 mm ([chapter 122](../logbook/122-walls-that-bodies-meet.md)). Written first as "may be thrown", before it was measured.
- The demos with walls give them as things: the heap, the particles of many sizes, the box that tilts.

## Still open

A wall that moves as a kinematic body does, pushing what it meets at its speed. More than 6 walls. Ground with hills.

## Revisit if

A scene needs more walls, or the sets of the walls show in the time of a step.
