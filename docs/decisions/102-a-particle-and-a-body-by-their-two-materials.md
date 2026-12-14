# 102 · A particle and a body, by their two materials

*Accepted · December 14, 2026 · The user, on Claude's proposal, after measuring it on the GPU ([chapter 139](../logbook/139-sand-on-a-crate.md)). Settles a point [101](./101-materials-for-particles.md) left open, and changes which µ [063](./063-friction-between-a-particle-and-a-block.md) reads*

**Decision:** we will take the friction between a particle and a rigid body from the table of pairs of materials ([decision 100](./100-thirty-two-materials-and-how-they-are-given.md)): the row of the particle's material and the row of the body's. The pass where the two meet reads the particle's material from the last of its properties where particles have one each, and one number for all where they do not.

## Why

**One table for every contact.** Two bodies, a body and a wall, two particles, and a particle and a wall already read their µ there. A particle on a body was the last contact with a µ of its own, the particles', whatever the body was made of: sand slid the same on a crate of rubber and on one of ice.

**The rule of the friction does not change** (decision 063): how much of its slide the contact takes back, and how the two share it. Only the number.

**One number for all where it is enough.** A world of loose particles of one size keeps no material for each particle ([decision 101](./101-materials-for-particles.md)). There the pass is told the row of the particles' own material, and does not read the properties.

## Not chosen

- **µ worked out in the pass from two frictions:** it would be the rule of the mix written a second time, in a shader, and `world.pair` and a `mix` of the user's would not reach it.
- **A table of its own for particles against bodies:** 16 KiB more, to hold numbers the world's table already has.

## Consequences

- The pass now reads 7 storage buffers of the 8 a shader may ([decision 052](./052-room-to-spare-in-every-shader.md)): one is left.
- A step costs the same: 9.05 against 9.11 ms on 65 536 particles that bury 49 crates.
- With the defaults nothing changes: particles and bodies are both of 0.5. A world of particles of 0.3 and bodies of 0.8 goes from 0.3 between them to 0.49.
- The old pages that build the passes by hand give no table: there it stays one µ for all.

## Still open

A crate that slides on particles stops about 30% sooner than its µ asks. So before this decision too: seen now, not understood. The bounce of particles ([decision 096](./096-particles-bounce-off-walls-and-bodies-only.md)).
