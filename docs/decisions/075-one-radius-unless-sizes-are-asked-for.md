# 075 · One radius unless sizes are asked for

*Accepted · December 6, 2026 · The user, after two measures on a heap of 50 000 particles ([chapter 111](../logbook/111-what-the-trials-left.md), [chapter 112](../logbook/112-a-table-that-moved-the-cost.md)) · For worlds with ropes or cloths, changed by [decision 088](./088-ropes-and-cloths-choose-the-shaders-for-sizes.md)*

**Decision:** we will keep two copies of the shaders that push particles apart and work out their levels: one for particles all of one radius, which is the default, and one with a radius for each particle. Who uses the engine says which at the start, before any scene, and only that copy is compiled.

## Why

Particles of different sizes stay in the engine: the user wants them, for what the demos do today and for what comes. The copy with a radius for each particle does the work of both, but on a heap of equal particles it costs 5% more, on a Mac: it reads a buffer more for every neighbour, and moves that buffer along when the particles are put in order. A heap of equal particles is the most common scene, and the one we measure the engine by. The choice comes at the start because the shaders are compiled before the scene is known: chosen later, both copies would be compiled, and one for nothing.

## Not chosen

- **One copy, with a radius for each particle:** half the code to keep in step; 5% on every heap of equal particles.
- **A table of sizes, each particle pointing to a row** (the user's idea): no buffer to move, and the levels cost less; but the pushes read the table for every neighbour and cost 0.2 ms more, so the total was the same as a radius each. Not now: it may come back as a way to say kinds of particles in the API, next to the materials of [decision 055](./055-a-row-for-each-material.md).
- **The engine chooses by itself, from the scene:** nothing to ask, and we built it; but both copies are compiled on every page, two to four shaders that the page never runs. The user chose not to compile what is not needed.

## Consequences

- Two copies of two shaders to change together, each time the push or the levels change.
- The choice and the scene must agree: a scene with sizes on pipelines made for one radius, or the other way round, stops with an error that says what to change.
- Sizes cannot be added to a simulation that started without them: it is made again.
- A scene with one particle of another size pays the 5% on all of them.

## Revisit if

The two copies drift apart, or the cost of a radius each falls under what we can measure; or the API of the particles asks for kinds, and a table says them better.
