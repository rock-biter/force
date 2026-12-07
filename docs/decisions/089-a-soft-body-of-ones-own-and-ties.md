# 089 · A soft body of one's own, and ties between two

*Accepted · December 7, 2026 · The user asked for both, after looking at how the fringes of the floating cloth are made ([chapter 128](../logbook/128-the-code-behind-each-demo.md))*

**Decision:** we will have a class `SoftBody`, for a body made of particles and springs as the user wants it, and a method `world.tie`, that joins a particle of one thing to a particle of another with a spring.

- `new SoftBody({ positions, springs, give, damping })`: four numbers for each particle, where it starts and 1 / its mass (0 for one held), as `Particles` takes them. The springs are pairs of particle numbers, as the index of a three.js `LineSegments`. Each rests at the length it has at the start; `give` and `damping` hold for all. `softBody.spring(a, b, { rest, give, damping })` adds one with its own values. The engine makes the groups, the names and the body number. `Rope` and `Cloth` are soft bodies laid out for the user.
- `world.tie(one, i, other, j, { rest, give, damping })`, before `init`: a spring between particle `i` of `one` and particle `j` of `other`, a rope, a cloth or a soft body. Its rest length is the distance at the start, unless given. A joint takes as many ties as it needs.

## Why

In the showcase `floating-cloth` the user made a carpet with fringes by hand. Each fringe is a rope of its own particles. Its first particle touches a particle of the border, joined to it by one spring, and a second spring, from the row inside, keeps the fringe from folding back onto the carpet. With `world.tie`, that is two lines for each fringe, and the same method sews two cloths together or ties ropes into a net. A soft body of one's own covers what a rope and a cloth do not: a cloth from a 3D model, as the T-shirt is, or a shape that is neither.

## Not chosen

- **`rope.tieStart(cloth, column, row)` alone:** fringes only.
- **A particle shared by two things:** the names of a rope would no longer follow each other, and the drawing gains nothing, since a renderer can start a fringe at the particle it is tied to, as `FringeView` does.
- **The description of [decision 080](./080-ropes-and-cloths-as-one-description-with-builders.md):** given to a `reset`, which the user turned down. This is the same idea as a thing one adds.

## Consequences

- The world sorts every spring into groups that share no particle when it starts, `Rope` and `Cloth` keeping their own order as a start, and makes room for more groups than 12 when it needs them: each group is one more pass.
- To lay a fringe next to a border, a page needs to know where a particle of a cloth starts before `init`: `Cloth` gets a method that says it, for a radius.
- Ties are made before `init`, as ropes and cloths are added, for now.

## Still open

- **One body or two.** Are two tied things one body for the pushes? As one, a fringe that went through the carpet can come back, as in `floating-cloth`; as two, it never goes through, but stays stuck when it does. Always one, a choice on each tie, or a method that makes one thing out of two: to try on a carpet that falls on its fringes.
- A tie to a rigid body, with joints. Particles of other sizes in a soft body. The names.
