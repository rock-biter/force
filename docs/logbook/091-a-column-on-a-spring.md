# 091 · A Column on a Spring

*December 4, 2026 · 3 min read*

**In short:** A tower whose crates start 1 cm apart fell, stopped, and rose again by 17 cm. Each contact went on pushing with the force that had stopped the crates above it. Now a contact whose two points move apart forgets that force: 6 cm.

## The story

**The guess.** [Chapter 090](./090-what-a-step-costs.md) left a bounce: a crate that lands on another should stop. In AVBD, the solver of our crates, a contact remembers its force from one substep to the next. So we guessed: a contact that stopped a crate sends it back with that force, and the cure is to take the speed away, from each crate its share of the speed two touching things part with. The top of the tower rose 16 cm, where it had risen 17.

**One crate does not bounce.** A single crate dropped flat from 2 m rose 0.6 cm. The bounce was not in one impact.

**Reading the tower.** So we printed the 30 crates, step by step: the gap to the crate below and the speed. The column lands from the bottom up, in 16 steps. At step 16 every crate is 1 to 3 mm into the one below, still going down. At step 20 every crate goes up: 0.1 m/s the second, 0.5 the sixth, 0.9 the tenth, 0.7 the top. At step 24 they are 1 to 4 mm apart, in the air. Each contact, to stop the crates above it at 2.4 m/s, had needed some forty times their weight, and kept pushing with it once they had stopped; and each crate rides on the push of every contact below. A column on a spring.

**Forgetting.** Taking speed from pair to pair only passes it along, while the force is still there. So the force must go: a contact whose points were touching and end the substep apart forgets it ([decision 061](../decisions/061-a-contact-that-parts-forgets-its-force.md), proposed). With all of it forgotten at half a millimeter of parting, the tower of 30 rose 3 cm. And a tower of 60 sank by 1.3 m: under more weight a tower breathes more, and its contacts forgot what held it. The measure had to be the contact's own: how far its force could push, force ÷ stiffness. At a fifth of that, no tower rests lower.

| Largest rise of the top | 30 apart | 30 touching | 60 apart | 60 touching |
| --- | --- | --- | --- | --- |
| before | 17 cm | 0.8 cm | 55 cm | 9.2 cm |
| now | 6.3 cm | 0.4 cm | 19 cm | 3.8 cm |

## What we take away

- When a cure does nothing, the cause was another: read the scene number by number.
- A bounce can be many small pushes added up along a column, with no single impact that bounces.
- A force remembered is right while it holds two things together, and wrong once it parts them.
- A threshold in meters fits one weight: measure against what the contact itself holds.

## Open questions

- 6 cm are left in the tower of 30 with crates apart, 19 in the one of 60.
- Crates that tumble off a pile are as many as before: another matter.
- A tower of 120 does not stand, with or without the rule.

## Sources

- None new: the page of the crates, read step by step.

## Next step

Waking a sleeping crate from outside, with the pointer: the first thing a hand does to a pile.
