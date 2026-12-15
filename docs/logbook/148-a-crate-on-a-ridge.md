# 148 · A Crate on a Ridge

*December 15, 2026 · 3 min read*

**In short:** Boxes meet a ground with hills, the last of the three steps. A box touches it with its corners, and with its faces where a ridge comes up between the corners. A tower of ten crates stands on a ground of heights as on a flat wall, to the last digit. One case failed at first: a narrow crate astride a ridge sank to its corners, pushed sideways by the ridge it was sitting on. And a crate slides 6% farther down a slope than its friction asks: on a plain leaning wall too, so the fault is older than the ground.

## The story

**Where we were.** Particles ([chapter 146](./146-sand-on-hills.md)), then balls and capsules ([chapter 147](./147-a-ball-down-a-hill.md)), meet a ground that is a grid of heights, each square of it two triangles. A ball is a point with a radius, and a point is easy to try against a triangle. A box is not. In chat, before building anything, we had seen why its 8 corners are not enough: a crate astride the top of a roof has all four lower corners in the air, and the roof goes into it.

**What the engines do, and what we did.** The six engines we read in [chapter 145](./145-a-ground-with-hills.md), Jolt, PhysX and four more, take every triangle under a box and run on each the whole test they have for two shapes. That finds every way two shapes can touch, and it costs a test for each triangle. We split the question in two, by what touches what.

- **A corner of the box on the ground.** Each of the 8 corners is tried as a ball of no radius, with the code the balls use. It is all that a box on a level ground, on a slope or in a valley needs.
- **The ground on a face of the box.** Where the ground comes up into a face, it comes up along a ridge: an edge between two triangles where the ground folds outward. So every edge under the box that is a ridge is cut to the part of it that is inside the box, as a line is clipped to a rectangle, and the two ends of that part push the face they are under.

One way of touching has no test of its own: an edge of the box against a ridge, the crate balanced on its edge across a roof. Two edges that cross push each other along the line at right angles to both. Here the second way finds the ridge inside the box and pushes by the nearest face instead: the crate is held, and may rock where it should lie still.

As with the balls, each contact is filed under the slope it is on, and the rest of the engine takes a slope for a *wall*, the flat plane that never moves which our ground was until now ([decision 107](../decisions/107-the-slopes-of-the-ground-are-walls-to-a-body.md), still proposed).

**The crate that sank.** A page that draws nothing and only reads numbers back tried one box in each place. One was plainly wrong at the first run: a crate 50 cm long, astride a roof whose points are a meter apart, so that no point of the grid was under it. It came to rest 29 cm low, on its corners. The ridge had been found, and cut to the part inside the box. But the box it was cut to had been made 10 cm larger all around, so as to find the ridge a little before it touches. The two ends of the cut part were then on the sides of that larger box, 10 cm outside the real one, and each asked which face it was nearest to: a side face. So the ridge under the crate pushed it sideways, from both sides at once, and not up. Now the face is chosen from the middle of the part, and the part is cut again to that face alone, with nothing added.

| Where | What should be | What was |
| --- | --- | --- |
| a box on a level ground given as heights | half its height over it | 0.8000 m for 0.8, and asleep: at rest, and no longer worked out |
| a tower of ten crates, on such a ground and on a level wall | the two towers end alike | the top crate at 4.7491 m on both |
| a crate sent across squares of 20 cm, no friction | no hop, the same speed | the same height and speed after 6 m |
| a crate astride a roof, long enough to have heights of the grid under it | on the ridge: 3.2 m | 3.2000 m |
| the same, narrow, between two heights of the grid | 3.2 m | 2.911 m at first; 3.2000 m |
| let go from 1 m, with a bounce that keeps 0.8 of its speed | back to 0.8² of the height, 0.64 m | 0.642 m |
| a slope of 20°, with friction enough to hold it | stays | creeps 1.6 cm in 2 s |
| the same, friction 0.2 | slides 3.02 m in 2 s | 3.20 m; on a wall that leans, 3.20 m too |
| 240 crates, balls and capsules on hills | none under the ground | none; 220 asleep after 25 s |

The same numbers in Safari. Two rows are not as they should be, the creep and the slide, and neither comes from the new code: a plain wall leaning by the same 20°, with no ground of heights, gives the same 3.20 m. Both go on the list of what is open.

## What we take away

- "Every way two shapes touch" can be split by which of the two brings the point: the corners of the box on the ground, the ridges of the ground on the box. Each half is a test we had.
- A margin added to find a thing early must not stay in what is worked out from it. The box grown by 10 cm was right for asking "is the ridge near?", and wrong for asking "which face?".
- Test a thing against the simple case it must equal: the tower on a ground of heights against the tower on a wall. Any difference is the new code's.

## Open questions

- A crate slides 6% farther than its friction asks on a slope of 20°, on a wall as on the ground. And creeps where it should stay.
- An edge of a box across a ridge is pushed by a face. Seen to hold; not looked at long.
- What all this costs, for bodies, is not measured.
- Now that all bodies meet it: how large a ground can be, and how fine, and [decision 107](../decisions/107-the-slopes-of-the-ground-are-walls-to-a-body.md), which waits.

## Next step

With the user: the size of the ground, and the decision that waits.
