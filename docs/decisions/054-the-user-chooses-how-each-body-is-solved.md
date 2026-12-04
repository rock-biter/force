# 054 · The user chooses how each body is solved

*Accepted · December 4, 2026 · The user, after asking whether each body could be solved its own way, on [decision 053](./053-rigid-bodies-as-blocks-after-the-particles.md) ([chapter 086](../logbook/086-who-moves-whom.md))*

**Decision:** we will let the user of the engine choose, for each body, how it is solved: a rigid body as a block (the default of decision 053), as particles pushed out along its shape by its distance function, or as particles alone; a cloth in the pass of the particles (the default) or in the pass of the blocks, with AVBD. Every choice lives in the two passes of decision 053, and to the pass of the particles anything AVBD solves is a block of its own lightness.

## Why

No way won every scene of chapter 086. A net held by its corners under a crate stretched 1.4% in AVBD and 7.7% in our pass. A lid of 1000 kg on sand sank 2.3 mm, with no grain shaking, as particles pushed out along its box, and 8.4 mm, with 57 grains shaking, as a block. Small debris may cost less as a few particles than as blocks with their contacts, as in FleX. A group of plain particles is the cheapest body there is, where its locking does not matter. The user knows the scene: as with the scale ([decision 049](./049-the-user-sets-the-scale.md)), the engine gives a cheap default and lets them choose.

## Not chosen

- **One way for everything:** each lost somewhere in the table.
- **The engine choosing by itself,** by mass, size or what a body touches: we have no such rules yet. They may come later, as a helper.

## Consequences

- Contacts of four kinds only: sphere against sphere, sphere against a shape's distance, sphere against an AVBD element by its lightness, AVBD against AVBD.
- A choice a scene does not use costs almost nothing: its dispatches do not run, or run empty. One it uses costs its own work: a cloth of 8 colors in AVBD, with 3 substeps of 3 iterations, is 72 more dispatches a step, about 0.15 ms to launch them at the 2 µs of [chapter 020](../logbook/020-a-cheap-launch.md), our guess, plus the work. Bodies of particles add two dispatches per round of pushes, for shape matching.
- Each particle must say what it is: its kind can go in the fourth number of its properties, still free ([decision 032](./032-a-buffer-of-particle-properties.md)). Settled otherwise by [decision 055](./055-a-row-for-each-material.md): the fourth number is a row of a table, and the kind is in the row. Blocks, shapes and AVBD's contacts need buffers of their own, and the round of pushes, already at 8, must share or split ([decision 052](./052-room-to-spare-in-every-shader.md)).
- Particles stay in the order of their cells, not of their kinds: a thread may meet neighbours of several kinds and take different branches, and threads that branch apart wait for each other.
- More code, and every combination to test.
- Built one kind at a time: blocks and particles first (decision 053), then cloths in AVBD, then bodies of particles, each measured on a GPU before the next.

## Still open

Shapes: only crates so far; spheres, cylinders, cones, convex shapes and meshes, each with its distance and its contacts. Joints between bodies, of any kind and between any two choices. How a user picks, and the defaults.

## Revisit if

The branches or the shared buffers measurably slow a scene that uses only the defaults, or a choice is never taken.
