# 190 · What a Ridge Costs a Compound

*December 19, 2026 · 4 min read*

**In short:** A body of several parts does not feel a ridge of a ground with hills, and the cure tried two chapters ago was costly. We looked for a cheaper form and found none: the cost is the edge tests themselves, done one part after the other by one thread of the GPU. But the price depends on the scene. 50 tables of 5 parts on squares of 20 cm pay nothing to 0.4 ms a step; 200 beams of 16 parts on squares of 6 cm pay 4 to 5.5. Nothing is built: the choice is the user's.

## The story

**Where we were.** A *compound* is one rigid body made of several parts, a table as a top and four legs. A *ridge* is an edge where a ground with hills, a grid of heights, folds. A box is tried against the ridges under it; a compound is not, and a ridge goes 18 cm through the top of a table astride it ([chapter 188](./188-two-shortcuts-weighed.md)). The cure tried there, the ridges under each part that is a box, added 8 to 13 ms a step to 200 beams of 16 parts, a bar 3 m long on 15 legs, let down on a ground of bumps 15 cm high. The user asked to start from there, at a lower price.

**The trial again.** Rebuilt on the engine of [chapter 189](./189-two-cures-built.md), to be turned on from the address of a test page, it timed lower than then, and why is not known: 200 such beams on squares of 6 cm take 2.1 ms a step with no ridges and 6.1 to 7.6 with them. The times are of a whole step, from sending it to the GPU's saying it is done, in Chrome 160 on an M1.

**Two ways to pay less, neither of which did.**

| 200 beams, 5 s after they land | ms a step |
| --- | --- |
| no ridges | 3.1 to 3.3 |
| ridges under each box part | 8.9 to 10.2 |
| a part above everything near it left out, by one read of a texture | 9.1 to 9.3 |
| each edge first tried against a ball around the part | 8.9 to 9.2 |

A part in the air is left out for almost nothing, but in this scene 15 parts of 16 are legs on the ground. Then the cost was taken apart: walking the squares and telling which edges are ridges, with no edge tried, adds 1.1 ms; trying the edges adds the rest; and trying them and throwing away what they find costs the same, so it is the computing and not the contacts it leaves to solve.

**Not the sum, the longest.** One beam alone, 200 times fewer parts, does not cost 200 times less:

| beams, while they land, ms a step | no ridges | ridges | more |
| --- | --- | --- | --- |
| 1 | 0.8 | 1.8 | 1.0 |
| 20 | 1.7 | 4.7 | 3.0 |
| 200 | 2.1 | 7.1 | 5.0 |

The contacts are found by a compute shader that runs once for each body, all at the same time: a body is one thread of it. The thread of a compound tries its parts one after the other: 16 parts, each over some 20 squares of the ground, three edges a square. The shader is done when its longest thread is, more than when the sum of the work is: so the first beam alone costs a fifth of what 200 cost, not a two-hundredth. The same 3000 legs as 3000 boxes, each a thread of its own, take 6.3 ms a step while they land, where the beams take 7.1 to 7.6: a part pays about what a box pays already. A body at rest goes to sleep and is not tried again: the boxes all do, and then take 1.2 to 2.7 ms; of the beams a third never comes to rest, with ridges or without, and they keep the pass long.

**How fine the ground is.** The same 200 beams, on squares of 25, 12 and 6 cm: 2.1, 3.1 and 5.0 ms more. And an everyday case, tables with a top of 1 m on squares of 20 cm: one table 0.8 ms with no ridges and 0.7 with them, 50 tables 0.85 and 0.9 while they land, 1.1 and 1.5 after 10 s.

**Does it hold?** The table astride a narrow ridge rests with the underside of its top at 0.70 m, where it should, also turned 30 and 45 degrees. On squares of 5 cm the cure fails, and the table stands on its legs with the ridge through its top as before: the ridge is then 10 squares from the side of the top, and a box is tried against the ridges of 8 squares each way at most. A plain box 1 m wide does the same there, and ends on the floor under the ridge.

**A caution on all these numbers.** The same trial timed 8.9 to 10.2 ms in five runs, and 6.3 after a branch that never runs was added to its shader. The scene with no ridges moved too, 3.1 to 3.3 ms in the first table and 2.0 to 2.2 later the same day. How the shader is compiled moves a time by a third; code that is there and never runs, tried on purpose, cost nothing. Differences of a millisecond between two forms say little.

## What we take away

- On a GPU the cost of a pass is closer to its longest thread than to the sum of its work: of a loop over the parts of a body, the first body pays a fifth of what 200 pay.
- Before asking how to make something cheaper, ask what it costs where it will be used: for tables of 5 parts on squares of 20 cm, within what two runs differ by.
- A limit written in the manual, 8 squares each way, becomes a fault the day a scene crosses it.

## Open questions

- Ridges tried with a thread for each part, as the parts of a compound already have when they are tried against other bodies: not tried, and what the threads find would have to come back to the one body.
- Why a third of the beams on bumps never rests.
- A box wider than 8 squares of the ground, which a ridge under its middle goes through.
- Safari and a phone: not run.

## Next step

With the user: build the ridges under the box parts as tried, with parts in the air left out, or leave a compound without them.
