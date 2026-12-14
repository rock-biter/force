# 095 · Bodies bounce in a pass on speeds, from before the hit

*Accepted · December 14, 2026 · The user, on Claude's proposal after the ways to give a bounce were measured on the CPU ([chapter 135](../logbook/135-a-bounce-worked-out-from-before-the-hit.md)). Its threshold changed by [099](./099-a-bounce-only-if-it-parts-fast-enough.md)*

**Decision:** we will give rigid bodies their bounce in a pass after each substep, over the contacts that pushed in it and whose two points were meeting faster than a threshold when it began. A body that bounces goes back to the speed it had when the substep began, with what gravity adds in a substep, and takes from there a kick along the normal that makes the two points part at e × the speed they met with, and a kick across it for friction, of at most µ times the first. The threshold is twice the speed gravity adds in a substep.

## Why

Our solver moves bodies and reads their speed from how far they moved, so nothing bounces ([decision 061](./061-a-contact-that-parts-forgets-its-force.md) even works against it). Every engine we read gives the bounce on speeds, and Müller and others do so after a solver on positions, as ours is. Measured on a copy of our solver ([restitution.mjs](../topics/restitution.mjs)), this way brought a ball to within 3% of its height, a box dropped flat to within 2% with no spin, left towers at rest, and of 200 cubes thrown at random with e = 1 the worst gained 2% of energy.

Three rules of ours inside it, each from a measured fault. The kicks of all contacts are worked out at once and summed, each first made smaller by how much the others, kicking as hard, would move its own point: four corners of a box, or two contacts at one point, then give together what one alone would. A contact that bounces forgets the force it remembers: kept, it pushed again, 61% too high. The speed of meeting counts what gravity adds over the gap still between the two points.

## Not chosen

- **The contact asks the solver for a gap,** with no pass, as three-avbd tried: 29% short on a ball, and a tower flew off at 38 m/s.
- **A kick for a contact at a time:** a box dropped flat spun at 6 rad/s, a tower never rested.
- **The average of the kicks, or their plain sum:** a box rose 3 mm with the first; a tower flew off at 54 m/s with the second.
- **Kicks added to the speeds the solver left:** half the cubes gained energy, the worst 53%. In three rounds the solver does not leave a body that has just hit in a clean state.
- **A threshold of 1 m/s,** as Box2D and Jolt: the last bounce of a ball is then 5 cm high and stops at once. And the user wants thresholds tied to the step, not fixed numbers.

## Consequences

- One pass more at each substep, perhaps two; it needs the speeds from before the substep, which the bodies' starts can give back.
- In the substep of a hit the solver's own friction is thrown away with the rest of its speeds: the pass must give it, and does. A ball thrown level left its first bounce rolling, at 2.14 m/s and 21.4 rad/s.
- Long boxes that spin fast still gain energy with e = 1, up to 27%; with e = 0.8 none gained over 1%.
- A row of balls that touch, hit at one end, ends with 7% more energy than it had.

## Still open

All of this ran on the CPU, in 64 bits: the pass on the GPU, its cost and its buffers. How it sits with sleep, with kinematic bodies and with a soft landing ([decision 073](./073-a-soft-landing-as-an-option.md)).

## Revisit if

On the GPU, in 32 bits, things at rest hop or piles gain energy; or the solver gets more rounds and leaves cleaner speeds.
