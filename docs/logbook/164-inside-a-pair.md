# 164 · Inside a Pair

*December 17, 2026 · 2 min read*

**In short:** What two convex hulls cost when they meet, part by part. For two cylinders of 16 sides, more than half is trying their edges against each other, a fifth is cutting one face along another, the rest is reading the hulls and trying their faces; for two cubes, with few edges, the cutting is the most. No code changed. A first measure said the edges cost nothing, and was wrong.

## The story

**The question.** A *convex hull* is the shape a film takes around a set of points, the fourth shape of our rigid bodies. [Chapter 163](./163-where-the-time-of-a-hull-goes.md) found that what hulls cost is in one launch of a step, one run of a compute shader over all the bodies: the one that finds the *contacts*, the points where two bodies touch. It takes 9 to 10 ms for a heap of 120 cylinders of 16 sides, against 0.4 for boxes. The user asked what, inside a pair of hulls, takes that time.

**How to time a part.** The GPU's clock times a whole launch, not a line of a shader. Leaving a part out would change the scene: with no contacts the heap falls through itself. So each part was done *twice*, with the same result, and the time that was added is what the part costs. Four parts of a pair: reading the two hulls from the texture they are kept in; trying the faces of each against the vertices of the other; trying pairs of edges, one of each; and, once it is known how the two meet, trimming a face of one to the outline of a face of the other and keeping up to 8 of the corners left as points of contact. And two things outside the pair: a hull against the walls and the floor of the scene, and the whole pair.

**A zero that was a mistake.** The first run said: the edges, done twice, add nothing. It could not be: in chapter 160 they were where most of the time went. The second call was the same function with the same numbers, and the compiler of the shader, seeing that, did it once. With the place of the second solid moved by a ten-millionth of itself in the second call, a number the compiler cannot know, both were done, and the edges took their place at the top.

**What a pair costs.** Milliseconds added to the launch by doing a part twice, on the heaps of 120:

| Part done twice | Cylinders of 16 sides | Cones of 16 sides | Cubes as hulls |
| --- | --- | --- | --- |
| nothing: the launch as it is | 9.2 | 6.2 | 1.2 |
| the whole pair | +8.5 | +6.5 | +1.2 |
| pairs of edges | +5.0 | +3.4 | +0.4 |
| trimming faces, choosing points | +1.8 | +1.6 | +0.5 |
| reading the hulls | +0.8 | +0.4 | +0.1 |
| trying the faces | +0.6 | +1.3 | +0.1 |
| a hull against the walls | 0 | 0 | 0 |

The whole pair done twice doubles the launch: the pairs are all of it, and the walls nothing. The four parts add up to about the whole. From one run to the next a number moves by half a millisecond.

**What it says.** The pairs of edges are still more than half, after two ways of trying fewer of them ([chapter 160](./160-hull-against-hull.md)). A cylinder of 16 sides has 48 edges, and of those only the ones with a face that looks at the other solid are tried, some 24 of each: about 600 pairs for each pair of bodies. Reading from the texture, which we feared, is a tenth.

## What we take away

- To time a part of a shader, do it twice and see what is added: the scene stays the same.
- Twice the same thing may be done once. A number that says "this costs nothing" about the suspect is checked before it is believed.
- What was feared and never measured, reading a texture, is a tenth of a pair of cylinders.

## Open questions

- Trying fewer pairs of edges: only edges near where the two solids are closest; or none at all when a face already says clearly how they meet.
- Whether the trimming of faces can be made cheaper.
- A phone.

## Next step

With the user: which of these to try, or on to the next shape.
