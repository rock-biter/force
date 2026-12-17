# 118 · How many neighbours a body has

*Accepted · December 17, 2026 · The user, choosing how a body made of several parts will keep more than one set of contacts with a neighbour ([chapter 167](../logbook/167-how-many-neighbours.md)). The default of 20 is as it was: whether to raise it is still open*

**Decision:** we will let who makes a world say how many neighbours a rigid body can have, `new World({ neighbours })`, from 4 to 256, 20 unless said, and have the manual and the skill say which number suits which scene.

## Why

A body keeps a list of the bodies near it it can touch, its *neighbours*, and a set of contacts for each: a direction and up to 8 points. The list had 20 places, the same for every body, since on the GPU each body must know where its own begins.

A body made of several parts ([decision 091](./091-the-order-of-new-shapes.md)) can touch one neighbour along several directions, a ball in a cup three, and a set has one. Two ways were open: the same neighbour in several places of the list, or four sets in every place, 90 sets a body where there are 30. The user chose the first, with a list as long as the scene needs: no scene pays for what it has not.

Measured, with 120 bodies in a heap: 12 places leave 59 cones of 120 with none free; 20 leave one; 32 none. And the time hardly moves: a step of 120 boxes takes 4.3 ms with 12 places, 4.4 with 20, 4.6 with 64, 5.1 with 256; of 1920 boxes, 8.3 with 20 and 8.5 with 64. Each place costs 72 bytes a body.

It also showed a fault: a slab 6 m wide on 144 small crates, with 100 more on it. With 20 or 32 places the slab rested 30 to 40 cm too high; with 48 or more, at 0.549 m for 0.55. A crate knows it touches the slab, but the slab has no place left to know it touches the crate.

## Not chosen

- **Four sets for every neighbour:** three times the sets for every body of every scene.
- **A longer list for all, fixed:** 256 for a scene of crates that use 10.

## Consequences

- What to give, said in the manual and the skill: 20 for bodies of about one size; 32 for long or pointed ones in heaps; for a body much larger than those around it, as many as can touch it at once.
- Past 256 a large body still loses contacts: a floor of a thousand crates is a wall or a ground, not a body.
- The exported `LINKS` and `SLOTS` are the numbers of a world made with the default.

## Still open

Whether the default goes to 32. The engine saying when a body has no place left: today nothing does. The colors, 10, which more neighbours may ask more of. Not run in Safari with more than 20.
