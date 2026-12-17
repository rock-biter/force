# 161 · A Hull Against the Rest

*December 17, 2026 · 3 min read*

**In short:** A convex hull, the shape a film takes around a set of points, is the fourth shape of our rigid bodies. It now meets everything such a body can meet: balls and capsules, the small particles of sand and cloth, and a ground with hills. Until this step it met those as the box around it, which the user did not accept. Each of the three is done its own way, by what it costs.

## The story

**Not as a box.** After [chapter 160](./160-hull-against-hull.md) a hull met walls, boxes and other hulls as itself, and the rest as the box around it: a ball rested on the air beside a cone. Accepting [decision 116](../decisions/116-how-a-hull-meets-things.md), the user took that part out: it is not something to decide, the pairs are to be built now. So, three pairs, and then the cost.

**A ball, a capsule.** In this engine a ball is a point with a radius and a capsule a segment with a radius: a *core*. To meet a hull, all one needs is the point of the hull nearest the core. Outside the hull, that point lies on a face that looks at the core: straight under it, or, when "straight under" falls past a side of the face, on the rim of the face. Inside, the core is brought out through the face it is least deep under. For a capsule, the nearest point along its core is found by narrowing a range, 24 times, with two tries of the hull each time and one more at the end, 49 in all, as against a box: the distance from a convex shape along a straight line falls and then rises.

**A particle.** There are thousands, each tried against every body near it at every *substep*, one of the small steps a step is cut into. The whole search above would be too much, so a particle reads only the planes of the faces: the face it is farthest over is its way out. That is exact over a face, and near an edge it takes the hull for sharp where it should be round.

**A ground with hills.** Such a ground is a grid of heights. A box meets it with its 8 corners. A hull gives the same code 8 of its vertices. The first try took the 8 lowest: a cone on its base, whose 16 lowest vertices are all as low, got those of one half of its base, and rocked. The rule of chapter 159 again, for 8 places: the lowest, then of those as low the five farthest out along five directions, then two more of any height.

**Checked.** Each scene on a hull and, where it can be, on a box of the same size:

| Scene | On a hull | On a box, or by arithmetic |
| --- | --- | --- |
| a ball of radius 30 cm on a slab 1 m high | 1.2999 m | 1.2999 m |
| a capsule of radius 20 cm, 1.4 m from end to end, lying on it, then standing | 1.2000, 1.6999 m | the same: 1 + 0.2, 1 + 0.7 |
| the capsule lying across the edge of the slab, its middle 20 cm inside the edge, then 20 cm past it | stays, falls off | the same |
| a ball on the ridge of a roof 1 m high | 1.2999 m | 1 + 0.3 |
| the ball rolled on the floor against a cone of 16 sides, 2 m high and 0.5 m of radius | stops 0.7355 m from the cone's axis | there its center is 0.3012 m from the slanting edge of the cone it meets, for a radius of 0.3: 1.2 mm off it; against the box around the cone it would stop at 0.8 |
| 2000 particles let fall on a cone | none inside it | on a box, 36 lie where the cone would be |
| a cube, a cone, a cylinder on a level ground of heights 1 m up | 1.5000, 1.5000, 2.0000 m | |
| a cube set at x = −8 m on a slope of 20° that falls toward +x, friction 0.5, then 0.1; where it is after 4 s | holds, at x = −7.090 m; slides, to 11.41 m | a box: −7.091, 11.43 |

All of it ran the same in Safari on the Mac.

**What the user saw.** Before any of this was committed, the user opened the two demos of a ground that moves, and the crates in them went through the ground and hung from it by one corner. Our scenes had not caught it: they were all new ones, and a crate on a ground that stays still rested where it should. The cause was in the code a box and a hull now share on a ground with hills: a check that skips a vertex of a hull taken twice, put where the boxes pass too. For a box it should change nothing, since its 8 corners are 8. It did: with it all 8 crates of the demo ended under the ground, without it none. Moved into the part only a hull runs, crates and hulls both rest, in Chrome and in Safari. Why that check broke the boxes we do not know.

**What it costs.** A heap of 120 balls, capsules, cones, cylinders and cubes took 31 ms a step, where the heap of hulls alone took 13. A capsule against a hull looks for the nearest point of the hull 49 times.

## What we take away

- One question, how far a thing is from a hull, and more than one answer: the nearest point in full for a hundred bodies, the planes alone for thousands of particles. What a pair may cost is set by how many there are.
- "The lowest 8" failed where many are as low: ties are the common case on shapes made of rings.
- Code that an old shape and a new one share is tested on the old one again, in the demos that were there before: the new scenes all passed while the crates fell.
- The user was right to refuse the box as a stand-in: building the pairs took less than writing down the limits of going without them.

## Open questions

- The cost: capsule against hull, and hull against hull ([decision 117](../decisions/117-a-hull-against-the-rest.md), accepted by the user).
- The ridges of the ground under a hull; a pyramid asleep 4 mm in a ground of heights.
- Why a check that should change nothing for a box made crates fall through a ground that moves.
- A phone.

## Next step

Tests on what a hull costs, to choose how to lower it.
