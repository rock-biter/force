# 124 · The edges of a mesh under a box and a hull

*Accepted · December 18, 2026 · Proposed by Claude and accepted by the user as built, building on [decision 123](./123-how-rigid-bodies-meet-a-mesh.md); the user asked for the edges of a mesh ([chapter 182](../logbook/182-a-crate-on-the-edge-of-a-table.md))*

**Decision:** we will try the edges of a mesh that count against the faces of a box and of a convex hull, each edge once: the part of an edge inside the body pushes, with its two ends, the face it is under; and we will give a mesh a thickness, 0 unless said, behind which things are still put back in front.

## Why

A box and a hull met a mesh with 8 of their points ([decision 123](./123-how-rigid-bodies-meet-a-mesh.md)). That holds them on a face. But a level is made of edges, the rim of a table, a step, a rail, and where an edge comes up into a face of a body between its corners no corner touches anything: a crate with 30 cm over the edge of a table tipped off it, and one laid across a rail fell through.

A ground with hills already had the cure for boxes: every ridge is cut to the part of it inside the box, and its two ends push the face they are under ([decision 107](./107-the-slopes-of-the-ground-are-walls-to-a-body.md)). That code is now one function, called for the ridges of the hills and for the edges of a mesh. Which edges of a mesh count was marked when the mesh was made ([decision 121](./121-how-a-mesh-that-does-not-move-is-kept.md)); one more bit says which of the triangles that share an edge speaks for it, or each edge would push twice. A hull has the planes of its faces where a box has six: the edge is cut by them, the face its middle is nearest is chosen, and the edge is cut again to what is right under that face.

An edge still outside a face must be well within it, 2 cm from its rim measured along the face: a crate that slides on a table toward the table's edge has that edge ahead of its front face and level with its bottom, and was stopped by it.

A point behind a face is put back in front while it is within its reach of the face, 10 cm and how far it goes in a step, and the center of its body is in front of that face: a corner that sank, under a heap. With the center behind too, the body is on the far side, under a bridge, and is left alone. That loses a body pushed whole through a floor: of 400 crates heaped 45 layers deep, 7. A floor has nothing under it, so a mesh can say how thick it is, and within that everything is put back, as from a wall: by the nearest face it is behind and no other, or a corner a hair into the top of a step would be pushed out through the step's side.

## Not chosen

- **Separating axes between a body and each triangle, as PhysX and three-avbd:** exact for every case, edges against edges of the body too. More code, and a loop of its own for each triangle; the ridges of the hills were there.
- **A thickness by default:** 10 cm, as three-avbd has. A wall 5 cm thick with things on both sides would pull them through.
- **Bodies of several parts:** their parts are boxes and hulls, each with faces of its own; left for after.

## Consequences

- A crate rests on the edge of a table, across a rail, on a step, and slides off a table with nothing in its way.
- Costly: 1000 crates in a heap on a ground of 200 000 small triangles, each with many edges under it, took about 1.8 times as long a step as on a wall, one run.
- An edge of a body against an edge of the mesh, two rails crossed, is still not met.
- A mesh given no thickness can lose bodies under a very deep heap; one given a thickness pulls up through it whatever stands under it within that thickness: under a table, a bridge, the roof of a cave. A mesh is one for the whole world, so a thickness is for a level that is a floor and what stands on it.
- A thickness does nothing on a mesh met from both sides.
- With a thickness every particle and every point of a body looked for triangles that much farther: timed since, it was most of the cost above, and ten times a step for particles; cured by [decision 125](./125-the-thickness-of-a-mesh-is-in-its-tree.md).

## Still open

Bodies of several parts on the edges of a mesh, and edges against edges: done since for boxes ([decision 127](./127-an-edge-of-a-box-against-an-edge-of-a-mesh.md)). Fewer edges tried for a body on a fine mesh. The same rim rule for the ridges of the hills, where a box sliding off a plateau may be stopped as the crate was.

## Revisit if

Crates are seen to hang or jitter on the edges of a mesh, or the edges are the cost of a step.
