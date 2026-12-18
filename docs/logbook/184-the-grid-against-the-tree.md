# 184 · The Grid Against the Tree

*December 18, 2026 · 3 min read*

**In short:** The study of meshes had bet on a grid of lists of triangles for particles; the user chose the tree first, and the comparison later. Here it is: the grid wins a little on one level, ties on another and loses on the third, for up to seven times the memory. The tree stays. And the search may not be where most of the cost is.

## The story

**The bet.** A *mesh* is the triangles of a level. To collide with it a particle must first find the few triangles near it. FORCE finds them in a tree of boxes (a bounding volume hierarchy, BVH; [chapter 177](./177-a-tree-walked-with-no-memory.md)): a box around everything, cut in two, and so on down to four triangles; a particle goes down the boxes it is in. The [study](./176-a-surface-with-no-inside.md) had proposed a grid instead: space cut in cells, each with a list, made once, of the triangles a particle there can touch. A particle reads one cell, with no walk. No engine we read does this for a mesh, and the reason they give is a level with triangles of very different sizes.

**The trial.** The grid was built beside the tree, in the same texture, as an option nobody outside sees, and the shader took one or the other. Three levels, 100 000 particles of 5 cm dropped between four walls, the mean of 240 steps, two runs each. "Wall" is the same heap on a `Wall`, the engine's flat floor, with no mesh; the knot is a three.js torus knot standing on a floor of two triangles.

| ms a step, Chrome 160 | wall | hills | tree | grid 20 cm | grid 40 cm |
| --- | --- | --- | --- | --- | --- |
| terrain, 200 000 triangles of 19 cm | 15 · 11 | 26 · 18 | 30 · 22 | 28 · 19 | 22 · 20 |
| terrain, 20 000 triangles of 60 cm | | | 17 · 29 | 18 · 28 | 19 · 29 |
| a knot of 96 000 small triangles on two huge ones | 11 · 11 | | 44 · 74 | 52 · 88 | 81 · 111 |

In every run the particles ended at the same heights, to a few millimeters: the grid finds what the tree finds. Safari 26.3.1 gave the same picture: 38 and 34 for the tree on the fine terrain, 28 and 33 for the grid of 20 cm; 62 and 65 against 63 and 80 on the knot.

**What it says.** The fine terrain is made for a grid: triangles all of one size, about that of a cell. There the grid took from 7 to 27 hundredths less than the tree, and which size of cell is better changed from one run to the next. On the knot it lost, as the engines said it would, by a fifth with cells of 20 cm, which is at the edge of what these numbers can tell, and by half or more with 40: where the knot's tiny triangles crowd, one list had 294 of them, and 648 with the larger cells. And memory: the mesh with its tree is 14 MB for the fine terrain, and 28 with the grid of 20 cm added, 18 with that of 40; 7 against 40 on the knot, 1.5 against 10 on the coarser terrain. Cells of 10 cm, tried once on the fine terrain, took 87 MB and 43 ms a step where the tree took 34.

**The column that matters.** "Hills" is the same terrain as a ground with hills, FORCE's grid of heights, where the triangles under a particle are known with no search at all. It took an eighth to a sixth less than the tree, and the tree itself 11 to 15 ms more than a wall. So the search is at most a quarter to a third of what this mesh costs a particle, and the rest is paid by the hills too: trying the triangles, and the passes that do it. That is one level, and the hills run code of their own, so it is a bound and not a measure. One cheap test was tried on the way, throwing out a triangle by the box around it before looking for its point nearest the particle, and it changed nothing we could see: which says the arithmetic of a triangle is not the cost either, and leaves reading them from memory.

The numbers move a lot: a wall is 11 in one run and 15 in another. Differences under a fifth say little here.

**The choice.** The tree stays, alone ([decision 126](../decisions/126-the-tree-stays-and-no-grid.md), proposed). The trial code is gone from the repo.

## What we take away

- A comparison of two ways to search needs a column with no search. The hills gave it, and put a ceiling on what any search can save.
- A grid wants things of one size. Everyone says so; the knot on a floor shows it in one number, a list of 648.
- When two ways tie, the one that asks nothing wins: a grid needs a size of cell, and none fits every level.

## Open questions

- Where the time of a particle on triangles goes: each of the passes a step is made of, timed by itself, would say.
- The same comparison on a phone was not run.

## Next step

With the user: time the passes of particles on a mesh, or go back to bodies: several parts on edges, edges against edges.
