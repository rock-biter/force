# 087 · Present particles first, and holes for bodies

*Accepted · December 7, 2026 · The user, on the way Claude proposed, to build the second step of [decision 081](./081-a-world-is-filled-then-started.md)*

**Decision:** we will let sets of particles be prepared, enter and leave a world that runs, and bodies leave it, in this way. The particles that are in the world are kept first in its buffers, and those that are not, prepared or gone, after them: the sorting by cells that every step does already ([decision 033](./033-particles-in-order-by-default.md)) puts the absent ones at the end, and every pass of the particles runs over the present ones alone, whose number the page side always knows. A set that enters has its starting places and speeds, as they are when it enters, written into the rows of its names by a small pass, and is marked present; one that leaves is marked absent; the next sort moves them. A body that leaves empties its row, a hole with no size that nothing meets and nothing draws, and the next body that enters fills it. `world.remove(thing)` takes out a set of particles or a body; walls stay ([decision 086](./086-walls-stay-where-they-are.md)).

## Why

Decision 081 asks that room kept empty cost memory and no time. A flag on each absent particle, which every pass reads and skips, is simpler, but every pass still runs a thread for each place there is room for. Kept at the end, absent particles cost nothing in the passes, and a renderer that draws the first `count` particles, as ours do, draws only those present. Particles change rows at every step, so a set is found by its names, numbers that never change ([decision 036](./036-names-and-a-register.md)), not by its rows. Bodies are few, and each keeps its row while it is in: other rows, their contacts and their colors point to it, so a body that leaves becomes a hole rather than a row that moves.

## Not chosen

- **A flag that every pass reads:** empty room would cost time in every pass.
- **Buffers made again when a set enters or leaves:** a stop, and a new buffer for the renderer, at each.
- **Moving the last body into the hole of one that left:** its contacts and its place in the grid would have to move with it, in the same step.

## Consequences

- About fourteen shaders of the particles read how many are present from their params, in place of the length of their buffers; the sorting learns of absent particles.
- `world.particles.count` is how many are present: a renderer draws that many, from the start of the buffer.
- A body hole costs a thread in the passes of the bodies, until a body fills it.

## Still open

Prepared particles that enter many times as copies of one set. Bodies that leave the grid of the particles at once.
