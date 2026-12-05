# 063 · Friction between a particle and a block

*Accepted · December 5, 2026 · The user, on Claude's proposal, after the trial on a slab at 20° ([chapter 094](../logbook/094-grains-that-stay-on-a-slope.md)). Settles a point left open by [053](./053-rigid-bodies-as-blocks-after-the-particles.md)*

**Decision:** we will give a particle and a block that touch the friction two particles have ([decision 020](./020-friction-after-the-pushes.md)): the contact takes back the slide of the particle over the point of the block it touches, which moves and turns with the block, up to µ × their overlap, and the two share it by lightness, in the pass where they push each other apart.

## Why

Without it a grain slides on a crate as on ice. The rule is the one the particles already follow, so a heap behaves the same on a crate as on other grains, and it costs no pass and no buffer: the pass where a particle meets a crate already has the crate's speed and spin and where the particle was when the substep began. On a slab at 20°, where what stays needs µ above 0.36, no grain stayed with 0.3 and 120 did with 0.45.

## Not chosen

- **Friction as a rule of AVBD,** as between two blocks: the particles are not in that solver (decision 053).
- **On speeds, after the substep:** our particles have no step on speeds; decision 020 chose positions for them.

## Consequences

- A block is dragged and turned by the particles that rub on it, through the same sums as their pushes.
- µ is for now that of the particles, one for the whole scene.

## Still open

Which µ a pair gets when particle and block have different ones: the mixing of [decision 055](./055-a-row-for-each-material.md). A block sliding on particles is not measured yet. The user, accepting, said friction is to be taken up again, above all for particles: they do not roll, and a particle that stands for a ball should roll down a slope. To study.

## Revisit if

A crate on a slope of grains creeps or sticks where it should not, or the materials table brings a friction for each body.
