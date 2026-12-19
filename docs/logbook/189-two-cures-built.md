# 189 · Two Cures Built

*December 19, 2026 · 3 min read*

**In short:** Two of the three cures tried in the last chapter are now in the engine. A particle is pushed out of each part of a body of several parts it touches, and such a body on a ground with hills chooses its 8 points by how near the ground they are. In a cup that does not move no particle of sand is left in a side, a beam with 15 legs rests on bumps, and neither timed slower than before. The third cure, for the ridges of the ground, waits.

## The story

**Where we were.** A *compound* is one rigid body made of several parts. [Chapter 188](./188-two-shortcuts-weighed.md) measured two shortcuts of it and tried three cures, then took them out. The user chose: the two that timed no slower go in now, the costly one later ([decision 129](../decisions/129-a-compound-met-part-by-part.md), proposed).

**Part by part.** A particle that touched two parts of a compound was pushed out of the one it was deepest in. Now the loop that meets a particle with a body runs once for each part: out of the bottom of a cup, then out of its side, in the same *substep*, one of the two halves a step is solved in. All that follows a push, friction, bounce, the push the body gets in return, is done for each part, as if the parts were bodies.

**By the ground.** On a ground with hills, a grid of heights, a body is tried against the ground at 8 of its points, as a box at its 8 corners. A compound has many more corners than 8 and must choose: the lowest, then the outermost of those about as low. On bumps the lowest is a leg in a hollow, and the legs on the bumps, higher, were left out. Now "low" is how far a point is over the triangle of the ground under it. Where there is no ground under a point, its height, as before.

**The same scenes again.** Those of chapter 188, now with nothing to switch on, 10 s each:

| | before | now |
| --- | --- | --- |
| a cup that does not move, 1500 particles: how far the deepest particle is inside a part | 3.2 mm | 0 mm |
| a cup free to move, 45 kg with 30 kg of sand | 9.5 mm | 3.1 mm |
| a beam with 15 legs on bumps: a corner under the ground | 83 mm, never at rest | 0.5 mm, at rest |
| the same with 7 legs | 56 mm | 0.8 mm, at rest |
| 64 cups, 96 000 particles, ms a step | 27 to 28 ms | 19 to 21 ms |
| 200 beams of 16 parts, ms a step | 7 ms | 2.6 ms |

Safari 26.3.1 gave 0, 3.3 and 0.5 mm on the first three, and 2.6 ms on the last; the other two rows were not run there. One number is not that of the trial: with 7 legs the trial left 6 mm in chapter 188 and the engine leaves 0.8, with the same code, and why was not looked into. The times are by the page's clock, two runs of the cups and one of the beams: enough to say "no dearer", as before, and still not to say why they are faster.

**Parts that overlap.** The case not tried last time. A cup whose sides go down through its bottom and through each other at the corners: with a cup that does not move, 3.1 mm before and 0 now; free to move, 10.6 before and 2.4 now. A hammer or a dumbbell, round parts one in the other, was not tried.

**What did not change.** A *ridge* is an edge where the ground folds. A table astride one still stands on its legs with the ridge 18 cm through its top: a compound is not tried against ridges, and that is the third cure. And when the same bumps are given as a mesh, a surface of triangles, the beam still sinks 105 mm: on a mesh the points are chosen by height too.

## What we take away

- A trial behind a switch, measured before it is chosen, goes in with few surprises: of six numbers, five are those of the trial.
- The loop over the parts moved from inside a function to around its caller, and that was the whole cure.

## Open questions

- Why both are faster than what they replace.
- Round parts that overlap, with particles.
- The points of a compound on a mesh, chosen by height.
- Neither was run on a phone.

## Next step

With the user: the ridges of the ground under a compound at a lower price, or something else from the [list of what is open](../open-points.md).
