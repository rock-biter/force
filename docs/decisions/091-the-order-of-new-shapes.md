# 091 · The order of new shapes

*Accepted · December 7, 2026 · The user, after reading which shapes other engines have ([chapter 131](../logbook/131-the-shapes-of-other-engines.md), [collider shapes](../topics/collider-shape.md))*

**Decision:** we will add rigid shapes after boxes and balls in this order: capsules, then convex hulls, with cylinders and cones made as hulls, then compounds, then triangle meshes and heightfields that do not move. Each shape comes with its contacts against every shape already there, by pairs written by hand and by separating axes, and with its distance to a particle.

## Why

Capsules are in every engine but one, and a capsule is a segment with a radius: its pairs are short and alike, as a GPU likes them. A convex hull covers every other convex shape, and its contacts extend what two boxes already do, separating axes and clipping. A concave body that moves is best a compound of convex pieces, which needs the convex shapes first. Meshes are advised for what does not move, a floor or a level, by Rapier, Jolt and Havok. three-avbd lacks the contact between a capsule and a hull: a shape that arrives with all its pairs leaves no such hole.

## Not chosen

- **GJK and EPA for every convex pair, as Jolt does:** one piece of code for any shape, but it loops a different number of times for each pair, so the threads of a group wait for the slowest. Hulls by separating axes reuse our box code.
- **A cylinder as a shape of its own:** Jolt calls cylinders "the least stable of all shapes", and it would add its own pairs. A hull of many sides first, as cannon-es does.
- **Meshes first:** the user asked for them, but a mesh in other engines stays still. A body that moves needs hulls and compounds.
- **Triangle meshes on bodies that move:** discouraged by Rapier, Jolt and Havok; PhysX needs a signed distance field for them.

## Consequences

- Four steps, each with a demo, before a scene can have a terrain of triangles.
- The pairs grow: ball, box, capsule and hull make 10 pairs, a shape with itself included. Compounds reuse them part by part; a mesh meets the shapes that move.
- A cylinder made as a hull rolls on its edges, not smoothly.
- Hulls and meshes need their points in a buffer, under the 8 storage buffers a shader may count on.

## Still open

How a hull is stored and how many corners it keeps, and whether its pairs get a pass of their own: settled by [decision 114](./114-how-a-hull-is-kept.md). Whether the pairs of meshes get one, as in three-avbd; how a mesh finds the triangles near a body. These come after we study convex hulls and meshes together, as the user asked.

## Revisit if

A hull of many sides rolls too badly to stand for a cylinder or a wheel, or hull contacts cost too much on a phone.
