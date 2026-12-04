# 058 · Contacts of blocks begin stiff, and give back slowly

*Accepted · December 4, 2026 · The user, on Claude's proposal after they saw towers of crates sink and hop ([chapter 089](../logbook/089-crates-that-hold.md))*

**Decision:** we will start the stiffness of a new contact between blocks, the rigid bodies of [decision 053](./053-rigid-bodies-as-blocks-after-the-particles.md), along its normal, from the mass of the lighter of the two divided by the substep squared, and leave for later 99% of an overlap that was already there when the substep began (α = 0.99), where our particles leave 95%.

## Why

A contact in AVBD, the solver of our blocks, pushes back by its stiffness times the overlap, and learns both its stiffness and its force as it goes ([chapter 084](../logbook/084-a-particle-that-jumps-to-balance.md)). Begun at 1, as in AVBD's demo, it held nothing at first: a tower of 10 crates sank 40 cm before its contacts had stiffened, one of 30 sank 2 m, and crates in a pile went through each other. Mass ÷ substep² is the stiffness that stops the lighter body in one substep. With it the tower of 10 sinks 3 cm, and in a rain of 400 crates no pair ends more than 1 cm into each other, where 3 pairs were deeper than 5 cm. three-avbd does the same ("massPenalty", on by default).

α says how fast an old overlap is pushed out. With 0.99, three-avbd's value, in place of the 0.95 of our particles, fewer crates bounce off a pile, 13 against 22 of 400, and the pile ends more still.

**Corrected the same day** ([chapter 090](../logbook/090-what-a-step-costs.md)). This record said that with 0.95 a tower of 30 hopped 13 cm and with 0.99 it did not. The script that measured the hop was wrong: over a long run it missed a bounce at the start. Measured again, a tower whose crates start 1 cm apart bounces 15 cm with 0.95 and 17 cm with 0.99, and one built touching 1.7 and 0.8 cm: α changes the hop little. What took the hop out of the tower built touching is the rehearsal below.

## Not chosen

- **A start 4 or 16 times stiffer:** towers sink less, but crates bounce: in the trial that compared them, 54 and 160 of 400 ended farther than 8 m from the middle, against 13.
- **A start 4 times softer:** in the same trial the tower of 30 sank 1.2 m, against 53 cm.
- **three-avbd's slower stiffening too** (β, how much stiffness a contact gains for each meter still wrong, 10 000 in place of 1 000 000): 91 crates end far, against 13.
- **One α for particles and blocks:** each has its own value by trial.

## Consequences

- A second set of solver numbers, for blocks: more to tune, and to explain.
- Both depend on the substep and on our units ([decision 049](./049-the-user-sets-the-scale.md)).
- Tried on crates of 11 to 150 kg only: very different masses in one contact are not tried.

## Still open

A tower built with its crates touching still sank 10 cm for a moment, since at the start no contact holds the weight above it. The page now rehearses: 20 steps run before the scene starts, the crates put back after each, the contacts keeping what they learned (the user's idea: treat what is at rest as at rest). Whether the engine should do this itself, and for which bodies. At rest a tower of 30 stays 8 cm lower than its crates are tall.

## Revisit if

Bodies of very different mass sink into each other, or particles and blocks in one scene need the same α.
