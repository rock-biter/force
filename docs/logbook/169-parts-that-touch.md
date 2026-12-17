# 169 · Parts That Touch

*December 17, 2026 · 4 min read*

**In short:** A body of several parts now meets walls, other bodies and particles on the GPU, each part with its own shape, and keeps up to four directions of contact with one neighbour. A ball rolls under a table, comes to rest in the corner of a cup, and sand fills the cup. There is a demo.

## The story

**The plan.** A *compound* is one rigid body made of several parts, a table as a top and four legs ([chapter 168](./168-a-body-of-several-parts.md)). To find where it touches another body we already had everything but the way in: two boxes, a box and a ball, two hulls, each pair has its code. The parts only had to be handed to it.

**A part as a body.** On the GPU the bodies are a table, a row each: where the body is, how it is turned, its sizes. The code of each pair of shapes reads two rows of it. So a part is written as a row: where it is in the world, turned as it is, with its own sizes and shape. The GPU works on all bodies at once, a *thread* for each, and each thread has two rows of its own after those of the bodies, one for a part of each of the two. No pair was changed.

**Several directions.** What two parts find is a direction and some points. Two shapes without dents touch in one place, and for each body near it, each *neighbour*, a body keeps one such *set*: a direction and up to 8 points. A compound can need more: a ball in the corner of a cup is pushed up by the bottom and sideways by two sides. So what the pairs of parts find is gathered by direction, those within 15 degrees as one, in up to four sets, each in a place of the list of neighbours that the user chose to make as long as a scene needs ([decision 118](../decisions/118-how-many-neighbours-a-body-has.md)). The four legs of a table on a floor push one way, and take one.

**The table that tipped.** A table set on a table should stand 0.70 m higher. It fell off and ended upside down 3 m away. Each leg on the top below gives four points, sixteen in all in one direction, and a set holds 8: we kept the first 8, which were two legs. A table on two legs falls. Now a direction gathers up to 24 points, and 8 are chosen among them: the deepest, then the farthest apart, as for a hull on a wall ([chapter 159](./159-a-hull-on-the-floor.md)).

**Particles.** A particle, a small ball of sand, is tried against each part, and is pushed out of the one it is deepest in.

**Checked.** In Chrome and in Safari on the Mac, the same numbers:

| Scene | Result | Arithmetic |
| --- | --- | --- |
| a table set on the floor | its center at 0.5822 m | its center of mass, from its parts |
| a ball of radius 0.2 m let go under the table | on the floor, at 0.1999 m | its radius: the table is not a block |
| a crate of 0.5 m set on the table, 0.7 m high | at 0.9499 m | 0.7 + 0.25 |
| a table on a table | at 1.2822 m | 0.5822 + 0.7 |
| a dumbbell with balls of radius 0.3 m, lying | at 0.3000 m | the radius of its balls |
| a ball dropped in a cup 1 m wide inside | on the bottom, against one side and 3 cm from the next: 0.30 m from the middle one way, 0.27 the other | 0.5 − 0.2 = 0.3 from the middle at most |
| a ball thrown at 3 m/s at the cup, whose sides are 0.1 m thick, from outside | ends 0.82 m from its middle | touching is 0.6 + 0.2 = 0.80: it came back 2 cm, and did not get in |
| a cup dropped upside down over a ball | the cup on its rim, the ball under it on the floor | |
| 2000 particles let fall on a cup | about 750 in it, none in its walls or its bottom | |

The code that lists neighbours and gathers contacts is used by every body, and it was changed for this. So fifteen of the demos that were there were run again, in a browser with no window, and the scenes of hulls too: they gave the numbers they gave before.

**The demo.** [Bodies of several parts](../../examples/compounds/main.ts): tables, chairs, cups, hammers and dumbbells fall with crates, balls, capsules and cones on a heap of 8000 particles. 40 bodies and the particles take 5 ms for each *step*, a sixtieth of a second of simulated time.

## What we take away

- The new shape needed no new pair: the parts were made to look like what the pairs already took.
- "The first 8" failed again, as "the first four" did on a ground with hills ([chapter 152](./152-passes-of-ones-own.md)) and "the lowest 8" for a hull on it ([chapter 161](./161-a-hull-against-the-rest.md)): what is kept of many must be chosen, each time.
- Count directions, not parts: a table has five parts and stands on one direction.

## Open questions

- On a ground with hills a compound is still the box around it.
- A dumbbell that rolls is braked by nothing: in the demo two rolled 15 m away.
- What a compound costs against other shapes, and a phone: not measured.
- A contact that does not slide is kept by the engine at the two points where it first held, which is what keeps a crate still on a slope. A compound's contacts do not do that yet: on a slope it may creep.

## Next step

With the user: a compound on a ground with hills, its cost, or the next thing on the road, meshes that do not move.
