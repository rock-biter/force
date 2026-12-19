# 191 · A Table on a Ridge

*December 19, 2026 · 2 min read*

**In short:** The ridges of a ground with hills are now tried under each box part of a body of several parts. A table let down astride a ridge rests with its top on the ridge, where the ridge went 18 cm through it. In the one everyday scene timed, 50 tables, the cost cannot be told from one run to the next; many such bodies of many parts on a very fine ground pay 5 ms a step in Chrome and 9 in Safari.

## The story

**Where we were.** A *compound* is one rigid body made of several parts; a *ridge* is an edge where a ground with hills, a grid of heights with a square between each four of them, folds. [Chapter 190](./190-what-a-ridge-costs-a-compound.md) looked for a cheap way to try the ridges under a compound, found none, and measured what the plain way costs. The user chose to build it as it was in that trial ([decision 130](../decisions/130-ridges-under-the-box-parts-of-a-compound.md), proposed).

**What was built.** The loop that tries a box against the ridges under it became a function, and a compound calls it once for each of its parts that is a box. One thing was added, for a box and for a part alike: before any ridge, the highest ground under it is read from a second texture the ground already has, which holds the highest height near each point, and a box above all of it tries nothing. In the scenes of chapter 190 that gained nothing, since their parts stand on the ground; it is there for the parts in the air.

**The scenes of chapters 188 and 190 again**, 10 s each, as built:

| what is measured | before | now |
| --- | --- | --- |
| a table astride a ridge 0.70 m high: the underside of its top, which should be at 0.70 m | 0.52 m | 0.70 m |
| the same, turned 45 degrees | 0.52 m | 0.70 m |
| a beam with 15 legs on bumps: how far a corner is under the ground | 0.5 mm | 1.1 mm |
| 50 tables on squares of 20 cm, ms a step, Chrome / Safari | 0.85 / 1.0 | 0.9 / 1.0 |
| 200 beams of 16 parts on squares of 6 cm, ms a step, Chrome / Safari | 2.1 / 4.3 | 7.3 / 13.3 |

Safari 26.3.1 gave the same heights as Chrome 160. The beam rests half a millimeter deeper than before, on other contacts: not looked into. On the last row the ridges cost 5 ms a step in Chrome and 9 in Safari. A plain box on the ridge rests at 0.74 m as it did, the tests pass, and the demos of hills and of compounds open with no error. The times are one run each, from sending the steps to the GPU's saying they are done.

**What is left.** A part, as a box that is a body, is tried against the ridges of 8 squares of the ground each way at most: a table top 1 m wide on squares of 5 cm still lets the ridge through. A part that is not a box, a ball, a capsule or a hull (a solid of flat faces given by its vertices), tries no ridge. And Safari pays about twice what Chrome pays on the fine ground.

## What we take away

- The price of a thing is a table of scenes, not a number: nothing for tables, 5 to 9 ms for 200 beams on a fine ground.
- A loop made a function serves two shapes: a box and the parts of a compound.

## Open questions

- A box or a part wider than 8 squares of the ground.
- Why the fine ground costs Safari twice as much.
- Not run on a phone.

## Next step

With the user: the points of a compound on a mesh, still chosen by height, or something else from the [list of what is open](../open-points.md).
