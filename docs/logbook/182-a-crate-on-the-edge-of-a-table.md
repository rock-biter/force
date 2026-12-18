# 182 · A Crate on the Edge of a Table

*December 18, 2026 · 4 min read*

**In short:** A crate and a convex hull now feel the edges of a mesh under their faces: one rests with a third of it over the edge of a table, or laid across a rail, where before it fell. Three faults came out of the scenes on the way: a face chosen wrong, an edge that stopped a sliding crate, crates lost under a deep heap. The last gave a mesh a thickness.

## The story

**What was missing.** FORCE's rigid bodies meet a *mesh*, the triangles of a level, since [chapter 180](./180-a-ball-on-a-knot.md). A crate met it with its 8 corners only. That is enough on a floor. But lay a crate with a third of it over the edge of a table: the corners on the table hold, the others are over nothing, and the table's edge runs under the crate's bottom where no corner is. The crate should rest, since its middle is over the table. It tipped off.

**The cure was on the hills.** A ground with hills had the same hole and a cure, for boxes: each ridge is cut to the part of it inside the box, and the two ends of that part push the face of the box they are under. That code became a function, and the edges of a mesh are given to it too ([decision 124](../decisions/124-the-edges-of-a-mesh-under-a-box-and-a-hull.md), proposed). Which edges of a mesh count, its borders and its ridges, was marked when the mesh was made. One bit more now says which of the two triangles that share an edge speaks for it, or every edge would push twice. To know the hills still did what they did, a demo of bodies on hills that gives the same numbers at every run was run before and after: the same, to the millimeter, for each of its 24 bodies.

**A hull, and the wrong face.** A convex hull has the planes of its faces where a box has six. The first version cut the edge by them and let each end push "the face it is nearest". A hull across a rail fell through. The ends of the part of an edge inside a body are, by how they are found, where the edge goes out through a side: nearest a side face. The box's code knew better, and the hull's now does the same: the face is chosen at the middle of the part, and the edge is cut again to what is right under that face.

**An edge that stopped a crate.** A crate thrown at 2 m/s along a table with no friction should fly off the end. It stopped with its front face at the end of the table, and crept. The table's edge was ahead of the crate's front face and level with its bottom: nearer the front face than any other, so the code made a contact that held the front face back. It is the ghost of [chapter 176](./176-a-surface-with-no-inside.md) in another place, a thing about to pass under a body taken for a thing in its way. Now an edge still outside a face must be well within it, 2 cm from its rim. The crate is at −1, 0, 1.01 and 2.03 m at each half second, as 2 m/s says, and falls. For the hills nothing was changed: a box sliding off a plateau may still be stopped so.

**Crates lost under a heap.** 400 crates and hulls in a pen 4 m wide, 45 layers deep, on a floor: on a wall none goes under it, on a mesh 7 did. A wall is solid all the way down. A mesh is a sheet, and a body is put back in front of a face only while its center is still in front of it: that rule is what lets a crate stand under a bridge without being pulled up through it. Both cannot hold with one number. So a mesh can be given a `thickness`, 0 unless said. With 1 m, none of the 400 is lost, and the lowest rests where it rests on a wall, 1.4 cm into the floor.

**The scenes**, in Chrome 160, with a table whose top is at 1 m:

| The scene | With the edges | Without them |
| --- | --- | --- |
| a crate 1 m wide, 30 cm of it over the edge | rests, at 1.25 m | tips off, to the ground |
| the same, its middle 20 cm past the edge | tips off, as it should | |
| a crate across a rail 20 cm wide | rests, at 1.25 m | falls through |
| a hull of the same size, the three scenes | the same | the same |
| 40 crates and hulls rained on the table | none inside it | |

"Without them" is the same mesh made with a fold of 180 degrees, so that no ridge counts.

**What it costs.** 1000 crates in a heap on a ground of 200 000 small triangles took about 1.8 times as long a step as on a wall, one run: a crate 1 m wide has a hundred triangles under it there, and every edge that folds is tried.

**What a reviewer found.** An agent with no context read the code, and three things were wrong. A thickness put a point back through every face it was behind, not the nearest: a corner of a crate a hair into the top of a step, half a meter from the step's side, was pushed out sideways through the side. Now, of the faces a point is behind, only the nearest puts it back; a crate rests on a table 1 m thick as on one with none. The 2 cm from the rim were measured across the next face, not along the face itself, and ate the narrow faces of a cylinder of 16 sides whole; measured along the face, such a cylinder rests across a rail at 1.245 m, on one of its flat sides. And "however deep" was not true of a corner with no thickness: within 10 cm.

## What we take away

- The corners of a body touch faces; the faces of a body touch edges. A level has both.
- Where to push from is decided at the middle of what touches, not at its ends: the ends are where it leaves.
- A thing about to pass under a body and a thing in its way look the same from the nearest face. What tells them apart is how far from the rim of that face it is.
- A sheet cannot be both safe to stand under and impossible to fall through. Who makes the level knows which it is.

## Open questions

- Edges against edges, two rails crossed. Bodies of several parts on edges.
- The ridges of the hills may stop a box sliding off a plateau as the table stopped the crate: not tried.
- The cost on a fine mesh: fewer edges to try, or none while a body rests on a face.

## Next step

With the user: what to take up of the list above, or the grid against the tree for particles.
