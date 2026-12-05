# 062 · A particle that moves wakes a crate

*Accepted · December 5, 2026 · The user, on Claude's proposal, after seeing a crate asleep stay in the air when the grains under it left ([chapter 093](../logbook/093-grains-and-crates.md)). Adds to [060](./060-what-is-at-rest-sleeps.md)*

**Decision:** we will count a block as not calm in a step where a particle that touches it moved faster than 10 cm/s in a substep, and as one that moves for real, which wakes the blocks around it, when that particle moved faster than 50 cm/s.

## Why

By decision 060 a block asleep wakes only when a block near it stirs. Particles are not blocks: a crate asleep on a heap stayed where it was when the heap was swept away, and one hit by grains did not wake. A particle that leaves is, a moment before, a particle that moves while it still touches the crate: so the one rule covers both the support that goes and the hit that comes. It costs no pass: the particle already visits the crates it touches to count them, and writes the flag with the largest of what the others wrote. With the ball sweeping a heap under 60 crates for 25 s, no crate was left in the air in 3 runs; before, 2 in one run of two.

## Not chosen

- **Any touching particle keeps a crate awake:** a crate on a heap would never sleep.
- **The crate checks what is under it when asleep:** a new pass over what sleeps, which is what sleeping saves.
- **Waking by the size of the push:** a heap at rest pushes a crate hard, by its weight, and wakes nothing; one grain leaving pushes little.

## Consequences

- Fewer crates sleep among particles: about half of 60 on a heap, against 47 to 57 before.
- A crate on particles that never quite rest never sleeps: one was still at 0.16 m/s after 20 s.
- The two speeds are in meters a second, turned into a distance for each substep.

## Still open

The two speeds are absolute, and the user, accepting, asked that thresholds like these follow the sizes of particles and crates, as the speed limit does: to define, here and for the thresholds of decision 060. A sleep for the particles themselves, which the user asked for: then a particle asleep must wake with the crate on it.

## Revisit if

Particles get a sleep of their own, or scenes with crates on particles cost too much because none sleeps.
