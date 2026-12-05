# 096 · A Pile That Never Rests

*December 5, 2026 · 4 min read*

**In short:** We wanted to put particles at rest to sleep, as the crates. Measuring first showed there was nothing to put to sleep: a pile left alone was still moving after two minutes. Now a particle that hardly moved in a substep stays where it was, and a pile stops.

## The story

**Measure first.** The crates sleep when they have been calm for a while ([decision 060](../decisions/060-what-is-at-rest-sleeps.md)), and the user wanted the same for particles. He also said that tall piles of particles are not stable and jump. So, before any rule, a measure: 20 000 particles in a box full from wall to wall, where a pile cannot spread, friction 0.3, nobody touching. Every second, how far each particle went in a straight line, so that one trembling in place counts as not moving.

**It never stops.** After 20 seconds, 1 particle in 10 had gone more than 6 cm in a second. After two minutes, more than 2 cm, the farthest 18 cm, and some passed at 80 cm/s: the jumps the user saw. It is real motion, not trembling, the most at the top, and nearly all sideways: 1 cm a second to the side on average against 0.07 down. The particles wander.

**Looking for the cause.** One thing changed at a time. Twice the rounds of pushes, or twice the substeps, the small steps a step is cut into: almost nothing. All masses equal, where the page has them from 1 to 100 kg: a quarter less. The average of a particle's pushes in place of our half the sum and half the average ([decision 015](../decisions/015-half-and-half-on-positions.md)): a quarter less. No *levels*, the trick that makes the lower particle of a pair look heavier ([chapter 029](./029-heavy-on-light.md)): the particles stay in place but tremble at 1 m/s at the bottom, and the pile is squashed from 2.7 m to 2.2. No single cause. Our reading, not proven: at each substep gravity moves every particle 0.7 mm, the rounds put it back almost where it was, and that "almost", each time another way, adds up.

**What the paper does.** Macklin and others, whose loop ours follows, name this drift and answer it in four lines (§4.5, "Particle Sleeping"): a particle that moved less than a threshold in a step is frozen where it was. We had read the paper in full and not taken this.

**Which threshold.** The user wants no thresholds as absolute numbers. Gravity alone moves a particle at rest by g × h² in a substep of h seconds: one that moved less is held by something. So the threshold is a part of that distance, at any size. Half of it stopped the pile, but a particle with no friction would then stay on any slope under 30°. So the part follows the friction µ: µ / √(1 + µ²), the *sine* of the steepest slope that friction holds. With no friction nothing is frozen, and a liquid stays one. With µ = 0.3, after 28 seconds 9 particles in 10 moved less than 0.03 cm in a second, where they moved 5 cm. It is [decision 064](../decisions/064-a-particle-that-hardly-moved-stays.md).

**What went wrong on the way.** With a part of 0.9, and of 0.5 with high friction, the block the particles start in, stacked exactly one over the other, stood as a block 5 m tall: every particle was held by the one under it. Hence a limit of 0.3. And nothing was left hanging: after the ball swept a pile and stopped, 2 to 5 particles of 20 000 had nothing under them, as many as without the rule.

## What we take away

- Before putting something to sleep, see if it ever rests.
- A solver that stops after a few rounds leaves a little over at each step, and a little each step is a drift.
- A threshold can be a part of what gravity does in a substep: no length to choose, at any size.
- Tied to friction, it freezes only what friction should have held.

## Open questions

- Why the pile wanders, and the last particles that jump.
- It saves no time: a still particle does all its work. The sleep for the cost is still to do.
- Cloths and ropes have it too now, to see: one that settles slowly may look stuck.
- One run for most numbers; the same case run three times gave 4.5 to 5 cm.

## Sources

- Macklin, Müller, Chentanez, Kim, [Unified Particle Physics for Real-Time Applications](https://doi.org/10.1145/2601097.2601152), 2014: §4.5 and Algorithm 1.

## Next step

The user looks at the demos with the rule on; then the check in Safari and on a phone.
