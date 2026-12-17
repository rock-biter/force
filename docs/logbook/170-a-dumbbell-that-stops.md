# 170 · A Dumbbell That Stops

*December 17, 2026 · 2 min read*

**In short:** Two things a body made of several parts did not do yet. One that rolls, a dumbbell, is now braked and comes to rest. And on a ground with hills it is no longer the box around it: its parts stand on the ground.

## The story

**What was left.** A *compound* is one rigid body made of several parts, a table as a top and four legs ([chapter 169](./169-parts-that-touch.md)). Two things were left out of it, and the user asked for both: in the demo two dumbbells had rolled 15 m away, and on a ground with hills, a ground given as a grid of heights, a compound was still met as the box around it.

**Rolling.** A real ball that rolls slows down, because it and the floor give a little where they press. The engine has this for balls and capsules as a number, `rolling`, 0.03 unless said otherwise: what presses the ball, times that number, times its radius, turns against its spin. A dumbbell, two balls on a bar, rolls as they do, and was braked by nothing. Now a compound is braked the same way about each of its own three axes, against how hard it is to turn about each, with the radius it rolls on taken as the smallest of the three half sizes of the box around it: for a dumbbell, the radius of its balls. For a table that does not roll it is a small brake on its tumbling, and nothing once it rests.

A dumbbell with balls of radius 0.3 m, set rolling at 2 m/s, stops after 13.9 m and *sleeps*, which is what the engine does with a body at rest, to skip its work. A ball of the same radius stops after 9.5 m: for a solid ball that rolls, the braking is 5/7 of `rolling` times gravity, 5/7 × 0.03 × 9.81 = 0.21 m/s², and 2² / (2 × 0.21) = 9.5 m. Why the dumbbell goes half as far again we have not worked out.

**Hills.** A box meets a ground with hills with its 8 corners, and a convex hull, the shape a film takes around a set of points, with 8 of its vertices ([chapter 161](./161-a-hull-against-the-rest.md)). A compound now gives 8 points of its parts: corners of its boxes, vertices of its hulls, and for a ball or a capsule the point of its surface straight under each end. They are chosen as for a hull: the lowest one, then five of those as low that lie farthest out, then two more of any height.

| On a ground of heights | Result | Arithmetic |
| --- | --- | --- |
| a table set on level ground 1 m up | its center at 1.5822 m | 1 + 0.5822, where its center of mass is |
| a table dropped on it from 1.5 m, tilted | lands on its legs, at 1.5822 m | |
| a ball let go under the table | at 1.1999 m | 1 + its radius of 0.2: it lies on the ground between the legs |
| a dumbbell, a cup | 1.3000 m, 1.2441 m | 1 + the radius of its balls; 1 + its center of mass |
| a table on a slope of 20°, with a friction of 0.5, more than the 0.36 that holds a thing on such a slope | holds, its center 0.6194 m over the ground | 0.5822 / cos 20° = 0.6196 |
| the same, with a friction of 0.1 | slides down, as a box beside it does | |

The same numbers in Chrome and in Safari on the Mac, and the demos that were there run as before.

## What we take away

- A rule made for one shape, a ball, served the next with one question answered: about which axes, and with which radius.
- A ball part on a slope is given the point straight under its center, not the point nearest the slope: on a slope of 20° it sinks by 6% of its radius. Said here because the table of results would not show it.

## Open questions

- A ball or capsule part on a steep slope: the point nearest the ground, not the one under it.
- Why a dumbbell rolls 13.9 m where a ball rolls 9.5.
- A ridge of the ground that rises between two of the 8 points is not felt, as for a hull.
- What a compound costs has not been timed, and none of this was run on a phone.

## Next step

With the user: the cost of compounds, or meshes that do not move.
