# 056 · A cap on the force a contact remembers

*Withdrawn · December 4, 2026 · Proposed by Claude after crates flew out of a pile in the first trial of rigid crates on a GPU ([chapter 088](../logbook/088-crates-on-the-gpu.md)), widened from 1 mm to 1 cm, then taken out the same day by the user, on Claude's advice ([chapter 089](../logbook/089-crates-that-hold.md)). Never accepted: kept as history*

**Why it was withdrawn:** once contacts begin stiff ([decision 058](./058-contacts-of-blocks-begin-stiff.md)) nothing is thrown away without the cap. Measured with and without it, on the page as it was: towers of 30 stand the same, 2 cm taller without; in a rain of 400 crates no pair ends more than 1 cm into another either way; without it 21 to 24 crates end farther than 8 m from the middle, against 15 to 20, from three different starts. One number less that depends on our units, and one rule less of our own making. What it still did, a little less bounce, belongs to a rule for bounce.

What follows is the proposal as it was.

**Decision:** we will let a contact between blocks, the rigid bodies of [decision 053](./053-rigid-bodies-as-blocks-after-the-particles.md), take into the next substep no more force than its stiffness would take back if the two moved 1 cm apart: the force it remembers is cut to its stiffness along the normal times 1 cm.

## Why

In AVBD, the solver of our blocks ([chapter 084](../logbook/084-a-particle-that-jumps-to-balance.md)), a contact remembers its force from substep to substep, which is what lets a tower stand. In an impact that force is huge and of no use a substep later: in a pile of 400 crates a contact of a crate of 57 kg held 1 000 000 N, where the crate weighs 560 N. The contact was still soft, its stiffness about 2 000 000 N/m, so the two had to move half a meter apart before that force was taken back: the crate left at 21 m/s, measured, with the energy to climb 24 m. In AVBD a contact begins soft and stiffens while the overlap lasts, so after a short impact it still is. A cap of 1 mm stopped that: in the rain of chapter 088, crates farther than 8 m from the middle went from 29 to 4.

Then a tower showed its price. With 1 mm a contact cannot remember the weight of many crates: a tower of 30 sank 2 m, or 50 cm once contacts began stiff ([decision 058](./058-contacts-of-blocks-begin-stiff.md)), and came back up, a hop the user saw. With 1 cm it remembers enough: the tower sinks 8 cm and stays. And since contacts begin stiff, the throw that asked for the cap is gone without it too: with no cap at all, no crate gains more than 1.7 m of height between two samples, where it was 15 to 78 m. What the cap still changes is how many crates end far from the pile, in the rain as it was once contacts began stiff: 23 with no cap, 19 with 1 cm, 13 with 1 mm.

## Not chosen

- **No cap,** as AVBD's own demo: it now works, with a few more crates thrown far. The cap stays as a mild brake.
- **1 mm:** towers sink and hop.
- **A lower ceiling for stiffness,** 10 000 000 N/m in place of 10 000 000 000: no change in the energy of the crates, step by step.

## Consequences

- A crate bounces a little less than AVBD alone would make it. Bounce, if we want it, must come from elsewhere.
- The centimeter is one more number that depends on our units ([decision 049](./049-the-user-sets-the-scale.md)).
- It is our own rule, not from a paper, tried on crates only, by the energy of the crates and the height of towers.

## Still open

Whether it is worth keeping at all, now that contacts begin stiff. Whether the same cap suits cloths in AVBD, and joints, the links between two bodies.

## Revisit if

A heavy stack sinks or shakes because its contacts forget the force that held it, or a source gives a better rule.
