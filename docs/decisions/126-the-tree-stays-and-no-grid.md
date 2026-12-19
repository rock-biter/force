# 126 · The tree stays, and a mesh gets no grid

*Accepted · December 19, 2026 · Proposed by Claude and accepted by the user, after timing a grid against the tree ([chapter 184](../logbook/184-the-grid-against-the-tree.md)); settles what [decision 121](./121-how-a-mesh-that-does-not-move-is-kept.md) had put off*

**Decision:** we will keep the tree of boxes as the one way the triangles of a mesh are found, and build no grid of lists of triangles.

## Why

The study of meshes proposed a grid for particles, which ask several times a substep: space cut in cells, each with the list of the triangles a particle in it can touch ([theory](../topics/static-mesh.md)). The user chose the tree first and the comparison later ([decision 121](./121-how-a-mesh-that-does-not-move-is-kept.md)). The grid was built as a trial beside the tree, in the same texture, and timed with 100 000 particles of 5 cm, in Chrome 160 and Safari 26.3.1 on an M1.

- On a terrain of 200 000 triangles 19 cm wide, the grid's best case, it took from 7 to 27 hundredths less than the tree, and the order of two sizes of cell turned over from one run to the next.
- On a terrain of triangles 60 cm wide the two took the same.
- On a knot of 96 000 small triangles over a floor of two huge ones the tree won, by a fifth against cells of 20 cm and by half or more against 40: the longest list had 294 triangles, or 648 with larger cells.
- A mesh with a grid took 1.3 to 7 times the memory of one with its tree alone: 18 MB against 14 at the least, 10 against 1.5 at the most. Cells of 10 cm, 87 MB, were slower than the tree.
- A ground with hills of the same shape, which finds its triangles with no search at all, took an eighth to a sixth less than the tree: the search is at most a quarter to a third of what that mesh costs a particle over a wall.

So the grid's gain is small, where it has one, and it asks for a size of cell that no one value fits, more memory, and a second structure to keep right.

## Not chosen

- **A grid for particles and the tree for bodies:** the hypothesis of the study; bodies were not timed on a grid, since they ask once a step. For a gain we could not tell from the noise on two levels of three.
- **A grid of two sizes, or lists cut where they are long:** more to build for the same doubt.

## Consequences

- One structure, made once, with no number for the user to choose.
- Particles on a fine mesh still cost about twice a wall, as on the hills: what would lower it is not known. Throwing out a triangle by its box before the test of its nearest point gave nothing.

## Revisit if

Particles on meshes are the cost of a real level and a profile says the walk is, or the comparison is run again on a phone and differs.
