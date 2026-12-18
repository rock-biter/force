---
title: Particles and cells
group: How the engine works
order: 3
---

Before two particles can push each other apart, the engine has to know that they touch. This page
is about how it finds out, fast, for a hundred thousand particles at every
[substep](./a-step.md#substeps), the small slice of a step the engine works in.

## Who touches whom

The plain way checks every pair. 100 000 particles make about 5 billion pairs, at every substep:
far too many. But a particle can only touch the particles right next to it. So the engine cuts
space into a grid of cubes, the *cells*, writes down which particles are in each cell, and lets
every particle look only in its own cell and the cells around it. In 3D that is 3 × 3 × 3 = 27
cells. The name of the technique is a *uniform grid*, or broad phase.

![A 2D grid: a particle reads its own cell and the 8 around it](./figures/cells-around-a-particle.svg)

## A cell a little wider than a particle

Two particles touch when their centers are less than two radii apart. If a cell is at least a
diameter wide, every particle that can touch yours has its center in one of the 27 cells.

The cells are a little wider than that: a diameter of the largest particle, plus half the radius
of the smallest ([decision 034](../decisions/034-no-lists-of-neighbours.md)). For particles of
10 cm, a cell is 25 cm. The margin is there because the cells are filled once, at the start of the
substep, while the particles go on moving: the springs and every round of pushes move them a
little. A particle is looked for in the cell where it was, so it needs room to move before it is
looked for in the wrong cell.

## A table, not a box

A grid that covers the whole world would need a size, and memory for every cell, empty or full.
The engine keeps its cells in a table instead: each cell's three whole coordinates are scrambled
into one number, a *hash*, and the rest of its division by the size of the table says which slot
the cell gets. This is *spatial hashing*. The table has a power of two of slots, at least two for
each particle and at least 1024, and space has no border: a particle can be anywhere
([decision 024](../decisions/024-cells-in-a-hashed-table.md)).

The hash scrambles the y and z of a cell and adds its x, so that the cells of a row along x get
slots next to each other in memory. Another hash, faster in benchmarks where 100 000 particles lie
in a layer ([decision 050](../decisions/050-blocks-of-32-in-the-table.md)), made a step 30% and 53%
longer in two scenes of 10 000 to 20 000 particles spread wide
([chapter 143](../logbook/143-ten-oddities.md)), so the engine does not use it.

Two cells far apart can land in the same slot. That does no harm: a particle of a far cell is too
far to touch, and the distance says so. When two of the 27 cells around a particle share a slot,
which is rare, the slot is read once.

## The address book

Each cell's particles are kept in one list of all the particles, sorted by cell: the *address
book*. Think of a library putting its books on shelves. First it counts the books for each shelf.
Then it works out where each shelf begins: after all the books of the shelves before it. Then
each book goes to its place. This is a *counting sort*, in three steps:

1. **count**: every particle adds 1 to the counter of its cell's slot. Many threads add to the same
   counter at once, so they use an *atomic* addition, one the GPU does whole, so that two at
   once never lose one.
2. **sum**: where each cell's part of the list begins, the sum of the counts of all the cells
   before it, a *prefix sum*. With 3, 1, 0 and 2 particles, the cells begin at rows 0, 3, 4 and
   4. It takes three passes: the cells are cut into blocks of 512, each block is added up, one
   thread walks the blocks, and each block writes where its cells end.
3. **fill**: every particle takes a free row in its cell's part, with an atomic subtraction from
   where the part ends, and writes its number there.

![The address book: count the particles of each cell, sum where each cell begins, fill the rows](./figures/counting-sort.svg)

A cell is then a stretch of rows: where it begins, and how many. The book is made again at every
substep, from the first guess of where each particle will be.

## Particles in the order of their cells

The engine then moves the particles themselves into the order of the book: the particle in row 7
of the book becomes particle 7 ([decision 033](../decisions/033-particles-in-order-by-default.md)).
It copies each particle's position, first guess and level into spare buffers in that order, then
back, in two [passes](./a-step.md#the-passes-in-order) (a pass is one run of a compute shader over
all the particles), since a pass cannot read a buffer while other threads write it. Where the
particles carry properties (their radius, their name, the rope or cloth they are part of), those
move with them, in two more passes. Their speeds do not need to: the end of the substep writes
them again from the positions.

Why move them? The particles of a cell then sit next to each other in memory, and a GPU reads
memory that sits together much faster. On a Mac with an Apple M1, a pile of 100 000 particles took 7.5 ms a
step in order and 12.8 ms without.

The price: a particle's row changes at every substep. For a heap of grains that does not matter
to a renderer: it draws `world.particles.count` spheres from `world.particles.buffer`, as an
`InstancedMesh`, and a pile looks the same whichever grain is where. For a cloth it does: vertex 12
of a `PlaneGeometry` must stay vertex 12.

## Names that never change

So every particle has a *name*: its row when the world started, which then moves with it
([decision 036](../decisions/036-names-and-a-register.md)). The ropes, cloths and soft bodies get
the first names, in the order they were added, then the sets of particles. A *register* says, for
each name, the row that particle is in now. Springs find their ends through it, and so does a
renderer: see [springs](./springs.md).

## Particles that are not in the world

A set of particles that was prepared, or has left, keeps its rows. The address book counts its
particles in one last slot, after every cell, so the sort puts them after every particle that is
in the world, and the passes run over those alone ([decision 087](../decisions/087-present-particles-first.md)).
