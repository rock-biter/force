# 122 · How particles meet a mesh

*Accepted · December 18, 2026 · Proposed by Claude and accepted by the user as built, building on [decision 121](./121-how-a-mesh-that-does-not-move-is-kept.md); the user asked for particles on a mesh ([chapter 178](../logbook/178-sand-on-a-knot.md))*

**Decision:** we will let a particle meet a mesh by the same functions as a ground with hills, written a second time for a mesh and put in their place: the tree is walked whenever a particle asks, each triangle found is tried by its nearest point, and a triangle pushes only out of its front.

## Why

The rounds of pushes, the levels and the last pass of a substep already ask one question of the ground: what does a sphere here touch, as at most four ways out with an overlap each ([decision 106](./106-how-things-meet-a-ground-with-hills.md)). A mesh answers the same question, so none of those passes changes, and ropes, cloths and soft bodies, which are particles, meet a mesh with nothing more. The code of the mesh is compiled only in a world that has one.

A triangle answers as on the hills: on its face along its normal; on an edge marked as one, from the nearest point to the sphere; on any other edge along the face again, so that a seam is not felt. Two things are its own. A sphere whose center is behind a face by less than its radius is put back in front: that is the thickness of a mesh, with no number to set. And a sphere behind a face and past an edge that counts is not this triangle's: it is beside the mesh, and the face it is in front of answers. Without that rule a particle falling past a ledge would be lifted onto it. At a corner one edge that counts is enough.

The mesh's texture and a small uniform, the box around it and its friction, are in the second group of those passes, after what the ground with hills has there.

A world can have both, a bridge over a valley ([chapter 179](../logbook/179-a-bridge-over-hills.md)): the user asked for it the same day. The functions of the mesh have names of their own, the passes ask the hills and then the mesh, and the four deepest touches are kept, each with a bit that says which of the two it is with, since they can be of two materials.

## Not chosen

- **A list of triangles kept for each particle from one round to the next:** the walk done once a step. It needs a buffer more in passes that read 7 or 8.
- **Several meshes:** one tree each, walked in turn, or all joined when the world starts. Left too; three.js's `mergeGeometries` does it before.
- **A thickness given as a number:** a radius is enough while the speed limit holds ([chapter 033](../logbook/033-the-speed-limit.md)).

## Consequences

- A heap of 100 000 particles costs about half as much again a step on a mesh as on a wall, on an M1; 20 000 or 200 000 triangles cost nearly the same.
- The walk is done several times a substep by each particle, also by those far above the surface: only the box around the whole mesh spares it.
- A particle pushed deeper than its radius behind a face, by a heap or a hand, is lost through it.
- What a touch is, how touches are kept and the nearest point of a triangle are in one file, read by the hills, the mesh and the bodies.
- Nothing bounces off a mesh, and a particle put back in front of a face keeps the speed of that push: the last pass asks the hills for both, and a mesh does not answer.

## Still open

Rigid bodies. A mark that spares the walk to a particle with nothing near, as the hills have. The grid of the study, against this tree: tried, and the tree stays ([decision 126](./126-the-tree-stays-and-no-grid.md)). Where the limits of a world with a mesh are.

## Revisit if

The walk is the cost of a step with particles, or particles are seen inside a mesh.
