# 104 · A ground with hills, as a grid of heights

*Accepted · December 15, 2026 · The user, on Claude's proposal, after six ideas in chat and reading how six engines build a ground of heights ([chapter 145](../logbook/145-a-ground-with-hills.md))*

**Decision:** we will let a `Ground` be given a grid of heights, `new Ground({ heights, rows, columns, size })`, that never moves, laid out and cut into triangles as three.js's `PlaneGeometry` is, and build it for particles first, then balls and capsules, then boxes.

## Why

A ground was one flat plane at y = 0, and [decision 079](./079-a-ground-one-adds.md) left hills to "the same class with numbers of its own". A grid of heights finds the square under a point with a `floor`, where a mesh needs a search: all six engines we read have one, and three-avbd runs it on WebGPU. Who uses the engine with three.js already has the heights, as the map that lifts a plane.

The cut matters: a square is two triangles, and the ground that is touched must be the one that is drawn. So height k is vertex k of a `PlaneGeometry(width, depth, columns − 1, rows − 1)` turned to lie flat, the first row at −z, each row from −x to +x, in meters; and the cut of a square goes from (column, row + 1) to (column + 1, row), as that geometry's triangles do. A cloth is already laid out this way ([decision 082](./082-a-cloth-and-a-rope-placed-like-a-mesh.md)).

## Not chosen

- **A mesh of triangles first,** as [decision 091](./091-the-order-of-new-shapes.md) had the order: it needs a tree to find the triangles near a body, and convex hulls were to come before. The user asked for a terrain now: it takes this place, and the rest of 091's order stands.
- **The cut of Jolt and three-avbd,** from (column, row) to (column + 1, row + 1): a ball would rest above or below what three.js draws, by as much as a square is warped.
- **A flag for each square,** as Rapier and PhysX: a byte a square, and no renderer of ours asks for it.
- **A ground that moves, or several:** nothing needs them yet.

## Consequences

- A level ground stays what it is, a wall. A ground with heights is not one of the 6 walls.
- One height for each place: no caves, no overhangs. Those are for a mesh.
- Every pass that meets the ground gets a second way to meet it, compiled only in a world that has hills.
- The manual and the skill get a page, and a demo for each of the three steps.

## Still open

The names of the options, fixed when we build them. A ground not centered on the origin, or turned. Holes. A material for each square. A terrain larger than one texture, as tiles.

## Revisit if

A renderer that is not three.js cuts its planes the other way, or a scene needs holes.
