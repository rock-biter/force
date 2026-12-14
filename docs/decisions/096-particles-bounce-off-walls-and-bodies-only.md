# 096 · Particles bounce off walls and bodies only

*Accepted · December 14, 2026 · The user, on Claude's proposal after the ways to give a bounce were measured on the CPU ([chapter 135](../logbook/135-a-bounce-worked-out-from-before-the-hit.md))*

**Decision:** we will give particles a bounce against walls and rigid bodies, in a pass on speeds as for bodies ([decision 095](./095-bodies-bounce-in-a-pass-on-speeds.md)), and none between two particles, until that is measured in the engine.

## Why

One particle on a floor bounced well in our copy of the step ([restitution-particles.mjs](../topics/restitution-particles.mjs)): about 5% short of its height, 11% with e = 0.2. Between particles the same pass shares a hit of two exactly, but in a pile that had landed it went on firing, hundreds of times in two seconds, with the threshold of twice what gravity adds in a substep. NVIDIA FleX, whose particles ours follow, made the same choice: its header says "particle collisions are always inelastic".

## Not chosen

- **A bounce between particles too, now:** our copy could not judge it. It has no levels ([decision 028](./028-level-strength.md)), and half its piles never rested even with no bounce.
- **No bounce for particles at all:** a particle that stands for a ball should bounce on a floor.

## Consequences

- A particle against a wall needs no search of neighbours: the pass is cheap. Against a body it goes where particles meet bodies.
- Marbles that hit each other do not bounce apart.

## Still open

Whether a pile on a floor stays at rest with this, measured on the GPU. The threshold for particles. How a body that a particle bounces off takes its share.

## Revisit if

A demo needs particles that bounce off each other: then measure a pile in the engine, with levels, at several thresholds.

*How it is built, the pile at rest, the threshold and the body's share: [decision 103](./103-how-particles-bounce.md).*
