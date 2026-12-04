# 059 · Blocks are solved three times in each of three substeps

*Accepted · December 4, 2026 · The user, on Claude's proposal after a trial of six ways to cut a step, on the page of the crates*

**Decision:** we will solve the blocks, the rigid bodies of [decision 053](./053-rigid-bodies-as-blocks-after-the-particles.md), 3 times over in each of the 3 substeps of a step, and look for less cost elsewhere.

## Why

A step can be cut into substeps, each solved a few times over, or solved more times as a whole, as three-avbd does: 4 times in its benchmarks, 10 by default. Fewer solves cost less, and solving is most of a step: 26 ms of 36 for a pile of 20 000 crates at rest. We tried six ways on the same scenes. A tower of 30 crates built touching, and one with its crates 1 cm apart: how far the top comes back up after sinking, a hop the user does not want to see. A rain of 400 crates: how many end farther than 8 m from the middle, and the time of a step with 4000 and 20 000.

| Substeps × solves | hop, touching | hop, apart | crates far | ms a step, 4000 / 20 000 |
| --- | --- | --- | --- | --- |
| 3 × 3 | 0.8 cm | 17 cm | 29 | 8.4 / 38.5 |
| 3 × 2 | 3.0 cm | 32 cm | 35 | 6.7 / 32.4 |
| 2 × 3 | 3.2 cm | 27 cm | 12 | 6.2 / 30.6 |
| 1 × 4 | 16 cm | 38 cm | 5 | 5.0 / 23.8 |
| 1 × 6 | 5.3 cm | 21 cm | 3 | 6.3 / 28.2 |
| 1 × 10 | 1.2 cm | 10 cm | 9 | 7.7 / 36.2 |

3 × 3 hops least with the tower built touching; with crates apart every cut hops, 1 × 10 least. In all six, a pile at rest has no pair of crates more than 1 cm into each other. And 3 substeps are those of our particles ([decision 043](./043-three-substeps-for-cloths.md)): decision 053 solves the blocks inside each substep, after the particles, and stays as it is.

**Corrected the same day** ([chapter 090](../logbook/090-what-a-step-costs.md)). The table first gave 3 × 3 no hop in either tower, and 1 × 10 none in the tower built touching: the script that measured the hop missed a bounce at the start of a long run. The numbers above are measured again. 3 × 3 is no longer alone without a hop: against 1 × 10 it costs the same, is a little better with crates touching and worse with crates apart, and keeps the blocks inside the substeps of the particles. The user chose with the first table, and confirmed 3 × 3 with these numbers.

## Not chosen

- **One step solved 4 times:** 38% less time, and both towers hop.
- **One step solved 10 times:** the cost of 3 × 3, a hop of 10 cm against 17 with crates apart and 1.2 against 0.8 cm with crates touching, and the blocks no longer inside the substeps of the particles.
- **2 × 3 or 3 × 2:** a fifth less time, and the tower with crates apart hops by 27 to 32 cm.

## Consequences

- 9 solves a step, with what each contact learns after every one: the cost to bring down by other means, first by not solving what is at rest.
- A step solved as a whole throws fewer crates off a pile, 3 to 9 against 29. That number moved from 15 to 29 between runs of 3 × 3: a tendency, and one more reason to look for a rule for bounce.
- The numbers of the solver ([decision 058](./058-contacts-of-blocks-begin-stiff.md)) were tuned at 3 substeps: other cuts were tried with the same numbers, not each with its best.

## Still open

Fast impacts and bodies of very different mass, not tried in any of the six.

## Revisit if

Particles and blocks together need another cut, or solving what is at rest no longer costs and a cheaper cut would change little.
