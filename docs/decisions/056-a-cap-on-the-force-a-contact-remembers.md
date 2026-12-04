# 056 · A cap on the force a contact remembers

*Proposed · December 4, 2026 · Claude, after crates flew out of a pile in the first trial of rigid crates on a GPU ([chapter 088](../logbook/088-crates-on-the-gpu.md))*

**Decision:** we will let a contact between blocks take into the next substep no more force than its stiffness takes back in 1 mm of gap: the force it remembers is cut to its stiffness along the normal times 1 mm.

## Why

In AVBD a contact remembers its force from substep to substep ([decision 053](./053-rigid-bodies-as-blocks-after-the-particles.md)), which is what lets a tower stand. In an impact that force is huge and of no use a substep later: in a pile of 400 crates a contact of a crate of 57 kg held 1 000 000 N, where the crate weighs 560 N. The contact was still soft, its stiffness about 2 000 000 N/m, so only half a meter of gap would have taken that force back: the crate left at about 21 m/s, with the energy to climb 24 m. In AVBD a contact begins soft and stiffens while the overlap lasts, so after a short impact it still is. With the cap, in 10 s of the same rain the crates farther than 8 m from the middle went from 29 to 4, and the most energy a crate gained between two samples, as the height it could climb, from 15 to 78 m in the runs without the cap to 1.8 m. A crate at rest keeps all its force: the tower of 10 stands either way.

## Not chosen

- **No cap,** as AVBD's own demo and the script of [chapter 086](../logbook/086-who-moves-whom.md): see above. The script dropped crates from low and never saw it.
- **A stiffness that starts from the mass of the lighter crate,** mass ÷ substep², as three-avbd's notes say it can: alone it made the rain worse, 73 crates farther than 8 m, and the tower did not come to rest.
- **A lower ceiling for stiffness,** 10 000 000 N/m in place of 10 000 000 000: no change in the trace of energy.

## Consequences

- A crate bounces less: an impact is forgotten at once. Bounce, if we want it, must come from elsewhere.
- The millimeter is one more number that depends on our units ([decision 049](./049-the-user-sets-the-scale.md)).
- It is our own rule, not from a paper, tried on crates only, by eye and by the energy of the crates.

## Still open

Small gains of energy, up to 2 m, remain: how much is a true push from another crate and how much is error, we do not know. Whether the same cap suits cloths in AVBD, and joints, the links between two bodies.

## Revisit if

A heavy stack sinks or shakes because its contacts forget the force that held it, or a source gives a better rule.
