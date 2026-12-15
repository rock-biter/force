# 106 · How things meet a ground with hills

*Accepted · December 15, 2026 · The user, on Claude's proposal, after six ideas in chat and reading how six engines build a ground of heights ([chapter 145](../logbook/145-a-ground-with-hills.md))*

**Decision:** we will test everything against each triangle of the ground it is over, in full: a particle, a ball and a capsule by the nearest point of the triangle, a box by separating axes; with a cap on the triangles of one body, an edge between two triangles that counts only where the ground folds as a ridge by more than 5°, and whatever is under the ground pushed back up.

## Why

Testing a box by its corners alone is cheap and has a hole: a ridge that comes up between the corners is not seen. None of the six engines does it: all take the triangles under the box around the body and run the whole test on each ([chapter 145](../logbook/145-a-ground-with-hills.md)). A sphere needs the nearest point, not the plane: on a ridge the plane of the next slope, carried past the top, would push a sphere that does not touch it.

Two triangles lying flat share an edge, and a body sliding over it can meet it as a corner and be bumped by a floor that has none, a *ghost collision*. Jolt, Bullet, PhysX, Rapier and three-avbd let an edge count only where the ground folds outward, by about 5°, and give every other contact the normal of the face.

A ground of triangles has no thickness, and a fast thing passes it between two steps. But a grid has one height for each place: what is lower is inside, and can be put back.

## Not chosen

- **Corners only for boxes:** the hole of the ridge, unless squares are much larger than bodies.
- **No cap:** a body as wide as the ground would test every triangle. three-avbd stops at 64 triangles for a body, and says when it did.
- **Leaving the seams alone,** as Godot: crates that slide would hop on flat ground.
- **Continuous detection** against the ground, for fast things: more than the push from below, for now.

## Consequences

- A box against a triangle is a new test, kin to our box against box. It comes third, after particles and round bodies.
- The contacts of a body with the ground can be more than the 8 a wall gives: their room is to be found.
- A thing pushed up from below gains height it did not have: a little energy made, as every push out of an overlap.

## Still open

The cap, and what a body does past it. How many triangles a particle tests: 8 if it is smaller than a square. Where the contacts with the ground are kept (settled by [decision 107](./107-the-slopes-of-the-ground-are-walls-to-a-body.md)), and how a contact that holds is known again when the triangle under it changes: three-avbd lost its friction there. The 5°.
- Corrected by [decision 112](./112-a-plane-only-where-it-is-the-ground.md): on a ground rough at the scale of its grid bodies floated over pits and fell through them ([chapter 154](../logbook/154-a-ground-that-gives-way.md)).

## Revisit if

A crate hops on flat ground, or slides where it should hold when it crosses a seam.
