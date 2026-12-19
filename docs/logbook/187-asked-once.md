# 187 · Asked Once

*December 19, 2026 · 4 min read*

**In short:** A particle on a mesh now asks what it touches once a substep, and keeps the answer as planes that the rest of the substep reads. 100 000 particles on a fine mesh take from a quarter to a half less a step in Chrome, less of a gain in Safari. Two faults came out of the first version, and a ground with hills gained nothing: it still asks each time.

## The story

**Where we were.** A *mesh* is the triangles of a level. Those near a particle are found in a tree of boxes: a box around all of them, cut in two smaller ones, and so on down to a few triangles. A step of the engine is cut in two *substeps*, each a whole small step. [Chapter 185](./185-five-questions-a-substep.md) timed a step of particles shader by shader, a *pass* each: a particle asks "what does a sphere here touch" five times a substep, in the *levels* (how deep in the heap it is), in each of the three *rounds* of pushes, and in *finish*, which sets its speed, and each time it walks the tree again. The cure proposed was to ask once and keep the answer. The user said to build it.

**What is kept.** A touch is a way out, the normal, and how deep the sphere is along it. That is a plane: a floor would say the same. So one pass more, before the levels, asks for every particle, as if its radius were 10 hundredths longer, so that what it comes to touch a moment later is there too, and writes up to four planes for it in a texture, 64 bytes a particle. The levels, the rounds and finish read the planes and work out how deep the particle is in each from where it is by then, as they do with a wall.

**First fault: inside a ridge.** Ten particles dropped from 1 m on the ridge of a roof cut in 40 pieces: before, one left the ridge; now nine did, and two were thrown clear of the roof. A particle that lands fast ends a substep with its center behind both faces of the ridge, and the two planes, carried on past the ridge, meet above it. A particle of 5 cm pushed out of both ends 7 cm over the ridge, by arithmetic, where the ridge itself holds it at 5. A plane is true for a sphere that moves a little in front of a face, not for one that will be moved a long way. So a particle whose center is behind a face keeps no plane, and asks each time, as before. They are few.

**Second fault: a face beside a seam.** With that cured, the same ten at rest on the ridge: eight slid off in four seconds. On a seam between two triangles that lie flat, the way out is the normal of the face and the depth is measured from its plane, or the seam would catch what slides over it ([decision 122](../decisions/122-how-particles-meet-a-mesh.md)). Asked with a longer radius, then 25 hundredths longer, a triangle beside the particle, which it did not touch, answered with the plane of its face, and in that plane the particle was 1.5 cm deep. Now such a face answers only a sphere that reaches it with its own radius. A face right under the particle, and an edge that counts as one, a ridge or a rim, still answer the longer radius: for them how deep is how near, so one not yet touched pushes nothing.

**Then the cost: who reads.** The numbers of that version: on a fine terrain 27 ms a step had become 24, and on a ground with hills 17 had become 20. Every particle read its planes, also those at the top of the heap. Before, those were done after one cheap test: a particle outside the box around the whole mesh, or above the hills near it, touches nothing. So that test now comes before the read, and the pass that asks writes only the planes a particle has, not all four places. The radius of a particle is 5 cm:

| ms a step, 100 000 particles, Chrome 160 on an M1 | before | now |
| --- | --- | --- |
| a `Wall`, heap 5 m wide | 15 | 15 |
| terrain 5 m wide, 200 000 triangles | 27.2 | 19.8 |
| terrain 10 m wide, 800 000 triangles | 52.4 | 27.6 |
| a thin layer on a terrain 16 m wide, 500 000 triangles | 52.6 | 25.8 |
| a knot of 96 000 triangles on a floor | 41.3 | 23.0 |
| hills and a mesh in one world | 22.4 | 21.4 |

In Safari 26.3.1 the gain is smaller: 31.1 to 26.8, 50.3 to 31.7 and 44.5 to 30.4 for the two terrains and the knot, a seventh to a third less, with a wall at 17.3. On the 10 m terrain, by the GPU's own clock, which Chrome can read: the levels from 9.7 ms to 2.7, the rounds from 31.3 to 11.3, finish from 6.5 to 0.6, and the new pass 10.8. On a wall the three take 2.2, 10.0 and 0.2: so they are now near that, and what is left is the one question.

**The hills.** A ground with hills never gained, with that test too: 2 ms slower on two heaps, 17.0 to 19.4 and 18.0 to 19.8, and the same on a thin layer where a third of the particles touch it, 21.1 and 21.0. Its question is a few reads of a texture, with no tree; chapter 185 said the hills "pay the same way", and on these scenes they pay little, 2 to 3 ms over a wall. Each pass that read planes took a little longer than it spared, and reading one plane in place of four changed nothing: why is not known. So, in the code as it is now, planes are kept only in a world with a mesh, and a world with hills alone asks each time, as before: 16.9 ms a step before and after.

**Checked.** Before and after, in Chrome 160 and Safari 26.3.1: 100 particles dropped from 1 m on a square of 2 triangles and of 7200 rest 5.00 cm over it; on a slope of 30 degrees with no friction they go 4.905 m/s after a second, which is g/2; on the ridge, whole or in 40 pieces, at rest, from 30 cm and from 1 m, as many stay as before; of 30 000 rained on a closed cube, with and without a thickness, none is inside; particles with a radius each rest alike. The demos run as before.

## What we take away

- A plane stands for a surface only for what moves a little in front of it. The particle inside a ridge and the face beside a seam are the same mistake twice.
- The gain was hidden at first by a cost on every particle. The clock on each pass showed where.
- What cures a mesh does nothing for the hills: a cure is for a cost, and theirs was small.

## Open questions

- A touch that begins in the middle of a substep, with a face farther than the longer radius saw, waits for the next. No scene showed it; 10 hundredths was the second value tried, after 25, and no other.
- Why reading planes costs the hills more than asking: not understood.
- Not timed on a phone. Ropes and cloths on a mesh were not tried by themselves.

## Next step

With the user: the next shape, or what is open on meshes.
