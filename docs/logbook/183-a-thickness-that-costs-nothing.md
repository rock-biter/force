# 183 · A Thickness That Costs Nothing

*December 18, 2026 · 4 min read*

**In short:** We set out to make the edges of a mesh cheaper under crates, and the edges were not the cost: the thickness was. With 1 m of it, crates took 1.8 times as long a step as on a flat floor, and particles ten times as long as on the same mesh with none. The thickness now lives in the tree of the mesh, and costs nothing we can measure.

## The story

**What we wanted.** A *mesh* is the triangles of a level, which rigid bodies and particles collide with. [Chapter 182](./182-a-crate-on-the-edge-of-a-table.md) ended with a number: 1000 crates heaped on a mesh of 200 000 triangles, each 20 cm wide, took 1.8 times as long a step as on a `Wall`, the flat floor of the engine that costs nearly nothing. We had put it on the edges of the mesh: those that count as edges, its rim and its ridges, are tried against the faces of each crate, and the plan was to try fewer.

**Count first.** The same scene, with one thing changed at a time. The first surprise was in a count: the bumps of that terrain are gentle, and only 1264 of its edges fold enough to count, those of its rim. The edges could not be the cost. The second was the table:

| 1000 crates on | ms a step |
| --- | --- |
| a wall | 17 |
| the fine mesh, no thickness | 19 |
| the fine mesh, 1 m thick | 31 |
| the same mesh with higher bumps, 75 000 edges that count, no thickness | 23 |

A *thickness* is what chapter 182 gave a mesh so that nothing is pushed through a floor: whatever is within it behind a face is put back in front. That scene had 1 m of it. To find the face it is behind, each corner of each crate looked for triangles in a box a meter larger on every side: some 270 triangles, where a dozen are near. Then the particles, which chapter 182 had left untimed: 100 000 of them took 28 ms a step on the mesh and 294 with the thickness.

**Two cures that were not.** First, one wide look for each body, for its center: if the center is behind a face, all its points are put back to that face's plane. The cost vanished, and under a heap 45 layers deep a few crates of 400 stayed half sunk in the floor. A corner pushed deep with the center still above was lost; the crate sank until its center went under, was lifted, and sank again. Second, one wide look for each body that tries all its points: right, and 1.4 times a wall. And neither did anything for a particle, which is alone.

On the way a mistake of mine: I let a point count as behind a face also when it is past an edge of it that does not count, to close a gap at the bottom of a valley. A particle dropped on a cube flew 9 m away. The diagonal across a square face is such an edge, and a particle above the cube is behind the lower half of a side face and past its diagonal. Taken back out, and the gap stays: a point behind the seam at the bottom of a valley is right under neither face.

**The cure.** A thing does not know which way the faces near it look, so it must look all around. The mesh does know: a face reaches behind itself, against its normal, and nowhere else. The triangles near a thing are found in a tree of boxes, built once when the mesh is made (a bounding volume hierarchy, BVH; [chapter 177](./177-a-tree-walked-with-no-memory.md)). So the box of each triangle now holds the triangle and what is behind it within the thickness ([decision 125](../decisions/125-the-thickness-of-a-mesh-is-in-its-tree.md)). A crate's corner a meter under a floor is inside the box of the triangle above it, and finds it with a box of its own size. Twelve lines where the tree is built; in the shader, the box a thing looks in lost the thickness.

| | wall | mesh, no thickness | mesh, 1 m thick, before | after |
| --- | --- | --- | --- | --- |
| 1000 crates, fine mesh, ms a step | 16 | 17 | 31 | 16 |
| 1000 crates, the mesh with higher bumps | 16 | 19 | 37 | 20 |
| 100 000 particles of 5 cm | 10 to 15 | 28 to 36 | 294, one run | 34 |

One Mac M1, Chrome with no window, each number the mean of 240 steps. The two tables are runs apart, and the same scene moves by a fifth from one run to the next: a wall is 17 in one and 16 in the other. The scenes of chapter 182 give the same numbers as before, in Chrome 160 and Safari 26.3.1: crates on tables and rails, a cylinder, a crate under a deck, a ball on a thin plate, particles rained on a cube, and heaps with no crate under a thick floor, of 400 in Chrome and of 200 in Safari.

## What we take away

- Count before curing. The cost we had named was a guess, and a count of edges took a minute.
- A question that must be asked all around by who does not know can often be answered once by who knows. Here the mesh knows where "behind" is.
- Work moved to when a thing is made is paid once; in a shader it is paid by every particle at every pass.
- A cure that makes a number go away is not one until the scenes that asked for the feature are run again.

## Open questions

- What is left: the edges of a rough mesh, a fifth to a quarter over a wall for crates; and particles on a fine mesh, two to three times a wall in this scene. [Chapter 178](./178-sand-on-a-knot.md) had measured half as much again, on another scene.
- A face that leans has a box that grows sideways: not timed on a level of steep faces.

## Next step

With the user: a grid of lists of triangles in the place of the tree, for particles, as the study of meshes first proposed; this scene makes the comparison more worth making.
