# 061 · A contact that parts forgets its force

*Accepted · December 4, 2026 · The user, on Claude's proposal after a tower of crates that start 1 cm apart was found to bounce 17 cm ([chapter 091](../logbook/091-a-column-on-a-spring.md))*

**Decision:** at the end of each substep, a contact between blocks whose two points were touching when the substep began and have moved apart along the normal will forget the force it remembers: all of it if they parted by a fifth of how far that force could push them, force ÷ stiffness, a share of it if by less.

## Why

A contact in AVBD remembers the force it needed, from substep to substep ([decision 058](./058-contacts-of-blocks-begin-stiff.md)). When a column of crates lands, each contact needs for a moment the force that stops every crate above it, some forty times their weight at 2.4 m/s, and goes on pushing with it once they have stopped. Read crate by crate in a tower of 30: four steps after the column stops, every crate moves up, from 0.1 m/s near the floor to 0.9 a third of the way up and 0.7 at the top, each contact adding its push to those below, like a spring let go. The top rose 17 cm, and 55 cm in a tower of 60. A contact that pushes two things apart no longer needs the force that held them together: the parting itself says so.

| Largest rise of the top | 30 apart | 30 touching | 60 apart | 60 touching |
| --- | --- | --- | --- | --- |
| before | 17 cm | 0.8 cm | 55 cm | 9.2 cm |
| with the rule | 6.3 cm | 0.4 cm | 19 cm | 3.8 cm |

No tower rests lower with it, and piles are as they were: in a rain of 400 crates no pair ends more than 1 cm into another.

## Not chosen

- **Taking the speed away,** from each crate its share of the speed two touching things part with: the top rose 16 cm in place of 17. The force is still there and pushes again, and from pair to pair the speed is only passed along.
- **A fixed distance:** forgetting all at 0.5 mm of parting stopped the tower of 30 best, 3 cm, and let one of 60 sink by 1.3 m; at 1 mm one of 120 sank by 3 m. A heavy tower breathes more than a light one.
- **A smaller share,** a tenth: every tower rests lower, by 8 cm the one of 30, 20 cm the one of 60.
- **The cap of [decision 056](./056-a-cap-on-the-force-a-contact-remembers.md):** it cut the force whether or not it was needed, and towers sank.

## Consequences

- One more write for each contact a crate keeps, at every substep, in the pass that works out speeds.
- A single crate dropped on the floor bounced 0.6 cm before and does now: the rule is for what lands on what can give.
- It is our own rule, not from a paper, tried on towers and piles of crates only.

## Still open

A tower of 30 with crates apart still rises 6 cm. Crates that tumble off a pile, 15 to 26 of 400 farther than 8 m from the middle, are not what this rule is about: they are as many as before. A tower of 120 does not stand, with or without it.

## Revisit if

Something that should spring back, a body thrown up by another, is held down, or stacks under a load tremble.
