# 178 · Sand on a Knot

*December 18, 2026 · 3 min read*

**In short:** Particles meet a mesh that does not move: 20 000 of them fall on a knot, a ramp, stairs and a rock made with three.js, and stay on them. A shader walks the tree of [the last chapter](./177-a-tree-walked-with-no-memory.md) for each particle. Four scenes give the numbers arithmetic gives, in Chrome and in Safari. Rigid bodies still pass through.

## The story

**The plug that was there.** FORCE, the engine, moves its particles in passes on the GPU, and three of them ask the ground with hills, before anything else, one question: what does a sphere here touch? The answer is at most four ways out, each with how far in the sphere is. A *mesh*, the triangles of a level, can answer the same question. So its code was written with the same names and put in the place of the hills'. The three passes were not touched: the rounds that push particles apart, the pass that says what rests on what, and the last one of a *substep*, one of the small steps a step is cut into ([decision 122](../decisions/122-how-particles-meet-a-mesh.md), proposed). Ropes, cloths and soft bodies are particles, so they came along.

**The walk, in a shader.** For each particle the shader starts at the root of the tree with the box around the particle. A node whose box it misses says where to jump; from any other the walk goes on to the node written after it. In a leaf, four triangles or fewer are read from the texture and tried by their nearest point, as on the hills.

**One side, and a ledge.** A triangle pushes only out of its front, the side three.js draws. A particle a little behind it, by less than its radius, is put back in front. The case that took thought is a particle falling past the edge of a table. For the top of the table it is behind the plane, and close to the edge. Pushed "back to the front", it would be lifted onto the table from the side, out of nowhere. So a sphere that is behind a face and beyond an edge that counts, a ridge or a rim, is not that face's business: the side of the table, which it is in front of, answers.

**A reviewer's corner.** An agent with no context read the shader and found where that rule did not hold: at the two corners of a face where the seam across it ends. There the nearest point is a corner, on one edge that counts and one that does not, and the code asked for both. A particle 2 cm under the top of a cube, beside one of its corners, was lifted 12 cm onto it. Now one edge that counts is enough at a corner, and six particles put there stay at their height and are pushed aside.

**Four scenes, one number each.** The particles have a radius of 10 cm.

| The scene | Should be | Chrome 160 | Safari 26.3.1 |
| --- | --- | --- | --- |
| 400 particles at rest on a flat mesh at 1 m | centers at 1.1 m | 1.1 | 1.1 |
| 100 sliding 2 s at 3 m/s over the seams of 12 800 triangles, no friction | as on a wall: 6 m, speed kept | the same as the wall | the same |
| down a slope of 30° for 1 s, no friction | 4.905 m/s | 4.903 | 4.903 |
| 4000 rained on a cube of 2 m | none inside, the first layer at 2.1 m | 0 inside, 2.1 | 0 inside, 2.1 |

The second is the one that matters most: no seam is felt, with friction or without. With a friction of 0.5 the particles stop at the same place, to a tenth of a millimeter, on the mesh and on the wall.

**What it costs.** A heap of 100 000 particles, the time of a step by the clock of the page, one run in each browser:

| Under the heap | Chrome | Safari |
| --- | --- | --- |
| a wall | 9 to 11 ms | 12 to 13 ms |
| a mesh of 2 triangles | 10 ms | 14 ms |
| of 20 000 | 12 to 15 ms | 17 to 20 ms |
| of 200 000 | 13 to 17 ms | 18 to 21 ms |

A large mesh costs a third to a half more than a wall, and ten times the triangles almost nothing more: that is what a tree buys. The times crept up inside each run, and the wall, timed again at the end in Chrome, gave 8.5 ms: one run is a rough number.

## What we take away

- A question with a fixed shape, "what does a sphere here touch", let a whole new kind of ground come in through three passes that were not opened.
- A mesh needs one rule the hills never did: when a face is not the one to answer.
- Ten times the triangles, almost the same time. The cost of a mesh is in asking, not in how large it is.
- Every particle walks the tree, also those nowhere near the mesh: sparing them is the first saving to look for.

## Open questions

- The last pass of a substep asks the hills two things more, which a mesh does not answer yet: nothing bounces off a mesh, and a particle put back in front of a face keeps the speed of that push, up to the speed limit.
- A particle pushed more than its radius behind a face is lost through it: not seen in these scenes, not looked for under a deep heap.
- The cost by the GPU's own clock, more than one run, a phone.
- Rigid bodies; a ground with hills and a mesh together; several meshes.

## Next step

With the user: balls and capsules on a mesh, the first rigid bodies.
