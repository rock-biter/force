# 180 · A Ball on a Knot

*December 18, 2026 · 3 min read*

**In short:** Rigid bodies meet a mesh. A ball and a capsule fully; a crate, a hull and a body of several parts by their corners, which is enough to stand on it and not yet to hang on its edges. They took the places a body already had for the slopes of a ground with hills. Checked against arithmetic in Chrome and in Safari.

## The story

**What a body already knew.** FORCE's rigid bodies meet a ground with hills as a few walls more: for each slope a body touches, one normal and up to 8 points, kept in 4 places beside those of the walls. To find them a body is tried by points, each as a sphere: the center of a ball, a few points along the *core* of a capsule, the segment its radius is around, the 8 corners of a box. A *mesh*, the triangles of a level, is met by particles since [chapter 178](./178-sand-on-a-knot.md), with a function that says what a sphere touches. So each point of a body asks the mesh too, and a face of the mesh is one more slope ([decision 123](../decisions/123-how-rigid-bodies-meet-a-mesh.md), proposed). The passes that solve the contacts were not opened.

**Two lines, then the rest.** In the shader that is two lines, one where a round body asks and one where a box does. The rest was around them. Each slope now says whether it is of the mesh, to take the mesh's material and not the ground's. And a world with a mesh and no hills had no shader of the ground at all: it is compiled all the same and given a ground of four heights a thousand million meters away. A shortcut, written down as one.

**Checked**, with a mesh at 1 m, in Chrome 160 and Safari 26.3.1:

| The scene | Should be | Both browsers |
| --- | --- | --- |
| a ball of radius 0.3, a capsule of 0.2 lying, a box 0.5 high, at rest | 1.3, 1.2 and 1.25 m | 1.2999, 1.2, 1.25, asleep |
| a ball rolling and a box sliding with no friction, 2 s over the seams of 12 800 triangles | where they end on a wall | the same, to a tenth of a millimeter |
| a cube as a hull of side 1, a dumbbell of two balls of 0.3 | 1.5 and 1.3 m | 1.5, 1.3 |
| a ground with hills and a mesh 1 m over half of it, a ball on each | 1.3 and 0.3 m | 1.2999, 0.2999 |
| 60 balls and capsules rained on a cube of 2 m | none inside | none |

The second row again is the one that matters: a ball rolls over 12 800 triangles and ends where it ends on one plane.

**What it costs.** 2000 balls in a heap, the time of a step by the clock of the page, one run: 7.4 to 8 ms on a wall, 8.3 to 8.8 on a mesh of 200 000 triangles in Chrome; 8.4 to 9.5 and 9.8 to 10.8 in Safari. About a tenth more. A body walks the tree once a step, and not at all while it rests.

**What is missing.** Sixty bodies now fall with the sand on the knot, in the demo. By how it is built, not by a scene we measured: a crate that lands astride the edge of a stair touches nothing there, since no corner of it is on the stair and the stair's edge is under its face. It should tip until a corner finds something. On the hills a box has a second way to touch, the ridges of the ground against its faces, and a mesh, whose edges are its nature, has it not yet.

**Three faults a reviewer found, and a zero with a sign.** An agent with no context read the code and found what the scenes above could not show, since they measure heights.

- A body that rests keeps its contacts as they were, and the code that copies them read the material again: the ground's. So a crate at rest on a mesh of rubber had the friction of the ground. To mark a set as the mesh's, a sign was put on the 0 of a number the set already had: a 0 that is less than nothing, which a float can say. On a slope of 20° the crate then crept 9 cm a second. The fast arithmetic of a GPU does not promise to keep the sign of a zero, and did not. Now a body at rest keeps the friction it had. The crate moves 1.65 cm and sleeps, on the mesh, on a wall and on the hills alike.
- A point of a body is tried as a sphere grown by 10 cm, the distance at which contacts are made before touching. Behind a face, that made a face catch a point 10 cm under it: a crate standing under a bridge would have been pulled up through it. Now a point behind a face is put back only if it is no farther than it can have gone in a step, and 2 cm. A box 5 cm under a deck stays on the ground; a ball rests on a plate 4 cm thick.
- A texture was never given back.

## What we take away

- "A point as a sphere against what is near" carried particles, balls, capsules and the corners of crates onto a mesh with one function.
- A body asks once a step, a particle several times a substep: 2000 bodies cost a tenth more on a mesh, 100 000 particles a third to a half.
- The corners of a box are what it stands on, on a floor. On an edge it stands on its faces.
- A number cannot carry a mark in the sign of its zero through a GPU.
- Scenes that measure heights say nothing of friction: a fault in whose material a contact is of needs a slope.

## Open questions

- The edges of a mesh against the faces of a box and a hull: the next piece.
- A world with a mesh and no hills compiles the hills' code for its bodies, with a ground far away.
- Under a heap of 2000 the lowest balls sink some centimeters into a mesh, as into a wall: not compared closely.

## Next step

With the user: the edges of a mesh against the faces of boxes and hulls.
