# 156 · A Film Around Points

*December 17, 2026 · 4 min read*

**In short:** The next shape for rigid bodies is the convex hull, the shape a film takes around a set of points. We studied it in chat, seven ideas and a question after each, then read how our boxes are made, and the hulls of three-avbd, another physics engine on WebGPU, and settled how a hull will be kept: in a texture, 32 vertices at most, in the pass of the boxes.

## The story

**Why now.** Rigid bodies here are boxes, balls and capsules. The order of new shapes ([decision 091](../decisions/091-the-order-of-new-shapes.md)) puts the *convex hull* next: one shape for a cylinder, a cone, a stone, a die of twenty faces. The user had asked to study it together before building it, so this chapter has no code.

**Seven ideas, one at a time.** Each in a message, with a question the user answered before the next. All are on the [theory page](../topics/convex-hull.md), with their examples:

1. A hull is a rubber band around nails: the points inside do not count. A star gives a pentagon.
2. It is three lists, vertices, faces and edges. A coin with five sides: 10, 7 and 15.
3. Two shapes are apart if their shadows on a wall are apart along one direction: a *separating axis*.
4. In 3D the directions are the normals of the faces of the two, and a `cross` for each pair of edges, for two shapes that meet edge against edge. Two boxes: 3 + 3 + 9 = 15.
5. The direction along which the least slide parts them says which way to push, and how far.
6. The points of contact are what is left of one face trimmed along the outline of the other.
7. The cost grows with the edges, as a product: two cylinders of 16 sides, 2340 directions, or 99 with parallel ones counted once.

The user answered six of the seven right at once. At the fifth the mistakes were Claude's, twice, and the user's answers followed them.

**The shadow that was not the depth.** Claude had said: the direction in which the shadows *overlap least*. Then asked about a coin standing on its rim, 1.5 mm thick, sunk 2 mm into a table, expecting the rule to look wrong. The user followed the words: 1.5 mm sideways is less than 2 mm up, so the rule pushes sideways. But the words were wrong. What counts is how far a shape must *slide* for the shadows to part, and a coin's shadow that lies within the table's parts from it only at the table's edge, half a meter away. The rule was right, the question was not. Then, asking where the rule does fail, the same coin lying flat, its upper face 19 mm under the top of a table top 20 mm thick, Claude had the numbers wrong again, and so did the user, who had done the same sums. The lower face of the coin is 20.5 mm under the top: so 20.5 mm to come out above, and 20 − 19 = 1 mm to come out below, not 19 and 2.5. A drawing of four lines, seen from the side, settled it. The conclusion stood: the coin is pushed out below, through the table. That is *tunnelling*.

**Reading the code.** Ours first. Two boxes go by the 15 directions and by trimming a face of four sides (`meet` and `trim` in `bodies.wgsl`). The *pass* that finds contacts, one run of a shader over all the bodies, reads 7 *storage buffers*, the arrays a shader reads and writes on the GPU, and a shader may count on 8 ([decision 052](../decisions/052-room-to-spare-in-every-shader.md)). Then three-avbd, read by an agent at commit `40e4db8`. It keeps the hulls in one buffer, the ninth of its pass: where a device gives 8, its hulls collide as boxes. It caps a hull at 32 vertices, for a box against a hull takes the box for a hull too, whose vertices, faces and edges are written in the code and not read from the buffer, and skips most pairs of edges by a quick test on the faces around them, from a talk by Dirk Gregorius we have not opened yet. It has no contact between a capsule and a hull.

**What was decided.** Three things, proposed and accepted ([decision 114](../decisions/114-how-a-hull-is-kept.md)). A hull is made once and shared, as a geometry in three.js, and kept on the GPU in a texture, which is not one of the 8 buffers: so a hull is a hull on a phone too. 32 vertices at most, a cylinder of 16 sides exactly; a shape with more is made simpler. And no pass of its own: the pass of the boxes, with the code of hulls compiled only in a world that has one.

## What we take away

- "How much they overlap" and "how far to slide apart" are the same number only when neither shadow is inside the other. Say the second.
- A question made to trap must be checked against arithmetic first, as a scene is. A drawing from the side would have caught both mistakes.
- The limit of 8 buffers shaped the design before any line of code: what another engine keeps in a buffer, we keep in a texture.
- The pairs of edges grow as a product, 48 × 48. How to skip most of them has to be planned from the start, not added when a scene is slow.

## Open questions

- Whether a compute shader reads a texture of four floats a texel on the iPhone: to probe before building on it.
- What a hull costs here: the only numbers are three-avbd's, 2.2 ms for each sixtieth of a second simulated, with 80 hulls of 25 vertices.
- How to skip pairs of edges: the talk is still to read.

## Sources

- [three-avbd](https://github.com/sbobyn/three-avbd/tree/40e4db8) at `40e4db8`: `src/avbd3d/hull.ts`, `src/avbd3d/gpu/wgsl-hull.ts`, `docs/FINDINGS.md`, read by an agent in the code.
- The caps of other engines, with links, are on the [theory page](../topics/convex-hull.md#sources).

## Next step

Building, in four steps: a hull made on the CPU and kept in a texture, against walls, boxes and other hulls; then against balls and capsules; then particles; then a ground with hills. Before the first, the probe of the texture on a phone.
