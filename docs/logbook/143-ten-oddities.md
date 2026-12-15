# 143 · Ten Oddities

*December 15, 2026 · 4 min read*

**In short:** The ten odd things found while writing the manual, taken one by one. Three were faults we could see on the GPU before curing them, and curing one showed another: the worst, a crate asleep that is moved and stays asleep in the air. Nine are closed. The tenth, the hash an old decision asked for, made the engine slower, and is not built. And from now on a list holds what we leave open.

## The story

**Where we were.** The agents that wrote the manual ([chapter 130](./130-a-manual.md)) had noted ten things the engine does oddly, some read in the code and never run. Version 0.2.2 went out with them written in the manual as limits. This step goes through all ten.

Two words first. A body that has been still for 45 steps *sleeps*: the engine stops solving it until something stirs it. And the bodies are kept on the GPU as a table, a *row* of numbers for each.

**First, see them.** A page with no screen ran each case on the code as it was, in Chrome without a window, then on the code cured. Three of the ten could be seen, and all three were real: they are the first four lines of the table, the second and the third being one fault. The last line came later, and is told below.

| What | Before | After |
| --- | --- | --- |
| A crate falling, at 3.76 m, is given another shape with `reshape` | back at 5 m, where it was made | 3.68 m, still falling |
| A crate asleep on the floor is put at 5 m with `place` | 30 steps later: at 5 m, asleep | at 3.76 m, falling |
| A crate asleep is taken out of the world, and a new one comes in and gets its row | hangs at 5 m, asleep | falls |
| A ball falls for half a second, in a world filled again after one with particles | 2.80 m down | 1.25 m, as a fall of half a second (1.23 m) |
| A crate asleep on the floor grows to twice its height (once `reshape` was cured) | stays half in the floor | pushed out in about two seconds |

**Why a crate slept in the air.** Sleep is counted for each *row* of the table of bodies, not for each body: for how many steps what is in that row has been calm. A body written anew in a row, because it was put elsewhere at once (`place`), made again (`reset`), or took the row of one that left, found the count of the body before, and a body in the air with no speed is calm. So it slept at once. Now a row written anew starts its count again.

**Why time ran fast.** A step is cut into equal parts, the *substeps*. The shaders of the bodies run 3 of them, each a third of a step long. The particles, when there are some, tell the bodies another length: half a step, for their 2. A world cleared and filled again with bodies only kept that length, and still ran 3: one step and a half of time at every step. Now, in a world made for particles, a step is cut in 2 for the bodies as for the particles, also while no particle is in it.

**The one we did not expect.** The last line of the table was not among the ten. With `reshape` cured, a crate asleep that grew did wake, and stayed half in the floor. A contact that holds, one where friction keeps two points together, remembers those two points from step to step: here the corners of the box as it was, which were on the floor, not in it. Now a body of another shape is another body to its contacts: they forget those points, and the crate is pushed out slowly, as a body made half inside the floor always was.

**Errors that come at once.** A size of 0 given to `reset` or `reshape`, a gravity that cannot be, a mass of 0 for a rope or a cloth, a rope told to hold still (to *pin*) a particle past its end: each was refused only at the next step, far from the line that was wrong. Now the line that is wrong throws, and what it would have changed stays as it was. Two cannot be checked so early: a mass given as a function, and a pin on a rope said by its length, since how many particles such a rope has depends on the radius of the particles of its world. Those still wait for the start of the world, `init`.

**The rest.** Particles find their neighbours through a grid of cells, as wide as the radius the world was made with asks: particles with a larger one are now refused. Another grid is where a particle finds the bodies near it: after a world was emptied and filled again it kept the bodies of before for one step, and now it is filled at the first step. This one is from the code: we found no scene that shows it. The methods of a body that only the engine may call no longer show in the TypeScript types of the package. A comment in the code said 1 to 8 where the code allows 12, and two comments of the shader of the bodies said what the code no longer does: corrected. That is nine.

**The tenth.** [Decision 050](../decisions/050-blocks-of-32-in-the-table.md) chose, a month ago, another *hash*, the rule that says which place, or *slot*, of a table a cell of that grid gets: one that keeps blocks of 32 × 32 × 32 cells in slots next to each other, faster on most of 43 devices, in a benchmark with 100 000 particles in a layer. The engine never had it. We built it, and compared every demo with the code of before. The cloth took 53% longer a step, the heap of 20 000 particles spread on a floor 30%, the same over three runs each. A block takes 32 768 slots in a row, and a table has about two slots for each particle: that of the cloth, 70 × 140 particles, has 32 768 in all. So every block lands on the same slots, and in a scene wider than one block, as that cloth is, cells far apart share them. The benchmark had a table eight times larger. On a compact heap of ours the two hashes are level at 100 000, and at 300 000 the blocks lose by a tenth. We put the old hash back.

## What we take away

- State kept for a row outlives the body in it: when a row is written anew, ask what else is kept for that row. Here the count of sleep, and the points of its contacts.
- A decision measured on one scene is a decision for that scene: blocks of 32 won with 100 000 particles in a layer, and lost with 9800 in a cloth.
- An odd thing read in the code is a guess until it is run: three could be shown in a minute each, and curing one showed another.
- An error is worth most at the line that caused it.

## Open questions

- What to do with decision 050: a block sized by the table, the hash only for large worlds, or the decision again.
- [Decision 035](../decisions/035-sizes-up-to-four-to-one.md) says the largest particle is at most 4 times the smallest: the engine refuses one larger than its radius, not one too small. The user chose, the same day: that stays advice.
- All that we have left open so far is now in [one list](../open-points.md), kept at every step.

## Next step

For the user to choose from the list: particles that sleep, the two faults of friction, or large rigid bodies.
