# 066 · A body says its shape

*Accepted · December 5, 2026 · The user, between two ways Claude proposed, before the first shape that is not a box ([chapter 102](../logbook/102-a-ball-that-rolls.md))*

**Decision:** we will keep the shape of a rigid body as a number in the body itself, in a struct of 96 bytes: after its half sizes and its sleep, the shape, the row of its material in the table of [decision 055](./055-a-row-for-each-material.md), and two numbers left free.

## Why

A body was 80 bytes, all taken, and nothing said it was a box: every pass assumed it. Other shapes come: balls now, capsules for limbs, then convex shapes. A particle had one free number and two things wanted it ([chapter 087](../logbook/087-a-row-for-each-material.md)): a body gets room before it is fought over. The row of the material comes along, since rigid bodies will need a friction of their own as the particles do.

## Not chosen

- **The shape hidden in the half sizes,** a ball being a body whose second size is 0, a capsule one whose third is: no byte more and almost no code to touch, but a trick, to undo at the first shape that does not fit it or when the material is needed.
- **A table of shapes apart,** read through an index: one more buffer in passes that are near their 8 ([decision 052](./052-room-to-spare-in-every-shader.md)), for one number.

## Consequences

- 16 bytes more for each body: 1.6 MB for 100 000.
- Every place that counted 20 numbers a body counts 24: the shaders, the page that draws, the tests.
- A ball keeps its radius three times in its half sizes, so that the passes that only need a box around a body, the grid and the first test of who is near, read it as before.
- Each pass that depends on the shape asks which it is: today how hard a body is to turn, its contacts, and where its point of a contact is.

## Still open

What the two free numbers become. How a shape with more data than three sizes is held: a convex shape, a mesh.

## Revisit if

A shape needs more than fits here, or the passes that ask the shape become too many branches.
