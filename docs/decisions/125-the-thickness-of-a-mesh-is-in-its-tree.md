# 125 · The thickness of a mesh is in the boxes of its tree

*Accepted · December 18, 2026 · Proposed by Claude and accepted by the user, after timing what a thickness cost ([chapter 183](../logbook/183-a-thickness-that-costs-nothing.md)); settles a consequence of [decision 124](./124-the-edges-of-a-mesh-under-a-box-and-a-hull.md)*

**Decision:** we will write the thickness of a mesh into its tree when the mesh is made: the box of each triangle holds the triangle and what is behind it within the thickness, and nothing looks for triangles farther than it reaches.

## Why

A mesh with a thickness puts back whatever is within it behind a face ([decision 124](./124-the-edges-of-a-mesh-under-a-box-and-a-hull.md)). To find that face, every particle and every point of a body walked the tree with a box grown by the thickness on all sides: a meter each way, on triangles 20 cm wide, is some 270 triangles where there were a dozen. Timed, that was the cost we had put on the edges: 1000 crates on a mesh 1 m thick took 1.8 times as long a step as on a wall, and on a mesh with no thickness nearly as long as on a wall; 100 000 particles took 294 ms a step, against 28.

Who asks does not know which way the faces look, so it must look all around. The mesh knows: a face reaches behind itself, against its normal, and nowhere else. So the box of a triangle is grown that way when the tree is made ([decision 121](./121-how-a-mesh-that-does-not-move-is-kept.md)), and a thing deep under a floor finds the floor with the box it looks in anyway, its radius and how near a contact is made. Over a level floor the boxes grow downward only, and a thing above them opens no more of them than before.

## Not chosen

- **One wide look for the center of a body:** all its points put back to the plane of the face its center is behind. Nearly free, but a corner deep in a floor with the center above it was lost again, and 2 to 5 crates of 400 stayed half sunk under a deep heap.
- **One wide look a body, trying all its points:** right, and 1.4 times a wall where there had been 1.8; nothing for particles, each alone.
- **A thickness only for rigid bodies:** particles are lost through a floor too.

## Consequences

- A thickness costs nothing we can measure: crates and particles take as long a step with 1 m as with none.
- The triangles are cut in halves by where they are, as before: the same tree for any thickness, with deeper boxes.
- A face that leans has a box that grows sideways too, and things beside it open it for nothing: not timed on a level of steep faces.
- `mesh.bounds` holds what is behind the faces; the box of a triangle in the tree is no longer the tightest around it.
- A mesh of both sides has nothing behind it, as before: its `thickness` is kept and does nothing.
- A point behind the seam at the bottom of a valley is right under neither face, and is not put back: as before.

## Revisit if

A level of steep faces with a large thickness is seen to cost, or the thickness is to change after the mesh is made.
