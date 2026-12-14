# 103 · How particles bounce off walls and bodies

*Accepted · December 14, 2026 · The user, on Claude's proposal, after measuring it on the GPU ([chapter 140](../logbook/140-a-marble-on-a-floor.md)). Settles the points [096](./096-particles-bounce-off-walls-and-bodies-only.md) left open*

**Decision:** we will give a particle its bounce where its speed is worked out. Off a wall or the ground, in the pass that ends a substep: one that would have gone into the wall leaves with the speed it met it with, turned around, times the bounce of the two materials. Off a rigid body, in the pass where the two push each other, which has no speeds: the particle is put where its new speed would have taken it from where the substep began, the body gets back what the particle got, and a mark tells the last pass where the particle really is. The threshold is that of bodies ([decision 099](./099-a-bounce-only-if-it-parts-fast-enough.md)).

## Why

**No pass and no buffer more.** The speed of a particle is how far it moved in a substep, so a bounce can be said as a position. The pass where particles meet bodies reads 7 storage buffers of 8 ([decision 102](./102-a-particle-and-a-body-by-their-two-materials.md)): the speeds would be the eighth.

**The mark,** because a particle put where its speed is read from is not where it is: one dropped from 1 m on a slab came back 3 cm too high, 0.668 m for 0.640. The pass writes how much of the substep had gone by when it hit, in the place of the particle's lightness, which the last pass does not read from there; that pass then puts the particle where it went. Then 0.623 m, as off the floor.

**The rules of bodies** ([decision 095](./095-bodies-bounce-in-a-pass-on-speeds.md)): the speed of meeting counts what gravity adds over the gap there was; friction takes at most µ times what the bounce gave; a bounce counts only if what it gives is over the threshold, twice what gravity adds in a substep.

## Not chosen

- **A pass of its own on speeds, as for bodies:** one more pass at each substep, and the contacts of a particle with bodies are not kept anywhere.
- **The speeds as an eighth buffer where particles meet bodies:** no room left in that shader for anything after.

## Consequences

- One particle from 1 m comes back to 0.614 m with e 0.8 for 0.640, and to 0.083 with 0.3 for 0.090, off a floor; 0.623 and 0.086 off a fixed body. A particle and a ball that floats leave as two balls do, to the millimeter a second.
- A heap of 2048 grains rests with a bounce of 0.5 and of 1: none moved 1 mm in a second, 8 and 16 s after it fell. It ends lower and wider, having bounced when it landed.
- No cost we can see: 8.30 against 8.31 ms a step on 65 536 particles, with or without a bounce.
- By the default rule the larger bounce of the two counts: sand bounces off a floor or a body of rubber, having no bounce itself. `world.pair` says otherwise for a pair.
- A particle of a cloth with a thickness does not bounce off a body: it meets it along the cloth's normal, another way.
- Against a body the speed of meeting is read from where the rounds of pushes left the particle: in a pile, what its neighbours left it.

## Still open

Two particles do not bounce off each other (decision 096). Particles of ropes and cloths bounce off walls as loose ones: not measured.
