# 101 · Materials for particles

*Accepted · December 14, 2026 · The user, on Claude's proposal before the first step of materials for particles, ropes and cloths ([chapter 138](../logbook/138-sand-and-silk.md)). Changes what [055](./055-a-row-for-each-material.md) said of the fourth property of a particle*

**Decision:** a set of particles, a rope, a cloth and a soft body will take a `material`, one of the world's 32 ([decision 100](./100-thirty-two-materials-and-how-they-are-given.md)). The number of a particle's material is the last of its four properties, the same number that says whether it is in the world: 0 or more, it is in and the number is its material; less than 0, it is out, and its material is −w − 1. The particles of a world have a material of their own, `world.particles.material`, for what is given none. Only the rounds that already read the properties of each particle read its material: a world of loose particles of one size moves to them when a set has a material.

## Why

**One number for two things,** because decision 055 kept the fourth property for the material, and since decision 087 the same number says that a particle waits out of the world, 0 in and 1 out. A fifth property would be four more numbers for each particle, 16 MB for a million. A particle out of the world still has a material, to have it when it comes in: −w − 1 turns the one into the other both ways, and "in" is one comparison, as before.

**A material of the particles' own,** because the particles already had a friction of their own, `particles: { friction }`, apart from the world's. It becomes the friction of that material, and stays what a scene with no material gets.

**Only who uses it pays.** The round of pushes for loose particles of one size reads nothing for each neighbour but where it is. Worlds with ropes, cloths or sizes run on rounds that read the neighbour's properties already ([decision 088](./088-ropes-and-cloths-choose-the-shaders-for-sizes.md)).

## Not chosen

- **A material for each rope or cloth, found by its number,** the third property: loose particles have no such number, and two sets of them could not differ.
- **The material in the rounds for one size too:** one more buffer read for every neighbour of every particle, at every round, for scenes that have one material.

## Consequences

- Against a wall or the ground, a particle's friction is that of the two materials, no longer the particles' own. With the defaults, 0.5 and 0.5, nothing changes; particles of 0.3 on a ground of 0.5 go from 0.3 to 0.39.
- A heap comes to rest by the friction of its own material (decision 064), not by one for all.
- On a heap of 65 536 particles a step of the rounds with properties went from 9.0 to 9.6 ms, 6%. Not the read of the table: a friction that differs at each contact, in place of one number for all. A world of loose particles that moves to those rounds for a material goes from 8.5 to 9.6 ms.
- A renderer that read the fourth property as 0 or 1 must read "less than 0" for a particle that is out.
- Three shaders of the particles that come and go changed: `comings`, `book-count`, `book-fill`.

## Still open

A particle against a rigid body: still the friction of the particles' own material. The bounce of particles ([decision 096](./096-particles-bounce-off-walls-and-bodies-only.md)). A cloth on a floor slides as with half its friction, and the rule of rest can hold one that should slide: so before this decision too, and not understood.

## Revisit if

The 6% matters for cloths, or a scene of loose particles of several materials is too slow on the rounds with properties.

*A particle against a rigid body: [decision 102](./102-a-particle-and-a-body-by-their-two-materials.md).*

*The bounce of particles: [decision 103](./103-how-particles-bounce.md).*
