# 073 · A soft landing, as an option

*Accepted · December 6, 2026 · The user, while the shader of the bodies was cleaned of its trials ([chapter 109](../logbook/109-one-hand.md))*

**Decision:** we will keep the soft landing in the engine as an option, off unless asked for: with it, what the particles push a rigid body by stops the body, and does not send it back.

## Why

A rigid body that lands on particles is pushed out of them, and the push becomes speed. In the trials of December 5, a crate that fell on a taut net of particles came back up at 3 m/s, and spun faster each time. The soft landing lets the push become speed only as far as it stops the body going into the particles: the same crate came to rest, and of 8 crates dropped on a net 6 or 7 stayed on it, where 1 did before. It began as a trial with a switch in the address, and three demos of a net that holds crates use it. Cleaning the shader, every trial had to go or become a part of the engine.

## Not chosen

- **Taking it out:** the three demos of the net with crates would bounce again.
- **Always on:** a crate thrown on a heap of loose particles should be sent back by them; nobody measured what the soft landing does there.

## Consequences

- `softLanding` is an option of the bodies' passes, and can be switched while the simulation runs.
- It is one number for the whole world, not for each body or each pair.
- It stays a way around a limit, not a model of a material.

## Still open

With 20 crates on the net, 12 to 15 still leave it. Whether it should be said for each body, or for each cloth. How it sits with the bounce of a body, which has no number yet.

## Revisit if

Bodies get a number for how much they bounce, or cloths hold crates without it.
