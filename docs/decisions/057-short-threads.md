# 057 · Short threads

*Accepted · December 4, 2026 · The user, on Claude's proposal after timing the pass that solves a crate ([chapter 088](../logbook/088-crates-on-the-gpu.md))*

**Decision:** we will write a pass that is launched many times a step so that each of its threads has little to do in a row: vectors and 3 × 3 matrices in place of arrays walked by loops, and a mark of what exists, such as a bit for each contact, so that a thread reads only that.

## Why

A step of the trial of crates is over a hundred dispatches, launches of a shader, one after the other: 27 of them solve the crates, one color at a time. Each waits for its slowest thread, so what a single thread does in a row is paid at every launch, however few the crates: the step took almost the same with 50 crates as with 1600. Two things made most of it. The system of 6 equations as an array of 42 numbers, solved with loops: about 4 ms a step, and 1.7 ms even on a system with nothing in it. A loop that read the 16 places of each pair's contacts, nearly all empty: about 5 ms. With the system as blocks of 3 × 3 and a bit for each contact that exists, a step with 400 crates in a pile went from 10.3 to 2.8 ms, and the crates behaved the same.

## Not chosen

- **Leaving it:** 10 ms for 400 crates is most of a frame of 16.7 ms, at 60 a second.
- **Solving without choosing the largest number first** (no pivoting): tried, the same time. It was not the cause.

## Consequences

- Solving by blocks needs the inverse of a 3 × 3 matrix twice, with no check for a system that has no answer. None met so far: the crate's mass, and its inertia, how hard it is to turn, keep it solvable.
- Data must say what is in it: a mask or a count next to every list with fixed places.
- A pass launched once a substep, such as the search for neighbours, can afford more.
- The reason is our reading of the times, measured in Chrome on one Mac M1: not checked on other devices, nor against how a GPU runs a thread.

## Revisit if

Timing on other devices, or the GPU's own clock pass by pass ([timestamp queries](../guides/timestamp-queries.md)), show that the length of a thread is not what a launch costs.
