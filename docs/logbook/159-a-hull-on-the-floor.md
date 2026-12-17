# 159 · A Hull on the Floor

*December 17, 2026 · 3 min read*

**In short:** The second piece of convex hulls: a body can have a hull as its shape, the hull goes to the GPU in a texture, and it falls on the floor and against walls. A cone, a cylinder and a pyramid came to rest at the heights arithmetic gives, after one rule for choosing contacts proved wrong.

## The story

**What was missing.** A `Hull` could be made from points, on the CPU ([chapter 158](./158-a-hull-from-points.md)), but no body could have one. Now `shape: { hull }` works, and the user had said: go on until it is done.

**To the GPU, in a texture.** The lists of a hull, its vertices, the planes of its faces, the corners of each face and its edges, are written one after another in a texture of four numbers a *texel*, a point of the texture ([decision 114](../decisions/114-how-a-hull-is-kept.md)). The world keeps one texture for all the hulls its bodies have. A body's row, the 96 bytes the GPU holds for it, has no room left, so the number of its shape does two jobs: 3 says "a hull", and what is over 3 says at which texel the hull starts. A box is 0, a ball 1, a capsule 2; a cone might be 45.

**How hard to turn.** For a box the shader works this out from its sizes. For a hull it was worked out when the hull was made, and waits in the second texel.

**Against a wall.** A box touches a wall with its corners, and a hull with its vertices: each vertex near the wall, within 10 cm, is a point of contact. But the contacts of a body with one wall are 8 at most, and a cylinder of 16 sides lying on the floor has 4 vertices within 10 cm of it at each end: the two it stands on, and one more on each side, 7.5 cm up.

**The rule that sank a cylinder.** The first rule kept the deepest vertex and the seven that lay farthest out along seven directions on the wall: a wide base, we thought. A cylinder of radius 0.5 m, laid on its side, should rest with its center at 0.5 × cos 11.25° = 0.4904 m, on one of its 16 flat sides. It went to 0.463 m and never stopped rocking. The vertices farthest out were those 7.5 cm above the floor: they took most of the eight places, and of the four vertices that did touch only one was kept. Now depth comes first: the deepest, then five of those that are within 1 cm of being as deep, the farthest out along five directions, then two of any depth, for a body that is tipping over.

**Checked by hand.**

| A hull set on the floor | Its center rests at | Arithmetic |
| --- | --- | --- |
| a cube of side 1 m, beside a box of the same size | 0.5000 m, both | half its side |
| a cone 2 m high, on its base | 0.5000 m | its center of mass, the point it balances on, is a quarter of the way up |
| the same cone, of 16 sides and radius 0.5 m, dropped almost tip down | 0.3572 m, on its side | a flat side is 0.5 × cos 11.25° = 0.4904 m from the axis at the base: 1.5 × sin(atan(0.4904 / 2)) = 0.3572 |
| a cylinder of 16 sides, 2 m long, standing | 1.0000 m | half its length |
| the same, lying | 0.4904 m | 0.5 × cos 11.25° |
| a pyramid of four equal faces, corners 1 m from its center, dropped turned | 0.3333 m | a third of that |

A cube thrown at 8 m/s at a wall 3 m away stopped with its center at 2.494 m: touching would be 2.500, so it came back 6 mm. Of 200 cones and pyramids dropped apart, all were asleep after 10 seconds, which is what the engine does with a body at rest, to skip its work; one pyramid slept 2 mm into the floor.

**Until the rest is built.** A hull meets a ball, a capsule, a particle and a ground with hills as the box around it. That is wrong by the air in that box, and the pairs are to come.

## What we take away

- "Spread out" is not "holding". A contact that does not touch holds nothing: choose by depth first, then by spread.
- A number can do two jobs when a row is full: the kind of shape, and where the shape is kept.
- One shape tested lying and standing found what the cube alone did not: the cube has 8 vertices, and 8 always fit.

## Open questions

- One pyramid of 200 asleep 2 mm in the floor: not looked into.
- A hull against balls, capsules, particles and a ground with hills.

## Next step

The third piece: a hull against another hull, and against a box ([chapter 160](./160-hull-against-hull.md)).
