# 082 · Forty-Three Devices

*December 3, 2026 · 3 min read*

**In short:** The rules of chapter 042 came from one Mac. We read them again against the 43 devices people ran the benchmark on, and they hold. Three are more nuanced than the Mac said, and two choices follow: blocks of 32 cells in the table, and 4 places per cell possible but not advised.

## The story

**The collection.** The user had set December 1 as the last day for benchmark issues. One came that day, a MacBook M4 Pro: clean, level with the other two M4 Pro, and taken in. That makes 43 devices. The user asked to keep the [bench page](../../examples/bench/index.html) open, for whoever wants to run it: more data later is welcome.

**The check.** [A script](../topics/cells-devices-check.mjs) asks the six questions of the [charts page](../../examples/cells-study/index.html) on every device, and on our Mac. A model sent twice counts once, as the mean of its runs: 41 models. Each question divides two times of the same device. Above 1.05 the rule holds there, below 0.95 it is broken, in between the two ways are level. A step with 100 000 particles:

| Rule of chapter 042 | Holds on | By (median) |
| --- | --- | --- |
| Keep the particles in the order of their cells | 41 of 41 | 2.5×; 1.3× on NVIDIA GPUs |
| A small, full world: the grid | 36 of 41 | the grid a quarter faster |
| A large world: the table | 40 of 41 at 40 m | 2.6×; at 320 m the grid fits on none |
| In the table, blocks of 32 | 40 of 41 against the scattered hash, 23 to 28 against the others | 1.6×, and 1.06 to 1.09× |
| 4 places per cell are out | 41 of 41 | 4.3× slower |
| A step fits in a frame of 16.7 ms | 38 of 41 | the slowest takes 57 ms |

### What surprised us

**Small has to be really small.** With 100 heaps in a world of 20 m the grid and the table are level, 0.98× at the median. On NVIDIA, AMD and Qualcomm GPUs the table already wins there. The grid wins only when the world is full, with about as many cells as particles.

**Our hash was not the worst everywhere.** Keeping the rows of cells together, the hash of [decision 024](../decisions/024-cells-in-a-hashed-table.md), loses to blocks of 32 on Apple GPUs, the largest group, and is level or a little ahead on NVIDIA and Intel. Blocks of 32 are the fastest or level almost everywhere: [decision 050](../decisions/050-blocks-of-32-in-the-table.md).

**With few particles, 4 places win.** With 10 000 particles, 4 places per cell are faster than the best other way on 25 of 41 models, more than twice as fast on NVIDIA. They stay out for what we knew: they lose particles when a cell crowds, and they hold particles of one size only. The user: possible, not advised in general, and maybe handy for other things ([decision 051](../decisions/051-four-places-possible-not-advised.md)).

**Two odd devices.** An iPhone 14 Pro ([#46](https://github.com/rock-biter/force/issues/46)) takes 9.6 ms with blocks of 32, where an iPhone 14 Pro Max takes 5.1: it alone makes four of the exceptions on the hashes. The iPhone 16 Pro whose numbers jumped in [chapter 044](./044-the-first-devices.md) is the only exception at 40 m. Both are kept, and named.

**Thank you** to [davidgarciamunozz](https://github.com/davidgarciamunozz), [giuppidev](https://github.com/giuppidev), [NatchWrong](https://github.com/NatchWrong), [AndreaGiulianini](https://github.com/AndreaGiulianini), [fabiobiondi](https://github.com/fabiobiondi), [stebaia](https://github.com/stebaia), [luigidis](https://github.com/luigidis), [Efrem-Torrisi](https://github.com/Efrem-Torrisi), [Gualtio](https://github.com/Gualtio) and [supahfunk](https://github.com/supahfunk), whose devices came after chapter 044. And again to everyone named there.

### What is proven, and what is not

Measured: one run per device, on particles that stand still, by people we do not know. A clean issue is in the page's format; that does not make its numbers true, and no choice rests on one device. Not measured on the devices: the width of a cell, the slots per particle, scenes that move.

## What we take away

- The rules of one Mac hold on 43 devices: order always, a grid only in a small full world, a table otherwise.
- A ratio on the same device makes a fast phone and a slow card comparable.
- The kind of GPU moves where one way overtakes another: NVIDIA gains least from order and leaves the grid soonest.
- An odd device is named, not removed, and never decides alone.

## Open questions

- The live pages still use rows together: when do they move to blocks of 32?
- What else could 4 places per cell serve?

## Sources

- The issues [#31](https://github.com/rock-biter/force/issues/31) to [#49](https://github.com/rock-biter/force/issues/49), and those before them, read by [scripts/benchmarks.mjs](../../scripts/benchmarks.mjs) into [cells-devices.json](../topics/cells-devices.json).

## Next step

To choose: rigid bodies, or the pages moved to blocks of 32.
