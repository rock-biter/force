# 064 · A particle that hardly moved stays where it was

*Accepted · December 5, 2026 · The user, on Claude's proposal, after measuring a pile that never came to rest ([chapter 096](../logbook/096-a-pile-that-never-rests.md))*

**Decision:** we will leave a particle where it was, with no speed, when in a substep it moved less than a part of g × h², the distance gravity alone moves a particle from rest in a substep; the part is µ / √(1 + µ²), from the friction µ, and 0.3 at most.

## Why

A pile of 20 000 particles left alone was still moving after two minutes: 1 particle in 10 went more than 2 cm in a second, the farthest 18 cm, most of it sideways. Twice as many rounds or substeps changed little, and no change to the push took away more than half. The rounds never put a particle back exactly where it was, and what is left over adds up. Macklin and others name the same drift and freeze a particle that moved less than a threshold (2014, §4.5). With it, after 28 seconds 9 particles in 10 moved less than 0.03 cm in a second, against 5 cm. The threshold is not a length chosen by hand: a particle that moved less than gravity alone would move it is held by something, at any size and any number of substeps. And it follows the friction: µ / √(1 + µ²) is the sine of the steepest slope that friction holds, so what friction would let slide still slides, and with no friction nothing is frozen: a liquid stays a liquid.

## Not chosen

- **A threshold as a speed, or a length:** it would have to change with the size of the particles and with the substeps.
- **Half of g × h², whatever the friction:** a particle with no friction on a slope under 30° would not slide.
- **A count of calm steps before sleeping,** as the crates have ([060](./060-what-is-at-rest-sleeps.md)): what a particle is must follow it when the particles are put in the order of their cells, and the shader that moves them already holds 8 buffers. And nothing here needs waking: a particle pushed far enough simply moves.
- **Curing the cause:** not found in one place; more rounds do not do it.

## Consequences

- Nothing moves slower than the threshold: 2.3 cm/s with µ = 0.3 and 2 substeps. A cloth that settles slowly may look stuck: the panel has a switch, `rest`.
- A pile keeps its shape, where it used to level out slowly.
- With more than 0.3 the block the particles start in, stacked exactly one over the other, stood as a block: hence the limit.
- It saves no time: a particle that stays still does all its work.

## Still open

Not doing the work of a particle that stays: a real sleep, for the cost. Whether cloths and ropes should have it. Why the pile wanders, and where the particles that still jump at 80 cm/s come from.

## Revisit if

A cloth looks stuck, something that should creep does not, or the cause of the wandering is found.
