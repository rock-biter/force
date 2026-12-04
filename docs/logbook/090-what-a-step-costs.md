# 090 · What a Step Costs

*December 4, 2026 · 5 min read*

**In short:** The crates of chapter 089 held, and cost: 20 000 of them 44 ms a step. A clock on every pass showed where the time went, twice not where we had guessed. Contacts in 64 bytes, nothing found again for what did not move, and sleep for what is at rest: a pile of 20 000 at rest now costs 5 ms. And one of our measures was wrong.

## The story

**Guessing.** With 20 places for neighbours a crate could need 21 colors, the groups solved one after the other, all launched whether crates had them or not. So: ten colors, the last shared by a crate that finds none free; and for each crate, once a step, a short list of the sets of contacts it is really part of. Neither changed the time. We stopped guessing.

**A clock on every pass.** The page got a profile: one step where every launch is a pass of its own, and the GPU writes when it begins and ends ([guide](../guides/timestamp-queries.md)). For 20 000 crates in a pile: solving 20 ms, finding the contacts 11, finding the neighbours 7, what contacts learn 7. Solving, worked out for each contact it visits, was about 8 ns on our Mac M1, where three-avbd's own times come to 2.4 ns on an M1 Pro, twice the GPU: not far. What a pass does there is read contacts, so we made a contact smaller, 64 bytes for 112: only its two points, as each crate sees them, and the arms worked out when needed. A tenth to a fifth less time.

**What did not move.** Finding neighbours and contacts ran once a step and cost as much as solving twice. three-avbd keeps the contacts of a pair that moved less than 2 mm. We did the same, and for neighbours too: a pass marks the crates that moved 2 mm since their contacts were found; a pair that did not keeps them, and a crate that did not skips the cells of the grid where nothing moved. A pile of 20 000 at rest: contacts from 10.9 to 3.4 ms, neighbours from 7.7 to 3.0.

**How to cut a step.** Solving stayed: 9 times a step, 3 in each of 3 substeps. three-avbd solves a whole step 4 times in its benchmarks, 10 by default. We tried six cuts on the same towers and piles. The cheapest, 1 × 4, was 38% cheaper and made towers hop; 1 × 10 cost what 3 × 3 costs. The user kept 3 × 3 ([decision 059](../decisions/059-blocks-are-solved-three-times-in-each-substep.md)), which also keeps the crates inside the substeps of the particles.

**A measure that lied.** Then, trying sleep, a tower of 10 hopped 1.7 cm where our script had always said 0. The script took the lowest the top had been and how far it rose after: over a long run the lowest comes at the very end, as the tower slowly sinks, and a bounce at the start is not after it. Measured as the largest rise from any earlier low, a tower of 30 whose crates start 1 cm apart bounces 17 cm, in every version since chapter 089, where we had written "no hop". α, the number we believed had removed it, changes it little. The tower built touching is right, 0.8 cm, and that was the rehearsal. We corrected chapter 089 and decisions 058 and 059, where the table of cuts had 3 × 3 alone without a hop: it is not.

**Sleep.** What is at rest needs no solving. A crate calm for 45 steps sleeps: it stays put, and is to its neighbours like the ground. First rule: only if everything it touches, through any number of crates, is calm. A pile of 400 slept; one of 20 000 never, since 1 crate in 100 still crept at a few cm/s. Second rule: a crate that creeps keeps awake the crates next to it, one that really moves those within 7 neighbours ([decision 060](../decisions/060-what-is-at-rest-sleeps.md), proposed). The pile of 20 000 is asleep in 15 s and costs 5 ms a step on the GPU.

| 15 s of a rain of crates, ms a step | 400 | 4000 | 20 000 |
| --- | --- | --- | --- |
| chapter 089 | 3.9 | 9.5 | 44 |
| contacts in 64 bytes, ten colors | 3.1 | 8.2 | 39 |
| what did not move is not found again | 3.2 | 7.6 | 36 |
| sleep | 1.7 | 4 to 6 | 20 to 23 |

## What we take away

- Time each pass before changing one: two changes that had to help did nothing.
- When a step is mostly reading, make what is read smaller.
- What did not move needs nothing found again, and what is at rest needs nothing solved.
- A rule for a small pile may never fire in a large one.
- A measure can be wrong: look at the curve it sums up before trusting a 0.

## Open questions

- The tower whose crates start apart bounces 17 cm: a rule for bounce is still missing.
- Times moved by up to a third between two runs of the same code on our Mac, late in a long session: the table is from runs taken in turn, and small gains are within that.
- While crates fall, a step costs what it did: all of them move.
- Blocks asleep and our particles. Safari and a phone, not tried.

## Sources

- [three-avbd](https://github.com/sbobyn/three-avbd), read by an agent that cited file and line: keeping the contacts of a pair that did not move (src/avbd3d/gpu/wgsl-collision.ts), sleep by islands (docs/SLEEPING_AND_DISPATCH_DESIGN.md), its times (docs/data/bench3d).

## Next step

A rule for bounce: a crate that lands on another should stop, not come back up.
