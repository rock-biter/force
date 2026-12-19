# 119 · A body of several parts

*Accepted · December 17, 2026 · The user, on Claude's proposal, after the idea was gone through in chat ([chapter 167](../logbook/167-how-many-neighbours.md)); built in [chapters 168](../logbook/168-a-body-of-several-parts.md) and [169](../logbook/169-parts-that-touch.md). The choices listed under "On the way" were Claude's, made while the user had said to go on until done, and the user confirmed them all on December 19, 2026*

**Decision:** we will make a body of several parts with `new Compound(parts)`, given to a body as `shape: { compound }`: 1 to 16 parts, each a box, a ball, a capsule or a hull with a place, a turn and a density; and keep between two bodies, one of them a compound, up to 4 directions of contact, the parts that push the same way sharing one.

## Why

What has a dent, a table, a cup, a hammer, cannot be one convex shape: a film around a table closes the room under it. Every engine we read makes such a body of convex pieces ([decision 091](./091-the-order-of-new-shapes.md)), and each piece is then a pair we already have.

A compound is to bodies what a `Group` of meshes is in three.js, made once and shared as a hull is ([decision 115](./115-a-hull-from-points.md)): its weight is the sum of its parts', it is at their center of mass, and how hard it is to turn is each part's own and more for a part far from the center.

A set of contacts has one direction. A ball in the corner of a cup has three, the four legs of a table on a floor one. So what counts is directions, not parts: up to 4 a pair of bodies, each in a place of the list of neighbours ([decision 118](./118-how-many-neighbours-a-body-has.md)). three-avbd keeps a set for each pair of parts, 4 at most, and writes that tables and jacks then lose contacts.

## Not chosen

- **Parts as bodies of their own, welded:** nothing welds two bodies yet, and a weld gives a little where a rigid body must not.
- **Boxes only as parts:** no dumbbell, no hammer with a round handle.
- **A set for each pair of parts:** a table on a floor would take four for one direction.

## On the way

- **A part is tried as a body:** written, where it is in the world, in a row after those of the bodies, two rows a thread, so every pair we have serves parts with no change.
- **Of the points a direction gathers, 24 at most, 8 are kept:** the deepest first, then spread, as for a hull. Keeping the first 8 let a table tip over on a table.
- **A contact of a compound keeps its force, not the two points that held,** as a ball's does.
- **A round part keeps a point of its core,** and its radius is counted from there, as for a ball: the key of the contact says which part, and whether it is round. Kept on its surface, the point turned with the body and a compound that rolled sped up ([chapter 171](../logbook/171-a-lever-under-a-ball.md)).
- **A particle meets the part it is deepest in.** Changed by [decision 129](./129-a-compound-met-part-by-part.md): each part it touches.
- **On a ground with hills a compound gives 8 points of its parts,** chosen as for a hull (by how near the ground they are, since [decision 129](./129-a-compound-met-part-by-part.md)), and a compound that rolls is braked about each of its axes as a ball is ([chapter 170](../logbook/170-a-dumbbell-that-stops.md)).

## Still open

The ridges of a ground with hills under a compound (built since: [decision 130](./130-ridges-under-the-box-parts-of-a-compound.md)). Places for a compound neighbour kept only when needed. More than 4 directions. Not run on a phone.
