# 141 · Eight Cubes, Eight Balls

*December 14, 2026 · 2 min read*

**In short:** Two demos made to see materials at a glance: eight cubes on a board that leans, each gripping more than the one before, and eight balls let go from one height, each bouncing more. The board could not be a rigid body: the cubes fell through it, so it is a wall. And a slider for the bounce in six demos that had none.

## The story

**Why.** Chapters [137](./137-rubber-wood-and-ice.md) to [140](./140-a-marble-on-a-floor.md) gave each thing a *material*, an object with a friction, how much it grips, and a restitution, how much it bounces. The one demo of it is a heap of balls and crates. The user said what is wrong with it: in a heap nobody can tell whether a friction or a bounce is right. We had the numbers from the scenes we measure, and nothing to look at.

**Things side by side.** So each demo shows one number, on eight things in a row, all else the same. [On the slope](../../examples/slope/), eight cubes named ice, teflon, steel, plastic, wood, leather, concrete and rubber, with a friction of 0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8 and 1.2, on a board of 0.5 that leans 25°. A cube slides if the friction of the pair, by default the root of the product of the two, is less than the tangent of the lean, 0.47. The pairs are 0.10, 0.16, 0.22, 0.32, 0.39, 0.50, 0.63 and 0.77: the first five go, the less they grip the sooner they reach the floor, and three stay. So they do on the page. [In the row](../../examples/bounce-row/), eight balls, from clay, 0, to rubber, 0.95, fall from 4 m: each should come back to the square of its number times the height, and on the GPU comes a few parts in a hundred short of it (chapter 136), so the tops make a stair. Each thing has the color of its material, from blue to red, and a slider with the material's name. The names are there to tell them apart: the numbers are chosen for the eye, not taken from a table of real materials.

**A board that could not be a body.** The board was first a rigid box 12 m long, fixed in place. The cubes fell through it. A body looks for others in a grid of cells 2.2 m wide, in the cell its center is in and those next to it: two bodies whose centers are farther apart may not find each other, and the middle of a long board is far from a cube near its end. The manual said so, as a limit read in the code and never met. Now we have met it. The board is a *wall* instead, a plane with no end that leans, and the page draws a slab where it is.

**The demos there were.** Six got a slider `bounce`, for the material of whatever was given none, the world's own. The balls that fall one by one start with 0.4. Four start with 0.2, a little, so that nothing lands like a lump of clay: the pile of balls, the pile of crates, the capsules, and the grains with crates and balls. Their piles still come to rest: after 15 s at most 13 bodies of 300 were faster than 5 cm/s.

**A crate at 10 km/s.** The sixth, the crates that fall one by one onto each other, stays at 0. With 0.2, after 13 s and 32 crates, one left at 1800 m/s, and was 8 km up two seconds later. Then we ran the page longer with no bounce: after 25 s and 60 crates one flies off too, and so it does on the code of chapter 135, before any bounce. The fault is older than the bounce, which only brings it sooner. Nobody had let that page run to its end with no window and read the numbers. The last two also have particles, the small balls that make sand: they bounce off the floor and the bodies with the same number, since of two materials the larger bounce counts.

## What we take away

- A heap shows that nothing breaks; a row of things that differ in one number shows that the number is right.
- A limit written from the code is a guess until a scene meets it: a board of 12 m did not work as a body. How large is too large, we have not measured.
- A check that runs three seconds finds what breaks in three seconds: the crate flew off at the twenty-fifth.
- A color for each material is one line of the page's code, and says which is which with no label.

## Open questions

- Crates that fall one by one on a narrow heap: one flies off at hundreds of m/s, with no bounce too, on old code too. Not looked into: the first thing to do.
- Large rigid bodies: a board, a table, a ramp are what one builds first. Today only walls can be large.
- The demos with no slider, the tower, the wall of bricks, the cloths, still have no bounce: a tower may not like one.

## Sources

- The two demos, `examples/slope/` and `examples/bounce-row/`; the limit of the grid in [the manual of rigid bodies](../manual/rigid-bodies.md).

## Next step

The crate that flies off. Then, for the user to choose: large rigid bodies; the faults of chapters 138 and 139, a cloth that slides too well and a crate that stops too soon on particles; or particles that sleep.
