# 053 · Rigid bodies as blocks, solved after the particles

*Accepted · December 4, 2026 · The user, after the trial of [chapter 086](../logbook/086-who-moves-whom.md)*

**Decision:** we will hold a rigid body as a block of its own, a position and a turn with a mass and an inertia, not as particles; at each substep everything first moves by its speed and gravity, then our particles push each other and the blocks, each block meeting a particle as a particle of its generalized lightness, its mass split among its contacts; last, AVBD solves the blocks against each other and the ground, putting right at once what the substep made and, with α, slowly only what was already overlapping when the substep began.

## Why

The table of chapter 086, way Brα. A body of particles costs particles by its volume: with particles of 1 cm a crate of 1 m × 40 cm × 1 m is 50 000 of them, our whole budget on an M1, as the user warned; a block is one block at any size. Spheres lock into each other: crates of particles sank 118 mm into each other and did not slide on a slope of 20°, where blocks slid as boxes do. With the blocks last, the ground has the last word in the same substep: a crate under a falling cloth went 6 mm into the floor, 190 mm when the blocks came first. Counting as old only what overlapped at the start of the substep, two crates made 10 cm into each other come out at 0.9 m/s instead of 9.6. Our particles keep the step we have tuned over many chapters.

## Not chosen

- **All AVBD, particles too** (way A, three-avbd): it kept a net tightest, 1.4% against 7.7%, but replaces our particle step, colors every particle (20 colors in a pile), and sank 165 mm under a heavy lid before its contacts stiffened. Neither engine of chapter 085 makes particles touch each other.
- **Blocks first, then the particles** (B, Jolt's order): the particles push a block into the floor after it is solved: 41 mm under grains, 190 mm under a cloth; with α = 0 the crates made inside each other fly out at 9.7 m/s.
- **Blocks last with α = 0** (Br0): the best under loads, 2.7 mm into the floor under grains and 1.9 under a cloth, but it throws old overlaps out at 9.6 m/s.
- **Bodies of particles** (C, FleX), even **pushed out along their shape** (Cs): Cs slides as a box and held the 1000 kg lid best, but costs as many particles as C, and sank deeper under loads, for a cause we have not found. It may come back for small debris, where FleX uses it.

## Consequences

- A second solver in the engine, for blocks only: colors on blocks, a 6 × 6 solve per block, contacts that remember their force, and contacts between shapes (box against box by separating axes, box against sphere).
- The round of pushes must read the blocks, and it already reads 8 storage buffers: by [decision 052](./052-room-to-spare-in-every-shader.md), their data shares a buffer with other data, or the shader is split.
- Each block gathers the pushes of its particles: on a GPU a sum that many threads write, and WGSL can add atomically only integers ([guide](../guides/atomics.md)), or a pass per block over its contacts. Our guess, not tried.
- The grains under a heavy block still shake (57 of 341 under 1000 kg), and our particles throw a deep overlap out at up to 13 m/s, their speed limit.

## Still open

Only crates so far: spheres, cylinders, cones and other shapes, each with its contacts against a block and a particle; joints between bodies, of any kind; friction between blocks and particles; what the block pass costs on a GPU; the shaking under heavy blocks. Other ways for each body, chosen by the user: [decision 054](./054-the-user-chooses-how-each-body-is-solved.md).

## Revisit if

The block pass costs too much on a GPU at the sizes we aim for, or a scene needs many small bodies, where bodies of particles with their distance may cost less.
