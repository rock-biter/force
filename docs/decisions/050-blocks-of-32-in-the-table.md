# 050 · Blocks of 32 cells in the table

*Accepted, not confirmed in the engine · December 3, 2026 · The user, after reading the rules of chapter 042 against 43 devices ([chapter 082](../logbook/082-forty-three-devices.md)). Not confirmed since December 15, 2026, by the user: built in the engine it was slower ([chapter 143](../logbook/143-ten-oddities.md)), and the engine stays on the hash of [decision 024](./024-cells-in-a-hashed-table.md)*

**Decision:** we will file the cells in the table with the hash that keeps blocks of 32 × 32 × 32 cells together, and scatters the blocks over the slots, in place of the hash that keeps the cells of a row along x together. This supersedes the hash of [decision 024](./024-cells-in-a-hashed-table.md); the rest of it stays.

## Why

On our Mac M1, keeping rows together was the slowest of the hashes that keep anything together ([chapter 042](../logbook/042-no-best-way.md)), and blocks larger than 32 a side gained nothing. On 41 models, the 43 devices of the benchmark and our Mac, a step with 100 000 particles in a layer, against blocks of 32 ([cells-devices-check.mjs](../topics/cells-devices-check.mjs)):

| Hash | Slower on | Level on | Faster on | Median |
| --- | --- | --- | --- | --- |
| rows together, decision 024 | 23 | 12 | 6 | 1.08× |
| blocks of 8 | 27 | 11 | 3 | 1.09× |
| the Z-order curve | 28 | 11 | 2 | 1.06× |
| scattered, Teschner and others | 40 | 0 | 1 | 1.59× |

Rows together lose on Apple GPUs, the largest group, and are level or a little ahead on NVIDIA and Intel. One iPhone 14 Pro (issue 46), whose blocks of 32 take 9.6 ms where an iPhone 14 Pro Max takes 5.1, makes four of the exceptions in this table.

## Not chosen

- **Rows together:** slower or level on 35 of 41.
- **The Z-order curve:** level with blocks of 32 in a scene that fits its cube, but it covers a cube of cells and then repeats: cells 16 m apart shared a slot (chapter 042).
- **Blocks of 64 or more:** nothing gained, and fewer blocks for the table to hold.

## Consequences

- The live pages still run rows together: they move to blocks of 32 in a step of their own, or with the engine.
- Rows together, Z-order and the scattered hash stay on the pages for measuring: `?hash=`.

## Still open

- **In the engine it was slower** (December 15, 2026, [chapter 143](../logbook/143-ten-oddities.md)): built as written here, a step of the demo of a cloth, 9800 particles, took 53% longer on our Mac M1, and that of a heap of 20 000 spread on a floor 30%; a compact heap was level at 100 000 particles and 10% slower at 300 000. A block takes 32 768 slots, as many as the whole table of a world of 16 000 particles, so the blocks of a wide scene land on each other. The user marked this decision as not confirmed in the engine, which stays on the hash of decision 024, until we know why the benchmark and the engine disagree.
- **A block sized by the table** (the same day): the side of a block chosen so that the table holds 8, 64 or 512 blocks, from 2 to 32 cells a side. Milliseconds a step of the engine on our Mac M1, the middle two of four runs of 90 steps, twice over with the same numbers to within 3%:

  | Scene | Rows (024) | Blocks of 32 | 8 blocks | 64 blocks | 512 blocks |
  | --- | --- | --- | --- | --- | --- |
  | a cloth of 70 × 140 particles, hanging | 3.0 | 3.9 | 3.4 | 3.5 | 3.2 |
  | 20 000 particles in one layer, 34 m wide | 2.2 | 2.7 | 2.1 | 2.1 | 2.0 |
  | a heap of 10 000 | 2.4 | 2.0 | 1.8 | 1.8 | 2.0 |
  | a heap of 100 000 | 10.9 | 12.2 | 11.0 | 11.4 | 12.1 |
  | 100 000 particles in one layer, 66 m wide | 6.7 | 11.0 | 10.0 | 9.0 | 9.0 |
  | a heap of 300 000 | 29.6 | 36.0 | 31.9 | 32.8 | 34.6 |

  Sized blocks beat blocks of 32 in every scene, and beat rows only on the two smallest that are not a cloth. On a layer of 100 000, the scene of the benchmark, rows are ahead by a third or more: the opposite of what the benchmark page found on this Mac. Why, we do not know: the page timed its own passes, not a step of the engine as it is now.

- **A hash for each maker of GPU,** read from `adapter.info`, such as rows together on NVIDIA and Intel: on hold until more devices make the choice solid (the user, December 3, 2026). Today 4 NVIDIA and 3 Intel, and 4 of 43 devices give no name.
- **Timing the ways on the device at start-up,** and keeping the faster: set aside for now, a possibility to weigh later.

## Revisit if

A group of GPUs with five devices or more where blocks of 32 lose to another hash.
