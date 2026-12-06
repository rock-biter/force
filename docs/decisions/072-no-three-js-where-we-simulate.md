# 072 · No three.js where we simulate

*Accepted · December 6, 2026 · The user, while the particles were moved into the package ([chapter 108](../logbook/108-the-particles-move-in.md))*

**Decision:** we will keep the part of the package that simulates free of three.js: it takes and gives plain numbers, arrays and GPU buffers, and whatever needs three.js stays with who draws.

## Why

FORCE gives its buffers to who draws ([decision 012](./012-rendering-reads-the-buffers.md)), and who draws may use three.js, another library or none. A package that imports three.js makes everyone install it, in a version we choose. What the simulation needed from it was little: a matrix applied to the starting places, and a quaternion applied to six normals.

## Not chosen

- **three.js as a peer dependency:** the user's version would be theirs, but the engine would still not run without it.
- **Types of three.js only, in the signatures:** no code at run time, but who has no three.js could not compile.

## Consequences

- The package's API speaks in tuples: a place is `[x, y, z]`, a turn `[x, y, z, w]`, as in the table of bodies ([decision 070](./070-a-body-as-who-uses-the-engine-says-it.md)).
- Who uses three.js writes `quaternion.toArray()` and `position.toArray()` at the border.
- The little vector arithmetic the simulation needs is ours to write and to test.
- The examples go on using three.js to draw.

## Still open

Helpers for who draws with three.js, a mesh for the bodies or the particles: whether they are a second package, or stay examples.

## Revisit if

The simulation comes to need so much vector arithmetic that writing it ourselves costs more than a small library.
