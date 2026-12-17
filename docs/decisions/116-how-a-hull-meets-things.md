# 116 · How a hull meets things

*Accepted · December 17, 2026 · The user, on choices Claude made on the way while building hulls against walls, boxes and other hulls ([chapters 159](../logbook/159-a-hull-on-the-floor.md) and [160](../logbook/160-hull-against-hull.md)). One was not accepted: that a hull meets what has no pair with it yet as the box around it. It is how the code is today, not a decision: those pairs are built next*

**Decision:** we will have a hull meet a wall by its vertices and another hull or a box by separating axes and clipping, and keep 8 points of contact at most, chosen by depth first.

## Why

**Eight points, the deepest first.** A set of contacts holds 8. A face of 16 sides gives more. Chosen by how far apart they lie alone, a cylinder lying on the floor was held by vertices 7.5 cm above it and sank 3 cm; so: the deepest, then five of those within 1 cm of its depth that lie farthest out along five directions, then two of any depth, for a body that tips.

**A vertex that is in.** The face that is cut is one that has the deepest vertex. A vertex of the same solid under the plane and within the outline of the face below is a point too; and if the cut holds nothing, the deepest vertex alone. Without these a heap of cones flew apart at 3 m/s: a narrow face cut to nothing held nothing.

**A box as a hull.** The texture of the hulls begins with a cube of half side 1, which a box that meets a hull is taken for, stretched to its half sizes: one code for hull with hull and hull with box. Two boxes keep their own.

**Fewer edges tried.** A pair of edges is tried only if the arcs of their faces cross (Gregorius), which never changes the answer: 0 of 3057 overlapping poses. And only edges with a face that looks at the other solid, which does: 38 of 4096, all more than 10 cm in, by 3.8 cm at most; none of 453 less deep. It tries 42% of the pairs. Since [chapter 165](../logbook/165-only-the-edges-that-are-near.md), also only edges within the reach of the other solid, a quarter of those: no answer changed in 418 poses under 10 cm, 124 of 3632 deeper, by 5.8 cm at most.

**A tight box for neighbours.** A body has 20 places for neighbours. The box around a cone from its center of mass is 3 m high for a cone of 2: in a heap 95 of 120 had all 20 full. A hull keeps the box that holds it tightly, and a neighbour that lies past one of its faces is left out: then none had more than 18.

## Not chosen

- **Points chosen by spread alone,** or **the deepest vertex always:** the first let a cylinder sink, the second held bodies up where they did not touch.

## Consequences

- A world started with no hull has not compiled their code: a hull must be added or prepared before `init`.
- A renderer asks `world.shapeOf(hull)` for the number of a hull in the rows.
- A hull costs from a third more than a box, for a cube, to 4 times, for a cylinder of 16 sides: see below.

## Still open

**The cost, and a pass of their own.** 120 cylinders falling take 17 ms a step where 120 boxes take 4. On a GPU the threads of a group go together, so every thread pays for the longest loop of any, and leaving a loop early saved nothing. A list of pairs, one thread a pair, is what [decision 114](./114-how-a-hull-is-kept.md) set aside until this was seen: for the user to decide. Keys of points made by the cut change from step to step. Not run on a phone. Until its pairs with them are built, a hull meets a ball, a capsule, a particle and a ground with hills as the box around it: not accepted as a decision, and to be built now.
