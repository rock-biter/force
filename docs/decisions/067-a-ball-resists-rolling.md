# 067 · A ball resists rolling

*Accepted · December 5, 2026 · The user, on Claude's proposal, after a pile of balls that never came to rest ([chapter 102](../logbook/102-a-ball-that-rolls.md))*

**Decision:** we will brake the turning of a ball by a torque of `rolling` × the force that presses it on what it touches × its radius, against its spin, at the end of each substep, never past stopping it; `rolling` is one number for the scene, 0.03 when a page does not say.

## Why

Friction acts where two things slide, and a ball that rolls does not slide: on a level floor it rolls for ever, which is right and not wanted. Of 300 balls dropped in a pile none slept after 15 seconds, and they rolled at up to 6 m/s. A real ball stops because it and the floor give a little where they press: the rolling resistance of mechanics, a number with no unit, small. With 0.05 a ball pushed on a level floor lost 0.349 m/s each second, 0.350 by the formula 5/7 × rolling × g, then stopped and slept; 297 of the 300 sleep after 20 seconds. The friction of the contact turns the brake on the spin into a brake on the ball: no second rule.

## Not chosen

- **A brake on every spin, like air:** it would slow a ball in flight, and not depend on what presses it.
- **A rule of AVBD, as the friction of a contact:** two more rules for each contact of a ball; the brake at the end of a substep gave the book's number.
- **None:** balls that never stop, and never sleep.

## Consequences

- It brakes all of a ball's spin, also about the line through the contact, a ball spinning like a top.
- A ball still rolls down a slope steeper than about 2° with 0.03: 1.615 m/s after a second at 15°, 1.61 by the formula.
- One number for the scene, in the panel of the pages with crates.

## Still open

A rolling resistance for each material, in the table of [decision 055](./055-a-row-for-each-material.md). Capsules and cylinders, which roll about one axis only.

## Revisit if

Materials get their table, or a shape rolls that is not a ball.
