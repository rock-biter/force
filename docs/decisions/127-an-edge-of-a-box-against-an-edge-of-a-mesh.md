# 127 · An edge of a box against an edge of a mesh, and the parts of a compound

*Accepted · December 19, 2026 · Proposed by Claude and accepted by the user as built, after a crate dropped on its edge went through the ridge of a roof ([chapter 186](../logbook/186-a-crate-on-its-edge.md)); settles two points [decision 124](./124-the-edges-of-a-mesh-under-a-box-and-a-hull.md) left open*

**Decision:** we will try each edge of a mesh that counts against the edges of a box too, by the directions the two can be parted along, and give one contact where they cross; and we will try the edges of a mesh against each part of a compound that is a box or a hull, as against a body of that shape.

## Why

An edge of a mesh pushed the face of a box it was under ([decision 124](./124-the-edges-of-a-mesh-under-a-box-and-a-hull.md)). A crate that lands on one of its own edges across a rail has no face over the rail: the rail's edge goes in under one face and out under the next. The code chose one of the two and pushed along it, at 45 degrees. Measured, as how far under its height when flat the crate's middle got: 6 cm when let go from 5 cm, righting itself after; 17 cm when dropped from 1 m; half a meter from 3 m onto the ridge of a roof, where it stayed.

The cure is the test every engine has for two boxes, and FORCE too ([decision 053](./053-rigid-bodies-as-blocks-after-the-particles.md)): the directions two convex things can be parted along are those out of the faces of one and those across an edge of each. For an edge of a mesh and a box that is three faces and three crossings. Along each, how far they are in each other; the least is where they touch. A face is asked only if the edge runs along it, rising less than 2 cm over the length of the box, and then wins unless a crossing is better by 2 cm: a crate flat on a table is held by its face as before. An edge that leans is measured as a line, so that a level cut in short edges gives what one cut in long ones does; a piece the crossing is not on pushes nothing.

A compound met a mesh by 8 of its points ([decision 123](./123-how-rigid-bodies-meet-a-mesh.md)). Its parts are boxes and hulls with faces of their own: each is now given to the same code as a body of that shape, where the part is, and what it finds is written as a point of the compound.

A set of contacts holds 8, and a box on a rail cut in short edges has more ends of edges under it: with the first 8 found it tipped off. In a set that is full, of the two points nearest each other one is now left out.

## Not chosen

- **Hulls on their edges:** a hull keeps its edges, and the same test would do with them. Left: more directions to try, and a hull of many faces is nearly round.
- **The same for the ridges of the hills:** nothing is changed for a ground with hills.
- **A face measured over the whole edge of the mesh, or over the part of it under the face:** the first changed with how the mesh was cut, the second let a face win where the edges cross.
- **The normal checked against the faces beside the mesh's edge:** the push goes from the mesh's edge toward the middle of the box. A triangle does not know its neighbour's normal.

## Consequences

- A crate let go on its edge at 45 degrees across a rail, or the ridge of a roof, stays on it at 1.353 m, where 1 m and half its diagonal are 1.354; at 30 degrees it falls flat, at 1.25 m. From 5 cm, 1 m and 3 m alike, on a rail of one edge or of 40.
- A plank of two boxes rests with 30 cm over the edge of a table and across a rail, as a crate does.
- No cost we could measure in the one scene timed: 1000 crates on a rough mesh took 1.4 times a wall before and after.
- An edge of a mesh right under the seam between two parts of a compound is felt by neither part.
- A line that goes deep through a box, more than a quarter of its least size, is left to the face code: the end of an edge inside a face.
- A hull on one of its edges across an edge of a mesh still sinks and rights itself.
- A part that is a ball or a capsule meets edges by the compound's 8 points only.

## Revisit if

Hulls are seen to go through rails, or a crate at rest on an edge of a mesh is seen to creep.
