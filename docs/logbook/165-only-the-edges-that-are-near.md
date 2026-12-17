# 165 · Only the Edges That Are Near

*December 17, 2026 · 2 min read*

**In short:** Trying the edges of two convex hulls against each other was more than half of what a pair costs. Now only the edges near the other solid are tried, a quarter of those tried before, and finding the contacts of 120 cylinders takes 5.5 ms a step in place of 10. For two solids less than 10 cm into each other, the answer is the same.

## The story

**Where we were.** A *convex hull* is the shape a film takes around a set of points, the fourth shape of our rigid bodies. To find how two of them meet, the engine tries directions: along each it sees how far apart the two are, or how far into each other, and the direction along which they are least far in is the way to push them apart. The directions are those of their faces, and one for each pair of an edge of one and an edge of the other. [Chapter 164](./164-inside-a-pair.md) timed the parts of that work: for two cylinders of 16 sides, the pairs of edges were more than half. Two rules already left pairs out ([chapter 160](./160-hull-against-hull.md)): one for edges whose faces look away from the other solid, one for pairs of edges that cannot be what touches.

**An edge that is far.** Two solids have a contact when they touch, or when they are near enough to touch within the step: the engine calls that distance the *reach*, 10 cm and a little more for those that move fast. So an edge of one solid that is farther than the reach from the other solid cannot be what touches it. And "far" has a sure sign: if the two ends of an edge are both past the same face of the other solid by more than the reach, the whole edge is, since a face is flat.

**For nothing.** That needs, for each vertex, how far it is past each face of the other solid. Those are the very numbers the engine works out a moment before, when it tries the faces. So while it does, it keeps for each vertex one bit for each face: past it by more than the reach, or not. An edge is far if its two ends have a bit in common. No loop was added, only a bit set in one that was there.

**Checked off the GPU first.** In JavaScript, on 6000 random poses of five shapes, against trying every pair of edges. Of the poses where the two were touching or within reach, the pairs tried fell to a quarter. Where they overlapped by less than 10 cm, 418 poses, the answer was the same in all. Where they overlapped by more, it differed in 124 of 3632, by 5.8 cm at most. The rule is sure only up to the reach: two solids more than 10 cm into each other have edges that deep in, which the rule takes for far. Solids that deep in each other are already wrong, and the engine then pushes them apart along the direction of a face.

**On the GPU.** Milliseconds a step to find the contacts, heaps of 120 bodies falling, in Chrome on the Mac run without a window:

| Heap of 120 | Before | Now |
| --- | --- | --- |
| cubes as hulls | 1.3 | 1.0 |
| cylinders of 8 sides | 3.3 | 2.4 |
| cones of 16 sides | 7.1 | 4.0 |
| cylinders of 16 sides | 10.0 | 5.5 |
| balls, capsules and hulls | 8.6 | 5.8 |
| capsules and cylinders | 12.1 | 7.5 |

Two bars crossed edge on edge still rest at 1.2828 m, where arithmetic puts them (chapter 160), and the towers, the cone on a cylinder and the three cylinders in a pyramid where they did, in Chrome and in Safari. The demo of convex hulls takes 2.5 ms a step with no window, where it took 3.6.

## What we take away

- Before adding work to find what to skip, look at what is already worked out: the numbers were there, one line above.
- A rule that leaves things out is checked against the way that leaves nothing out, on thousands of cases, before it is timed.
- Earlier today finding the contacts of capsules and cylinders took 50 ms a step, and it takes 7.5 now: each cure came from a measure that said where to look.

## Open questions

- Finding the contacts of 120 boxes takes 0.4 ms: those of cylinders of 16 sides still cost 14 times as much.
- Trimming faces is now the largest part of a pair, by the measures of chapter 164: not timed again.
- None of this was run on a phone.

## Next step

With the user: the trimming of faces, or the next shape, bodies of several parts.
