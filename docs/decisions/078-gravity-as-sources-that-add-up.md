# 078 · Gravity as sources that add up

*Accepted · December 6, 2026 · The user, after reading how other engines do it ([chapter 116](../logbook/116-gravity-and-ground-in-other-engines.md))*

**Decision:** we will take the gravity of a world as one vector, by default, or as a list of up to 8 sources whose pulls add up at every point: vectors, and pulls toward a point, each a `PointGravity` with a position, a strength, a range beyond which it does nothing (none by default) and a way to fall with the distance: not at all, in a straight line down to nothing at the range, or with the square of the distance from a radius on. A rigid body has a number that multiplies gravity for it, its gravity scale. When a source changes, the engine wakes every body that sleeps; when a body's scale changes, that body.

## Why

The gravity toward a point was a line of a shader rewritten when it was compiled: one point, fixed, of one strength ([chapter 103](../logbook/103-gravity-toward-a-point.md)). The user wants kinds of gravity as things to add, several at once, and ones that can move. Of six engines read, five have one vector and leave the rest to forces the user applies; Godot has regions with a gravity of their own, toward a direction or a point, and that is the shape nearest to this. Rapier and PhysX warn that a change of gravity does not wake what sleeps: here the engine does it, since it knows when a source changed.

## Not chosen

- **Regions, as in Godot:** a source that acts only inside a shape, and five ways to combine by priority. A range and a falloff do a region's work, and "they add up" is one rule.
- **A soft edge at the range:** with a pull that does not fall, it stops at once at the range; a pull that falls in a straight line has no step. Enough for now.
- **A gravity scale for each particle:** equal particles have no place for a number each. It will be a property of a kind of particle, in the table of materials ([decision 055](./055-a-row-for-each-material.md)).
- **Forces applied by the user at every step:** what the other engines offer; on a GPU it would mean a buffer of forces written from the page each frame.

## Consequences

- Every particle and every body adds up all the sources at every substep: the cost grows with their number. Measured in [chapter 117](../logbook/117-more-than-one-gravity.md).
- "Down" is no longer one direction: it is where the sum points, at each place. The levels of the particles still take down for −y, and are right only with a gravity along it.
- The floor no longer goes away by itself with a gravity toward a point: it is said apart.
- A command that changes one number of a dynamic body, and leaves the rest to the GPU, exists now: the gravity scale is the first.

## Still open

A gravity toward a plane. A pull whose strength follows another rule. The levels with a gravity that is not along −y. The sleep of particles when gravity changes.

## Revisit if

The cost of the sources shows on a phone, or a demo needs regions.
