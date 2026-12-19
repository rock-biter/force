# 188 · Two Shortcuts Weighed

*December 19, 2026 · 6 min read*

**In short:** Two choices made while building bodies of several parts were never measured. Now they are. That a particle is pushed out of one part only costs it 3 mm in the corner of a cup, and saves nothing. That such a body stands on a ground with hills by 8 points lets a ridge go 18 cm through a table and the legs of a beam sink 8 cm into bumps. Three cures were tried and removed: a push from each part, points chosen by depth, ridges under each part. Nothing is changed yet.

## The story

**Where we were.** A *compound* is one rigid body made of several parts, a table as a top and four legs ([chapter 169](./169-parts-that-touch.md)). Six choices were made on the way while it was built, and the user confirmed them all today, asking of two: are they too rough, and were they made to save time? They were not: no chapter times them. Each kept the form that was already there, one push a body for a particle, 8 points a body on a ground with hills. So each was put against the fuller way, built as a trial, on scenes made to break it.

**One part for a particle.** A particle, a small ball of sand, that touches two parts of a compound is pushed out of the one it is deepest in, and waits for the other until the next *substep*, one of the two halves a step of a sixtieth of a second is solved in. 1500 particles of 2 cm of radius were poured in a cup, a bottom and four sides, that does not move, and after 10 s each was measured against every part.

| a cup that does not move | the deepest particle in a part | particles that touch two parts |
| --- | --- | --- |
| a compound, as it is | 3.2 mm | about 20 |
| the same five boxes as five bodies | 0 | 0 |
| a compound, pushed out of each part (trial) | 0 | 0 |

A sixth of a radius, in a corner, for 20 particles of 1500, and none with its center in a part. With a cup free to move, 45 kg holding 30 kg of sand, the deepest is 9.5 mm as it is and 3.0 in the trial: there the choice is 6 mm, a third of a radius. What is left is not its doing: a plate alone, where no particle touches two parts, gives 6.1 mm as a compound of one part and 5.3 as a box. And parts side by side make no seam: a slab let fall on a heap of 8000 particles rests at 0.3606 m as one box, 0.3599 as two parts, 0.3603 as four.

And the shortcut saves nothing. 64 cups with 96 000 particles took 27.3, 28.3 and 27.5 ms a step as it is, and 21.8, 22.1 and 21.6 in the trial, by the page's clock, which counts the time from sending the steps to the GPU's saying they are done: rougher than the GPU's own clock on each pass ([chapter 185](./185-five-questions-a-substep.md)), and enough for a difference this wide. Why the fuller way is the faster one is not understood.

**Eight points for a table.** On a ground with hills, a grid of heights, a box gives its 8 corners and is tried against the *ridges*, the edges where the ground folds. A compound gives 8 points of all its parts, the lowest and those farthest out, and no ridges. A table with legs of 0.52 m was let down astride a ridge 0.70 m high that passes between them: the top should rest on the ridge, the legs in the air.

| the underside of the top, should be 0.70 m | |
| --- | --- |
| a compound, as it is | 0.52 |
| the top alone, a box | 0.70 |
| the compound, on the same terrain given as a mesh | 0.70 |
| the compound, ridges tried under each box part (trial) | 0.70 |

As it is, the table stands on its legs on the level ground, with the ridge 18 cm through its top: the ridge is not there for it. On a mesh it is, since [chapter 186](./186-a-crate-on-its-edge.md): for ridges, the same body is poorer on hills than on triangles. The trial held with the table turned 30 and 45 degrees too, on squares of the grid 20 cm wide.

Then the points. A beam 3 m long with 15 legs was let down on bumps 15 cm high, about as wide as the gaps between its legs. The 8 points are the lowest corner and the outermost ones: the legs in the middle are not among them.

| a corner of a leg under the ground, at most | after 10 s |
| --- | --- |
| as it is | 83 mm, and it never comes to rest |
| as it is, 7 legs | 56 mm |
| as it is, on the same terrain as a mesh | 105 mm |
| points chosen by how far under the ground they are (trial) | 1 mm, at rest |
| the same, 7 legs | 6 mm |

The trial changes one thing: a point is judged by its height over the triangle under it, a few reads of a texture, and not by its height alone. The same 8 points, better chosen; with 7 legs, wider apart, 6 mm are left, not looked into. A mesh chooses its 8 points by height too, and does no better than the hills here: the trial was not built for it.

**What they cost.** 200 such beams, 16 parts each, on a grid of heights with squares of 6 cm, each way run twice:

| ms a step, two runs | as it is | points by depth | ridges a part | both |
| --- | --- | --- | --- | --- |
| while they land, one run | 5.2 | 2.5 | 13.0 | |
| after they land | 7.2, 6.8 | 3.7, 3.9 | 20.2, 15.0 | 11.8, 7.2 |

Choosing by depth timed cheaper than what it replaces: not understood either, and two runs of one column differ too much to say more than "no dearer". Ridges under each part are dear on a fine ground, 8 to 13 ms more for 3200 parts: that shortcut does save time. Whether the ridges held those beams was not looked at.

**Found beside.** Three things that are not these two choices. Particles of 1 kg, 1500 kg of them on a cup of 45, end inside its bottom and lie on the floor under it, 514 of them: a plain box does the same, 532. A cup filled to the brim does not come to rest, 550 to 600 of its 1500 particles faster than 5 cm/s after 30 s, as with five boxes. And a table over a ridge fell through in the trial on squares of 10 cm, where squares of 20 held: a box is tried against the ridges of 8 squares of the grid along each of its sides at most, and its top is 1 m wide, which may be why.

All of it in Chrome 160 on an M1, by the page's clock, not the GPU's. The trials are not in the engine.

## What we take away

- "As it was already" is a reason to build a thing, not to keep it. Of three things left out, one was saving time: the ridges.
- A scene made to break a choice says more in one number than a demo where things look right.
- The same body met a ridge on a mesh and not on hills: two grounds grew apart one step at a time.

## Open questions

- Why a push from each part and points by depth timed faster than what they replace. Until that is known, "no dearer" is all the timings say.
- Parts that overlap, a hammer's head on its handle, a dumbbell's bar in its balls, were not tried with a push from each part.
- Ridges under each part at a lower price: only the parts near the ground, or only the edges under the body.
- Ridges on a ground finer than an eighth of the body, and the 6 mm left under the beam of 7 legs.
- None of the trials was run in Safari or on a phone.

## Next step

With the user: which of the three trials becomes the engine.
