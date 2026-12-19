# 192 · Legs on a Mesh

*December 19, 2026 · 3 min read*

**In short:** On a mesh, a body of several parts chose the 8 points it stands on by their height, and a beam with 15 legs sank 105 mm into bumps. Now it chooses them by how near the mesh they are, as it does on hills since chapter 189. The beam rests with no corner under the surface; of 200 of them the deepest corner is 4 mm in Chrome and 46 in Safari where it was 137 and 144, and they take no more time than before.

## The story

**Where we were.** A *compound* is one rigid body made of several parts. A *mesh* is a surface of triangles that does not move, a terrain or a room. The pass that finds what a body touches under it has room for 8 points a body, as a box has 8 corners: whatever its parts, a compound must choose 8 of all its corners. On a ground with hills it chooses by how near the ground each is ([chapter 189](./189-two-cures-built.md)); on a mesh it still chose by height, and the same beam that rests on hills sank 105 mm on the same bumps given as a mesh.

**Asking the mesh.** On hills, what is under a point is a read of a texture. On a mesh it is a walk of the tree of boxes that finds the triangles near a place, the same walk a particle does. So each point of each part now asks as a small sphere, once, and is ranked by how far the nearest face is; a point with no face near is ranked by its height, after the others ([decision 131](../decisions/131-the-points-of-a-compound-on-a-mesh.md), proposed).

**How far to ask.** The first try asked within 10 cm, as far as a body looks for contacts. It worked and it was costly: the beam, a bar and 15 legs, 16 boxes, has 128 corners, and a body is one thread of the GPU, which asks for them one after the other ([chapter 190](./190-what-a-ridge-costs-a-compound.md)). Asked nearer, fewer triangles answer:

| one beam of 16 parts on a mesh of 820 000 triangles | ms a step |
| --- | --- |
| points by height, as it was | 4.7 |
| by the mesh, asked within 10 cm (the beam rests, 0 mm) | 8.4 |
| within 5 cm | 5.6 |
| within 3 cm (the same) | 4.7 |

**The scenes**, with 3 cm. "At rest" is with a speed of 0; a body at rest goes to sleep, and is not tried again until something moves it:

| what is measured | before | now |
| --- | --- | --- |
| a beam with 15 legs on bumps as a mesh: how far a corner is under the surface | 105 mm | 0 mm, at rest after 20 s |
| the same with 7 legs | not measured | 0 mm, at rest |
| the same dropped from 2 m and from 5 m | not measured | 0 and 0.1 mm |
| 200 beams, the deepest corner after 10 s, Chrome / Safari | 137 mm (at 5 s) / 144 mm | 4 / 46 mm |
| 200 beams asleep after 10 s, Chrome / Safari | 35 (at 5 s) / 36 | 105 / 118 |
| 200 beams, ms a step while they land, Chrome | 44 | 39 |
| 200 beams, ms a step after 10 s, Safari | 96 | 44 |
| a table over a ridge 0.70 m high, as a mesh: the underside of its top, which should be at 0.70 m | 0.70 m | 0.70 m |
| 50 tables on a mesh, ms a step | 0.65 | 0.66 |

The times are one or two runs each, in Chrome 160 and Safari 26.3.1 on an M1, from sending the steps to the GPU's saying they are done. Two rows compare 5 s before with 10 s now in Chrome: the run before was not repeated at 10 s. The step got no dearer; in Safari, where both were timed at 10 s, it halved, with three times the beams asleep. On hills nothing changed, and the tests pass.

**What stands out.** One beam on this mesh costs 4.7 ms a step with or without the new choice, where 50 tables on a mesh of triangles of 20 cm cost 0.7 together: on a mesh of triangles of 6 cm most of a compound's step is the edges of the mesh tried against each part ([chapter 186](./186-a-crate-on-its-edge.md)), as the ridges are on hills. And in Safari one beam of the 200 has a corner 46 mm under the surface after 10 s, where Chrome has 4: not looked into. The beam alone also slides 38 cm into a hollow before it rests, on the mesh and not on the hills.

## What we take away

- How far a question reaches is a cost: from 10 cm to 3, the beam rests the same and its step goes from 8.4 ms back to 4.7.
- A cure can pay for itself: bodies that stand right go to sleep, 118 of 200 in Safari where 36 did.

## Open questions

- The 46 mm of one beam of 200 in Safari.
- Why the beam slides on the mesh and stays on the hills.
- What a compound of many parts costs on a fine mesh, 4.7 ms a step for one.
- Not run on a phone.

## Next step

With the user, from the [list of what is open](../open-points.md).
