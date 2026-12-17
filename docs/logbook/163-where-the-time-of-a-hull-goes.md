# 163 · Where the Time of a Hull Goes

*December 17, 2026 · 3 min read*

**In short:** Convex hulls cost too much: in a heap of capsules and cylinders, finding the contacts took 50 ms a step. We timed each part of a step with the GPU's own clock, found that nearly all the cost of hulls is in that one part, and tried two cures: pairs with a hull are done one after another, and a capsule against a hull asks the hull 4 questions in place of 49. Finding the contacts of a hull of 16 sides still costs 25 times those of a box.

## The story

**What we knew.** A *convex hull* is the fourth shape of our rigid bodies, the shape a film takes around a set of points; it stands for cylinders, cones and stones. With all its pairs built ([chapter 161](./161-a-hull-against-the-rest.md)), a heap of 120 bodies took 4 ms a step as boxes and 31 ms as a mix of balls, capsules and hulls. Those were times on the page's clock, for the whole step. The user asked for tests, to see what is better.

**Asking the GPU.** A *step* is a sixtieth of a second of simulated time, and it is made of some hundred launches of compute shaders, programs that run on the GPU: who is near whom, then where each two that are near touch, their *contacts*, then the rounds that solve the contacts. WebGPU can write the time when each launch begins and ends. So, for 120 bodies falling in a heap, in Chrome on the Mac, milliseconds a step in each part:

| Heap of 120 | Neighbours | Contacts | Solving | All |
| --- | --- | --- | --- | --- |
| boxes | 0.3 | 0.4 | 4.1 | 4.9 |
| capsules | 0.5 | 0.1 | 3.1 | 3.9 |
| cubes as hulls | 0.7 | 2.1 | 4.3 | 7.3 |
| cylinders of 8 sides | 0.9 | 4.5 | 4.8 | 10.4 |
| cones of 16 sides | 2.0 | 10.5 | 6.0 | 18.6 |
| cylinders of 16 sides | 1.3 | 13.9 | 5.5 | 20.8 |
| capsules and cylinders | 1.4 | 49.7 | 5.1 | 56.3 |

Solving is the same for all, 3 to 6 ms, and much of that is the hundred launches themselves, each timed apart. The whole difference is in one launch, the one that finds the contacts: 0.4 ms for boxes, 14 for cylinders, 50 with capsules among them.

**First cure: one after another.** A body keeps up to 20 neighbours, and tries them in turn. It did the long work of a pair with a hull wherever one fell among the 20. On a GPU many threads run the same instructions side by side, as the pixels of a fragment shader do, so one that has nothing to do at a step waits for those that have ([chapter 160](./160-hull-against-hull.md)): at each of the 20, every thread waited while those with a hull there worked. Now a body first gathers its pairs with a hull, then does them one after another: a thread with three waits only while another has more than three. Cylinders: 13.9 ms became 11.0; cubes as hulls, 2.1 became 1.2; capsules and cylinders, 49.7 became 41.4.

**Second cure: a capsule against a hull.** To find the point of a capsule's core, the segment in its middle, that is nearest a hull, we narrowed a range along the core 24 times, asking the hull twice each time, and once more at the end: 49 questions. But outside a hull the two nearest points are always an end of the core and a point of the hull, or a point of the core and a point of one of the hull's edges. So: ask the hull at the two ends and in the middle, try the core against each edge of the hull, segment against segment, which is cheap, and ask once more where that says. Four questions in place of 49. Capsules and cylinders: 41.4 ms became 12.6. Every scene of chapter 161 gave the same numbers as before.

**After both,** in one more run, the contacts of the same heaps: cubes as hulls 1.3 ms, cylinders of 8 sides 3.3, cones 7.1, cylinders of 16 sides 10.0, capsules and cylinders 12.1, a mix of balls, capsules and hulls 8.6. From one run to the next these move by up to a millisecond. The demo of [chapter 162](./162-all-together.md), run with no window, went from 9.5 to 5.4 ms a step.

## What we take away

- A total says that something is slow, a clock on each part says what. One launch of a hundred held nine tenths of the time.
- The costliest thing was not the cleverest part, the pairs of edges, but a search borrowed from boxes, where each question was cheap.
- Sides cost: 8 in place of 16 is three times cheaper in contacts. What a shape needs is for who makes the scene to say.
- Gathering the long work took off a fifth for cylinders and two fifths for cubes. A body has about 4 such pairs among its 20 neighbours, so we had hoped for much more: most of the cost is in the pair itself.

## Open questions

- A pass of its own for pairs with a hull, one thread a pair: not built, and after this less promising than it looked.
- What a pair costs inside: the pairs of edges, the cutting of faces, the reads from the texture, each timed apart.
- These are times of one machine, in a browser run without a window. A phone is not tried.

## Next step

With the user: go further on the cost, or on to the next shape, bodies of several parts.
