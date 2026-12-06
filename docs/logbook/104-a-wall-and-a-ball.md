# 104 · A Wall and a Ball

*December 5, 2026 · 3 min read*

**In short:** A new demo: walls of bricks and balls to shoot at them. A fast heavy body is a test the piles never gave, and it found three limits of the crates: a wall asleep woke one step too late, the list of contacts ran out without a word, and a ball at 60 m/s makes energy when it hits.

## The story

**The demo.** The user asked for a wall of bricks to shoot a ball at, with a panel for the bricks, the rows, and the speed, size and weight of the ball. A click or a tap sends a ball from the camera to the point under it, a little upward, by as much as it will fall on the way. Then the requests grew: several walls one behind the other, up to 24 balls at once, bricks as heavy as fired clay (97 kg each, not the 22 of a crate's wood), and walls two bricks thick, laid as a mason does: in every row two bricks along the wall, side by side, then one across that ties them, each row half a brick farther than the one below.

**Stopped dead.** The first shot was wrong at a glance: a ball of 50 kg at 25 m/s moved one brick of 120 and stopped. The wall was asleep ([chapter 090](./090-what-a-step-costs.md), [decision 060](../decisions/060-what-is-at-rest-sleeps.md)), and a body asleep is, to its neighbours, something that does not move. A step decided who sleeps *first* and looked for who is near whom *after*: so the ball became the neighbour of the bricks in the very step it hit them, too late to wake them, and lost all its speed against a wall of stone. Now the neighbours are found first. They were already looked for as far as two bodies close in within a step, so what a fast body is about to hit wakes in time: the same ball moves 100 bricks of 120. The piles and the tower still come to rest.

**A wall that moves by itself.** The first wall two bricks thick did not stand: bricks crept with nobody shooting. Each body has room for 16 contacts on average in one shared list, and a brick tied on all sides uses about 20: the list was full, the contacts that found no place were not there, and nothing said so. The page of the walls now asks for 32. Then some twenty bricks a wall still fell: the ones at the ends, left hanging by the rows that begin farther. What would stick out now goes to the other end of its row, so the ends are even and no joint sits over another for more than two rows.

**Too much of a blow.** With a ball of 50 kg at 60 m/s, more than 500 of the 600 bricks of the first wall move, 58 tonnes of it, and some fly meters up. We summed the energy of motion and of height of every body, step by step. The ball brings 90 kJ; right after the hit the sum is 28 kJ higher: the solver made a third more. And almost none is lost, where a real blow of a ball on bricks loses most of it. At 20 m/s nothing is made, and 99 bricks move. A guess, not checked: at 60 m/s the ball travels 33 cm in a substep, more than a brick is deep, so it is found deep inside, and the contact throws it out as a spring would.

**Heaps, gentler.** Apart from the walls, the user found that heaps of particles stay steadier with a level strength c of 0.5 than with 1.5 ([decision 028](../decisions/028-level-strength.md)): the five pages with a heap now start there ([decision 068](../decisions/068-a-gentler-level-strength-for-heaps.md)). Seen by eye, not measured.

## What we take away

- A body asleep must wake *before* it is hit: one step late, it is a wall of stone. The order of two passes was enough.
- A list that runs out must say so. Here it showed as a wall that crept, and took a count to find.
- Sixteen contacts a body is a number for piles: a brick in a bonded wall uses twenty.
- Piles never told us what a blow does to energy: nothing in them moves at 60 m/s.

## Open questions

- Why a fast blow makes energy, and how a blow should lose it: there is no number yet for how much a body bounces.
- What to do when the list of contacts is full, beyond a larger list.
- A wall stands by itself up to 30 rows; at 40 it falls with nobody touching it.
- With every slider at its most, 14 400 bodies, a step takes about 37 ms on a Mac M1.
- Not tried in Safari or on a phone yet.
- Found the day after, reading the code, and not measured on a demo: two crates that touch can have the same color, and are then solved at the same moment, each reading the other while it is written. Nothing counts them. It happens in the last color, shared when none is free, and in any color while the coloring has not settled: on a toy wall of 40 × 15 bricks, colored by our rule from nothing, it took 53 rounds, about 27 steps. To count first, then to decide.

## Sources

- None new.

## Next step

The blow that makes energy, the net with crates, balls and particles where something breaks, or the capsule: the user chooses.
