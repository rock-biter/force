# 060 · What is at rest sleeps

*Accepted · December 4, 2026 · The user, on Claude's proposal after timing a pile at rest on the page of the crates ([chapter 090](../logbook/090-what-a-step-costs.md))*

**Decision:** we will stop solving a block that has been calm for 45 steps, slower than 3 cm/s at its center and at its corners, while no block that is not at rest is near it: within 7 neighbours of one that moves faster than 30 cm/s, or next to one that only creeps. A block asleep stays where it is and is to its neighbours something that does not move; it wakes when one of them stirs.

## Why

A pile at rest is most of a scene, and solving it is most of a step: 26 ms of 36 for 20 000 crates ([decision 059](./059-blocks-are-solved-three-times-in-each-substep.md) keeps 9 solves a step). Asleep, the same pile costs 5 ms a step on the GPU, nearly all of it copying contacts that did not change. Over 15 s of a rain of 20 000 crates, falling and settling, a step went from 37 to 50 ms down to 20 to 23.

The rule had to be tried twice. First a crate slept only when everything it was in touch with, through any number of others, was calm: a pile of 400 slept, one of 20 000 never did, since 1 crate in 100 was still creeping somewhere at a few cm/s and kept all of them awake. So a crate that creeps keeps awake only the crates next to it, and one that really moves is felt 7 neighbours away, 7 farther at each step: a tower of 30 hit at its foot is all awake in 5 steps.

## Not chosen

- **No sleep,** as three-avbd by default: see the cost above.
- **Sleeping by islands,** all the bodies joined by contacts asleep or awake together, as engines on the CPU do and three-avbd offers: on a GPU it asks for a way to label islands, and one creeping crate keeps a large pile awake.
- **Launching the passes only for the crates awake:** the threads of crates asleep stop at once, and that was enough. An indirect dispatch for each pass cost more than it saved below 8000 crates ([chapter 089](../logbook/089-crates-that-hold.md)).

## Consequences

- A pile stops for good where it was creeping: after 15 s, 4000 crates overlap less in all than without sleep, and the few crates still tumbling down the pile are gone. What is at rest for the eye is at rest.
- Three more numbers that depend on our units: 3 cm/s, 30 cm/s, 45 steps ([decision 049](./049-the-user-sets-the-scale.md)).
- Something that moves a sleeping block from outside must wake it. The ball under the pointer does: a block it touches, or is within 10 cm of, counts as moving for real ([chapter 092](../logbook/092-a-hand-on-the-pile.md)). A particle does not yet.
- A wake travels 7 crates a step: a very tall tower that loses its foot starts to fall a few steps late at its top. Not seen in what we tried.

## Still open

Blocks asleep and our particles: who wakes whom. Whether contacts of a block asleep should be copied at all, or kept where they are.

## Revisit if

Something visibly hangs in the air or starts late, or a pile that should creep, such as sand under a load, freezes.
