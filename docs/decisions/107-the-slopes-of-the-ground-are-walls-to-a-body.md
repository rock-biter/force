# 107 · The slopes of the ground are walls to a body

*Accepted · December 15, 2026 · The user, on Claude's proposal. Written while building round bodies on a ground with hills ([chapter 147](../logbook/147-a-ball-down-a-hill.md)), it settles what [decision 106](./106-how-things-meet-a-ground-with-hills.md) left open, where the contacts with the ground are kept. The user waited to accept it until boxes too were built on it ([chapter 148](../logbook/148-a-crate-on-a-ridge.md)) and the ground could change ([chapter 149](../logbook/149-a-ground-given-again.md))*

**Decision:** we will keep the contacts of a rigid body with a ground with hills as its contacts with a wall are kept: a set for each slope it touches, 4 at most, after its sets with the walls; and try a capsule at points along its core, 5 at most, no farther apart than it is wide.

## Why

A body has a set of contacts for each neighbour and for each wall, and a set has one normal. The passes of a substep, which solve, give friction and bounce, and let a body sleep, read sets and know nothing of what made them. A ball on a ground with hills touches slopes, each with its normal: so a slope is a wall that the pass which finds the contacts makes up once a step, from the triangles under the body. Nothing else changes: the friction and the bounce of the two materials, the rolling resistance and the sleep came with no new code, and a ball rolled down a slope of 20° as far as the formula says, to 5 mm in 4.8 m.

Four slopes: a ball in a corner where three folds meet touches three. A slope keeps the place it had one step ago, known by its normal, so that its contacts keep what they remember.

A capsule is a segment with a radius. Its two ends alone would miss a ridge that comes up between them. Points along the segment, each met as a ball, find it: lying across a roof with both ends in the air, a capsule rested on the top.

## Not chosen

- **Contacts by triangle,** a set for each, as Rapier keeps them: a ball on a flat ground crosses a triangle every few steps, and what a contact remembers would be lost at each. three-avbd met this and matches by normal too.
- **The wall slots a world does not use:** a world with 6 walls would have none left for the ground.
- **A capsule by the nearest points of its segment and each triangle's edges:** exact, and one contact where a capsule lying flat needs two to stand still. Points are simpler and gave the right rest.

## Consequences

- Every body has 30 sets of contacts in place of 26, also in a world with no hills: 15% more memory for the sets, and nothing more read.
- A body touching more than 4 slopes at once loses the others. Seen later, in a bowl of faces smaller than the ball in it ([chapter 152](../logbook/152-passes-of-ones-own.md)): with the first four found a ball of 40 cm sank 12 cm into its sides; with the four it is deepest in, it rests where it should.
- A capsule longer than 8 times its radius has points farther apart than it is wide: a ridge can come up between two.
- A box uses the same sets ([chapter 148](../logbook/148-a-crate-on-a-ridge.md)): its corners as balls of no radius, and the ridges of the ground against its faces, the way out then being that of the face.
- Corrected by [decision 112](./112-a-plane-only-where-it-is-the-ground.md): on a ground rough at the scale of its grid bodies floated over pits and fell through them ([chapter 154](../logbook/154-a-ground-that-gives-way.md)).

## Revisit if

A long capsule sinks on rough ground, or a body in a pit of many slopes is not held.
