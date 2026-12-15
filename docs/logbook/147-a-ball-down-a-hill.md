# 147 · A Ball down a Hill

*December 15, 2026 · 3 min read*

**In short:** Rigid balls and capsules meet a ground with hills. To a body each slope it touches is one more wall, so friction, bounce, rolling and sleep came with no new code. A ball rolls down a slope of 20° as far as the formula for rolling says, to 5 mm in 4.8 m; a capsule lying across a ridge rests on it. Boxes still fall through.

## The story

**Where we were.** [Chapter 146](./146-sand-on-hills.md) put particles on a ground with hills, a grid of heights whose squares are two triangles each. The user asked whether the ground has friction already: it has, by the materials of the two things that touch, as a wall. Then: the rigid bodies. In the order decided, balls and capsules first, boxes after.

**A slope is a wall.** A *wall*, in our engine, is a flat plane that never moves: until now the ground was one. For each body the engine keeps *sets* of contacts: one for each body near it, 20 at most, and one for each wall, 6 at most. A set has one direction, the way out of the wall, and its points. Everything else reads sets and asks nothing of where they came from: the solving, the friction and the bounce, which come from the *materials* of the two things, and the *sleep*, which stops working out a body that has been still for a while. So we gave each body 4 sets more, 30 in place of 26, one for each slope it can touch at once: two triangles that face the same way are one slope, and a ball in a pit where three folds meet touches three. Once a step, the shader that finds the contacts takes the triangles under a body, as it does for a particle ([decision 106](../decisions/106-how-things-meet-a-ground-with-hills.md)), and writes a set for each slope it touches, as if that slope were a wall standing there. The user chose to wait before accepting it: it is one way to do it, to weigh once boxes are done. The rest of the engine did not change, and a box, which has no such test yet, still falls through ([decision 107](../decisions/107-the-slopes-of-the-ground-are-walls-to-a-body.md), proposed).

**A capsule.** A ball is a point with its radius around it. A capsule is a segment with a radius, and its two ends are not enough: lying across a ridge, as a stick across the top of a roof, both its ends are in the air and the ridge is under its middle. So it is tried at points along the segment, 5 at most, no farther apart than the capsule is wide, each as a ball.

**One body at a time.** As for the particles, a page that draws nothing and only reads numbers back put one body where the idea could fail. The same numbers in Chrome and in Safari.

| Where | What should be | What was |
| --- | --- | --- |
| a ball on a flat ground given as a grid of heights | its center a radius over it | 0.7499 m for 0.75, and asleep |
| a slope of 20° that grips, 2 s | it rolls without slipping: 4.793 m | 4.788 m |
| the same with no friction | it slides: 6.710 m | 6.713 m |
| a valley, both slopes at 45° | its center 0.3536 m over the bottom | 0.3535 m |
| sent across a level ground of squares of 20 cm | its way and its speed kept over the seams | the same speed after 6 m |
| let go from 1 m, keeping 0.8 of its speed at the bounce | back to 0.8² of the height, 0.64 m | 0.62 m, 3% short, as our balls are off a level floor |
| a capsule lying on a level ground | its center a radius over it | 0.2000 m for 0.2 |
| a capsule lying across a ridge, its ends in the air | resting on the ridge | on it, to a tenth of a millimeter |
| a ball 80 cm under the ground | back on it | on it after 6 s, 9 mm low: see the open questions |
| 200 balls and capsules let fall on hills | none under the ground | none; 196 asleep after 20 s, 4 still creeping |

The second row is the one we like. A ball that rolls down a slope goes slower than one that slides, since part of what gravity gives it goes into turning: a solid ball gets 5/7 of the speed-up, and 5/7 of 6.710 m is 4.793. Nobody wrote that in the code: it comes out of friction at the point of contact, on a slope that the engine takes for a wall.

**What did not change.** Every body now has 30 sets in place of 26, also in a world with no hills. We ran the demos we had on this code and on the code of before. Those that give the same result at every run, a tower, crates that roll, balls that bounce, gave the same numbers to the last digit.

**The hand of the demo.** The yellow ball under the pointer used to move on a level plane. On hills it walked through them. Now the pointer's ray is walked a quarter of a meter at a time until it is under the ground, as a ray is marched over a height map in a fragment shader, and the ball keeps its center on the ground wherever it goes.

## What we take away

- When a new thing can be said in the words the engine already has, here a slope as a wall, everything built on those words comes with it.
- A shape made of points and a radius is tried at its points: one for a ball, a few for a capsule. What lies between two points is where it can fail.
- The best check of a new contact is a formula it was not written from: rolling without slipping, 5/7.

## Open questions

- A box on a ground with hills: a test of its own against each triangle.
- A capsule much longer than it is wide has its points too far apart: more points, or the nearest points of a segment and an edge.
- A body pushed up from under the ground takes seconds and ends 9 mm low, as a body that starts inside a wall does: the engine lets out an overlap that was there slowly, so that nothing is thrown, and the last of it stays.
- The cost for bodies: not measured.

## Next step

Boxes on a ground with hills.
