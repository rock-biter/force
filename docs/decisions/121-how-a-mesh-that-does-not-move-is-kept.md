# 121 · How a mesh that does not move is kept

*Accepted · December 18, 2026 · Proposed by Claude and accepted by the user as built, after the study of meshes ([chapter 176](../logbook/176-a-surface-with-no-inside.md), [theory](../topics/static-mesh.md)); the user chose the tree and asked to build*

**Decision:** we will prepare a mesh once on the CPU, as a class `Mesh`: its corners joined and written where they are in the world, its triangles of one side with a bit for each edge that folds by more than 5 degrees or ends, and a tree of boxes over them walked with no memory; and keep all of it on the GPU in one texture.

## Why

A mesh has no inside, and a thing touches a few of its triangles at a time. Three things make those triangles act as one surface, and every engine we read works them out when the mesh is made, not at each step: which triangles are neighbours, which edges are real, and a way to find the triangles near a thing.

The user chose a tree of boxes, as Jolt, PhysX, Bullet, Parry and three-avbd have, over the grid of the hypothesis: the known road first, the grid to compare later. Ours has two children a node and four triangles a leaf at most. Its nodes are written in the order of a walk from the root, each with the node to go to when its box is missed, as Bullet 3 does for the GPU: a shader then walks it with one number, no list of nodes to come back to. That list is 32 numbers in three-avbd and 60 in three-mesh-bvh, and a tree deeper than the list cannot be walked; Safari also counts the bytes a function holds.

The edges follow Jolt, with its 5 degrees, which are also those of our hills ([decision 106](./106-how-things-meet-a-ground-with-hills.md)): a border, an edge where more than two triangles meet off one plane or two turn opposite ways, or a ridge. A valley is not one. One side by default, as Jolt, PhysX and three-avbd: a thing a little behind a triangle is pushed back to the front.

A texture, as for hulls ([decision 114](./114-how-a-hull-is-kept.md)): the passes that will read a mesh read 7 or 8 storage buffers already. The mesh is written where it is in the world: it never moves, so no shader turns a point into its frame.

## Not chosen

- **A grid of lists of triangles:** the hypothesis of the study, for particles that ask many times a step. Put off by the user, to compare with the tree once the tree works: compared since, and not built ([decision 126](./126-the-tree-stays-and-no-grid.md)).
- **A list of nodes to come back to (a stack):** it lets the nearer child be tried first, which a walk for the nearest point wants. A thing asks for the triangles in its box, in any order.
- **Faces first, as Terdiman:** no bits to keep, but contacts sorted and compared in the shader.
- **A distance field:** a wall thinner than a cell vanishes, and a room is not a closed solid.
- **Corners and indices apart on the GPU:** 40 bytes a triangle, not 48, for one more read a corner.

## Consequences

- 100 000 triangles take 0.6 s to prepare on an M1 and 6.9 MB on the GPU; a tree 15 levels deep.
- The triangles are kept in the order of the tree, not as given: `mesh.indices` says which.
- A mesh cannot move, turn or change, and two meshes do not meet.
- The tree is cut at the middle triangle, the simplest way: a walk may open more boxes than with a tree made by weighing each cut.

## Still open

How particles and bodies touch it, and in which passes; whether its 4 places a body are those of the ground; the edges of a mesh against the faces of a box; several meshes in a world; a thickness; corners nearly at one place that a rounding keeps apart. Whether the walk with no memory costs more than one with a list, on a phone.

## Revisit if

The walk is the cost of a step, or a mesh must move.
