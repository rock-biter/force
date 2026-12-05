# 101 · A Ball That Rolls

*December 5, 2026 · 4 min read*

**In short:** Rigid bodies were all crates. Now a body says its shape, and the first new one is a ball. It rolls down a slope as the book says, with no rule for rolling: friction does it. Then it would not stop, and needed a rule of its own to.

## The story

**A place for the shape.** A crate was 80 bytes, all taken, and nothing in them said "box": every pass assumed it. The user chose to widen a body to 96 bytes rather than hide the shape in its sizes: four more numbers, the shape, the row of the body in the table of materials ([decision 055](../decisions/055-a-row-for-each-material.md)), not read yet, and two free. It is [decision 066](../decisions/066-a-body-says-its-shape.md).

**One point.** Two crates touch at up to 8 points, found by a long test ([chapter 089](./089-crates-that-hold.md)). A ball touches anything at one: the floor under its center, the point of a crate nearest to its center, another ball along the line between the two centers. The solver, AVBD, did not change.

**A point that does not turn.** A contact keeps its two points as each body sees them, so that they turn with the body: for a crate it is a corner, always the same wood. For a ball that rolls it is another point at every moment. Kept as the ball saw it, the point would turn away with the ball and rise off the floor, 1 cm in a step at 5 m/s, and the ball would sink that much. So for a ball the point is always the one that looks at the other body, a radius along the contact's normal, however the ball has turned.

**It rolls by itself.** One body on a slab at 15°, measured after a second. The ball: 1.808 m/s, turning at 7.31 radians a second. A solid ball that rolls without slipping should do 5/7 of g × sin 15°, 1.813 m/s, and turn at its speed over its radius, 7.23. With no friction it slides at 2.539 m/s, the book's number, and does not turn. A crate with the same friction, 0.5, stays where it is, asleep. Nobody wrote "roll": friction at the point of contact holds that point still, and a ball held at its lowest point by a force off its center turns. It answers half of what the user asked about friction: a thing that rolls can be a rigid ball.

**It never stops.** A pile of 300 balls, 15 seconds later: all still rolling, up to 6 m/s, none asleep. That is right: friction acts where things slide, and a ball that rolls does not slide. A real ball stops because it and the floor give a little where they press. So now what presses a ball brakes its turning, by a torque of `rolling` × that force × its radius, which can stop it and not turn it back. A ball pushed at 3 m/s on a level floor, with 0.05: it lost 0.348, 0.349, 0.349 m/s in three seconds, where the book says 5/7 × 0.05 × g = 0.350, then stopped and slept. Of the 300 balls, 297 sleep after 20 seconds. It is [decision 067](../decisions/067-a-ball-resists-rolling.md).

**A slab too long.** The first slab was 14 m, and the crates on its far end fell through it. A body is put in the grid by its center alone, in one cell of 2.2 m, and found from the cells around: a body much larger than a cell is not found far from its middle. It was there before the balls. The slab is now 6 m; a real floor or wall needs another way.

## What we take away

- A shape is a number in the body, and room was worth paying for: the fourth free number of a particle was fought over.
- A contact point belongs to the material for a box, to the geometry for a ball.
- Rolling is not a rule: it is friction and a force off the center.
- What is right can be unwanted: a ball that never stops is correct, and needed a rule to stop.
- A test with a known answer finds its own surprises: the slab.

## Open questions

- With particles a ball is still the box around it; so it is for the ball under the pointer.
- The rolling resistance is one number for the scene, 0.03 by our choice.
- A body larger than a cell of the grid.
- Two chapters are numbered 100: two sessions worked on the repo at once.

## Sources

- None new: the two formulas are those of any mechanics textbook, checked by the numbers above.

## Next step

The capsule, a segment with a radius, for limbs; or the ball among particles.
