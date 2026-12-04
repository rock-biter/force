# 088 · Crates on the GPU

*December 4, 2026 · 5 min read*

**In short:** The first rigid bodies of FORCE on the GPU: crates that fall on a floor and on each other, each solved as one block by AVBD, with friction. A tower stands and a rain of crates makes a pile. On the way, crates that flew off with energy from nowhere, and a step that cost the same with 50 crates as with 1600.

## The story

**What we built.** [Decision 053](../decisions/053-rigid-bodies-as-blocks-after-the-particles.md) holds a rigid body as a block, solved by AVBD, *Augmented Vertex Block Descent*, the solver of [chapter 084](./084-a-particle-that-jumps-to-balance.md); [chapter 086](./086-who-moves-whom.md) tried it by script on the CPU. Now a page, [crates](../../examples/crates/), in slices the user chose one by one. On the GPU a *thread* is one run of a shader, here one for each crate, and a *launch* (a dispatch) starts the threads of a shader all at once; a *pass* is one such shader. A crate is 6 numbers to find at each *substep*, one of the 3 small steps a step is cut into: 3 to move, 3 to turn. It starts from where its speed and gravity would take it, then 3 times over sums what pulls it back there and what its contacts push, and solves 6 equations.

**The floor, then friction.** First each crate alone against the floor, its 8 corners as contacts. They landed and stopped falling, 0.3 to 1 mm into the floor, but exactly under where they began, and kept turning on the spot like tops. "Are you limiting how they move?" the user asked. No: a floor without friction pushes only up, so nothing can move a crate's center sideways. Friction, as the demo of AVBD's authors does it (avbd-demo3d), makes a contact three rules: do not overlap, and do not slide in the two directions along the floor, held with at most the friction times the push. With it the crates rolled a median of 0.7 m away and stopped turning.

**Crate against crate.** Two crates that touch cannot be solved at the same moment: each would move as if the other stood still. So each crate takes a *color* no neighbour has, and each color is solved in a launch of its own. A substep became seven passes: keep where each crate starts; find its neighbours, 8 at most; color; find the points of contact, the corners of one crate near a face of the other, up to 16 for a pair; solve, color by color; let each contact learn; work out the new speeds. What a contact learns is its force and its *stiffness*, how hard it pushes back for each meter of overlap: in AVBD a contact begins soft and stiffens while the overlap lasts. A tower of 10 stood, each crate 1 mm into the one below.

**Energy from nowhere.** In a rain of 400 crates some flew off. We traced, every 10 steps, the height each crate could reach, its own plus speed² ÷ 2g: at step 97 one crate gained 24 m of it in a single step, and others up to 78 m in other runs. Not the colors, nor numbers too large for 32 bits: both tried. Its contacts told it: one held 1 000 000 N, on a crate that weighs 560 N. An impact teaches a contact a huge force, AVBD remembers it into the next substep, and a contact still soft needs half a meter of gap to take it back. We cut what a contact remembers to what its stiffness takes back in 1 mm: crates farther than 8 m from the middle went from 29 to 4 ([decision 056](../decisions/056-a-cap-on-the-force-a-contact-remembers.md), proposed).

**The cost.** A step took 10 to 18 ms with a pile, almost the same with 50 crates as with 1600. "Not that many crates," said the user, "and three-avbd handles tens of thousands": the engine on WebGPU of [chapter 085](./085-two-engines-on-webgpu.md). A probe pass that repeats parts of the solve without changing the result timed each part. Two made most of it: the 6 equations as an array of 42 numbers walked by loops, about 4 ms; and a loop over the 16 places of each pair's contacts, nearly all empty, about 5 ms. A step is over a hundred launches one after the other, 27 of them to solve (3 substeps, 3 times over, 9 colors), and each waits for its slowest thread: a long thread is paid at every launch. With the 6 equations as two groups of 3, worked on as 3 × 3 matrices, and a bit for each contact that exists, 400 crates went from 10.3 to 2.8 ms ([decision 057](../decisions/057-short-threads.md), proposed).

**The grid.** Then the cost grew with the crates: each looked at every other, and 4000 crates far apart, with no contact to solve, cost 17.7 ms of the 20 that 4000 in a pile cost. With a grid, as for the particles, space is cut into cells and each crate looks only at its cell and the 26 around; a hash turns the three numbers of a cell into its place in a table. And two crates count as near only if their boxes are, not the balls drawn around them: in a pile, 262 crates of 400 had all 8 places taken, 79 after.

| Crates, in a pile | 100 | 400 | 1600 | 4000 | 8000 |
| --- | --- | --- | --- | --- | --- |
| ms a step, every crate against every other | 2.1 | 2.8 | 5.5 | 20 | |
| ms a step, with the grid | 2.0 | 2.9 | 4.0 | 7.3 | 15 |

## What we take away

- Without friction a floor cannot move a crate sideways: it lands where it began.
- Touching bodies need different colors, and each color a launch of its own.
- A remembered force is right for a body at rest and wrong after an impact.
- On a GPU a launch waits for its slowest thread: many launches of long threads cost however few the bodies.
- Give the few places a body has for neighbours to those that may really touch it.

## Open questions

- With the grid the pile of 400 ends less still (median 0.036 m/s after 10 s, 0.004 before) and 13 crates end farther than 8 m from the middle, where they were 4: not looked into.
- Crates in a pile sink into each other: contacts are corner against face only, and a fifth of the crates still have all 8 places taken.
- A contact's memory is 16 KB a crate: at 10 000 crates its buffer passes 128 MiB, the largest a shader may be given on a device by default, and the page does not start.
- Where the 15 ms of 8000 crates go. Every color is launched for all crates, also the colors no crate has.
- Times are by the clock, in Chrome with no window on a Mac M1. Not tried in Safari or on a phone.

## Sources

- [avbd-demo3d](https://github.com/savant117/avbd-demo3d): source/manifold.cpp, source/solver.h, for friction and what a contact remembers.
- [docs/topics/coupling-trial.mjs](../topics/coupling-trial.mjs): our script of chapter 086, the same solve on the CPU.

## Next step

How three-avbd runs 110 000 bricks, read in its code, and from there: launch each color for its own crates, and a smaller memory for contacts.
