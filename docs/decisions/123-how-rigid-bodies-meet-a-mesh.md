# 123 · How rigid bodies meet a mesh

*Accepted · December 18, 2026 · Proposed by Claude and accepted by the user as built, building on decisions [121](./121-how-a-mesh-that-does-not-move-is-kept.md) and [122](./122-how-particles-meet-a-mesh.md); the user asked for balls and capsules on a mesh ([chapter 180](../logbook/180-a-ball-on-a-knot.md))*

**Decision:** we will let a rigid body meet a mesh as it meets a ground with hills: the points it is tried by, each a sphere, are tried against the faces of the mesh too, and what they touch is kept in the four places a body has for the slopes of the ground, shared by the two.

## Why

To a body a ground with hills is a few walls more, one for each slope it touches, with one normal and up to 8 points each ([decision 106](./106-how-things-meet-a-ground-with-hills.md)). A face of a mesh is one more such wall. The points are the same: the center of a ball, 2 to 5 points along the core of a capsule, the 8 corners of a box, 8 vertices of a hull, 8 points of a body of several parts. Each asks the mesh what a particle asks ([decision 122](./122-how-particles-meet-a-mesh.md)), with its radius and how far it goes in a step. So the passes that solve the contacts change in nothing, and a face keeps its place from step to step by its normal, as a slope does.

A place says whether it is of the mesh, and then takes the mesh's material, kept after the ground's among the rows of the walls: a floor of ice under a bridge of rubber. A body at rest keeps the friction and the bounce each place had.

A point is tried as a sphere grown by how near a contact is made, 10 cm and how far it goes in a step. Behind a face it is put back in front only within how far it goes in a step and 2 cm: farther, it is on the other side of the mesh, under a bridge.

A body that has not moved by 2 mm keeps its contacts and does not walk the tree: a heap at rest on a mesh costs what it costs on a wall.

## Not chosen

- **Places of its own for the mesh:** 4 more sets a body, 128 bytes, in every world with a mesh. With 4 for both, a body on a bridge that also touches the hill under it shares them; not seen to matter.
- **A box or a hull against each triangle by separating axes, as three-avbd and PhysX:** exact, and the next step for the edges of a mesh. The corners come first because they are there.
- **A shader of the ground compiled without the hills:** in a world with a mesh and no hills the code of the hills is compiled all the same, and given a ground of four heights a thousand million meters away, which nothing is ever over. A split of that shader would be cleaner, and touches code that works.

## Consequences

- Balls and capsules meet a mesh fully. A box, a hull and a body of several parts meet it by their points only: where the mesh comes up into a face between the corners, the corner of a step under a crate, there is no contact, and the crate sinks onto it until a corner touches.
- 2000 balls in a heap cost about a tenth more a step on a mesh of 200 000 triangles than on a wall, on an M1, one run.
- A kinematic body does not meet a mesh, as it does not meet walls.
- A slope of the ground and a face of the mesh that face the same way, within 5 degrees, are one place to a body: a crate half on a level ground and half on a level deck has one set of contacts, with the material of the one it is deeper in.
- In a world with a mesh, a body at rest does not see a material that changes under it until it moves.
- The shader that finds the contacts reads two textures and a uniform more, and no storage buffer more.

## Still open

The edges of a mesh against the faces of a box and of a hull: built since, with a thickness for a mesh and a rule for the center of a body ([decision 124](./124-the-edges-of-a-mesh-under-a-box-and-a-hull.md)). A fast body: it is found within a margin that grows with its speed, not tried at high speeds. A mesh on a phone.

## Revisit if

Bodies on a bridge over hills are seen to lose contacts, or a crate hangs on the edges of a mesh too often to wait for the next step.
