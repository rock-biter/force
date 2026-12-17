# 114 · How a hull is kept

*Accepted · December 17, 2026 · The user, on Claude's proposal, after studying convex hulls together in chat ([chapter 156](../logbook/156-a-film-around-points.md), [convex hull](../topics/convex-hull.md)): the three points [decision 091](./091-the-order-of-new-shapes.md) left open*

**Decision:** we will make a convex hull once, as a shape many bodies share, keep its vertices, faces and edges on the GPU in a texture, cap it at 32 vertices, and find its contacts in the pass that finds those of boxes.

## Why

The pass that finds the contacts reads 7 storage buffers of the 8 a shader may count on ([decision 052](./052-room-to-spare-in-every-shader.md)), and among the shaders of the particles, which must meet a hull too, some already read 8. A texture is not one of them: the heights of the ground are kept so ([decision 105](./105-heights-in-a-texture.md)). three-avbd binds its hulls as a ninth buffer, and on a device that gives 8, as a phone may, its hulls collide as boxes. With a texture a hull is a hull everywhere.

A shape made once is what three.js does with a geometry: a hundred stones of one shape are one list. Made on the CPU: the hull of the points given, triangles on one plane merged into faces, its center of mass and the axes its inertia is simplest along, and the points written from there.

32 vertices hold a cylinder of 16 sides, and at most 60 faces and 90 edges. three-avbd has 32, PhysX 64 on the GPU, Jolt 256 on the CPU. A shape given more is made simpler by the engine, and gives back the points kept, to draw what collides.

With no buffer more, hull pairs need no pass of their own. Their code is compiled only in a world that has a hull, as the code of a ground with hills is, so a scene of crates pays nothing.

## Not chosen

- **A storage buffer for the hulls:** the eighth of that pass, with no room left, and a ninth for particles.
- **A uniform buffer:** its 64 KB hold about 14 hulls of the largest size, 60 faces and 90 edges; a texture has no such limit.
- **A pass of their own for hull pairs:** more to keep, for a cost nobody measured. To take up if the threads of a group are seen to wait for the hulls.
- **Refusing a shape of more than 32 vertices:** a stone from a modelling program has hundreds; who gives it wants a stone, not an error.

## Consequences

- A body with a hull is at its center of mass, turned along its own axes, not at the origin of the points given: one draws the points the shape gives back.
- A box against a hull is a hull whose lists are written in the code: one code for hull with hull and hull with box. Two boxes stay as they are.
- The pairs come in four steps, not one: walls, boxes and hulls; balls and capsules; particles; a ground with hills.
- A hull of many edges costs far more than a box: 2.2 ms a step for 80 hulls of 25 vertices in three-avbd, against 0.07 for 40 boxes, on its author's machine.

## Still open

Whether a texture of four 32-bit floats a texel is read by a compute shader on the iPhone: probed, it is ([chapter 157](../logbook/157-four-numbers-a-texel.md)). Skipping pairs of edges, as Gregorius does: to study when the pairs are built. How a hull is written by who uses the engine: [decision 115](./115-a-hull-from-points.md). `Hull` beside the shapes as classes the user asked for. A scale for each body.

## Revisit if

Hull pairs slow the boxes of a world down, or the texture cannot be read on a device we care for.
