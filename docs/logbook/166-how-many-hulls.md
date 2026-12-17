# 166 · How Many Hulls

*December 17, 2026 · 3 min read*

**In short:** The user asked whether it is normal for convex hulls to cost so much, and whether thousands can be had. The cost does not grow with their number as feared: a heap of 1920 cylinders takes 19 ms a step, where 120 take 12. And the trimming of faces, tried next, gave almost nothing.

## The story

**The worry.** A *convex hull*, the shape a film takes around a set of points, is the fourth shape of our rigid bodies. A *step* is a sixtieth of a second of simulated time. After three changes that made it cheaper, finding the *contacts*, the points where bodies touch, took 5.5 ms a step for a heap of 120 cylinders of 16 sides, which have 32 vertices, and 0.4 for 120 boxes ([chapter 165](./165-only-the-edges-that-are-near.md)). Fourteen times a box: at that rate, the user said, a scene cannot have thousands.

**Is it normal?** In part. In every engine we read, a hull is the costliest convex shape: it is met by trying directions, many of them, where two balls are met by one distance. three-avbd, another engine on WebGPU, writes that 80 hulls of 25 vertices take 2.2 ms of collisions a step on its author's machine, which is faster than ours. Ours take 5.5 ms for 120 of 32 vertices on a slower one: the same order.

**How it grows.** What had not been measured is the number. All the times so far were of 120 bodies. So, the same heap with more of them, between four walls set wider apart as they grow in number, so that it is always 8 layers deep. Milliseconds a step, as the GPU itself times each of the hundred runs of shaders a step is made of, in Chrome on the Mac run without a window; this run gave 5.8 for the 120 cylinders, where the last gave 5.5:

| Bodies | Boxes: contacts, whole step | Cylinders of 8 sides | Cylinders of 16 sides |
| --- | --- | --- | --- |
| 120 | 0.4, 4.4 | 2.5, 7.7 | 5.8, 11.7 |
| 480 | 0.5, 6.0 | 2.6, 8.7 | 6.8, 13.7 |
| 1920 | 0.7, 8.1 | 5.5, 13.4 | 10.0, 19.2 |
| 7680 | 3.7, 21.5 | 25.3, 45.4 | 41.1, 64.0 |

Sixteen times the bodies, from 120 to 1920, and the contacts of cylinders of 16 sides take less than twice as long, those of 8 sides a little more than twice. A GPU works on thousands of things at once, a *thread* for each body here: with few bodies, what one waits for is the longest thread, not their sum. Past a few thousand it has no more to spare, and from 1920 to 7680, four times the bodies, the contacts take four to five times as long. So on this Mac two thousand hulls of 16 sides take 19 ms a step: a little more than a frame at 60 a second, which is 16.7 ms, and well within one at 30, which is 33. With 8 sides, 13 ms. Eight thousand take 64 ms, twice a frame at 30; eight thousand boxes take 21. Timed this way, each run of a shader apart, a whole step comes out somewhat longer than it is in a page.

**The trimming of faces.** Once it is known how two hulls meet, a face of one is trimmed to the outline of a face of the other. It was the next largest part of a pair. Two things in it were made cheaper: which face has the deepest vertex is now told by its plane, with nothing read from the texture, and which vertices the outline already has is a bit each, not a search. Cylinders went from 5.5 to 5.2 ms, and a heap of cones of 16 sides from 4.0 to 3.7: within what two runs differ by. Timed again as in chapter 164, by doing it twice and seeing what is added, the trimming is still 1.8 ms of 5.2. What costs in it is not what was changed, and is not found.

**One more try, taken back.** Since chapter 165 the loop that tries the faces also notes, at each turn, whether a vertex is far past a face, one bit of a number for each. That made the loop go from 0.6 to 2.0 ms. Noting them in a loop of their own, a vertex at a time, was worse, 6.0 ms in all for the cylinders, and came out again.

## What we take away

- "Times a box" at one size says little: ask how it grows. Cylinders cost 14 times a box at 120 bodies and at 1920 alike, but with 16 times the bodies both numbers have not even doubled.
- On a GPU a few heavy threads cost almost as much as many: more bodies are nearly free up to a point, a few thousand here, and that point is worth knowing.
- Two changes that should have helped gave nothing: what is slow inside the trimming was guessed, not timed.

## Open questions

- What inside the trimming of faces costs 1.8 ms.
- The bit set at each turn while trying the faces: 1.4 ms more than before.
- A phone, where the room is smaller.

## Next step

With the user: go on with the cost, or the next shape, bodies of several parts.
