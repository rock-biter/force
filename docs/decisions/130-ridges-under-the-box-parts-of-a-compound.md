# 130 · The ridges of the hills are tried under each box part of a compound

*Accepted · December 19, 2026 · Proposed by Claude after the measures of [chapter 190](../logbook/190-what-a-ridge-costs-a-compound.md); the user chose to build it as tried, and accepted it as built ([chapter 191](../logbook/191-a-table-on-a-ridge.md))*

**Decision:** on a ground with hills, each part of a compound that is a box will be tried against the ridges of the ground under it, as a box that is a body is; and a box or a part above all the ground under it will try none.

## Why

A compound gave the ground 8 points of its parts and no faces: a ridge that came up between its legs went 18 cm through the top of a table ([chapter 188](../logbook/188-two-shortcuts-weighed.md)). The loop that tries a box against the ridges is now a function (`hillRidges` in `bodies-ground.wgsl`), called for a box and, part by part, for a compound (`compoundRidges`), as the edges of a mesh already are ([decision 127](./127-an-edge-of-a-box-against-an-edge-of-a-mesh.md)). The table rests with the underside of its top on the ridge, at 0.70 m, also turned 30 and 45 degrees, in Chrome 160 and Safari 26.3.1.

What it costs depends on the scene ([chapter 190](../logbook/190-what-a-ridge-costs-a-compound.md)): 50 tables of 5 parts on squares of 20 cm, nothing that two runs can tell, in both browsers; 200 beams of 16 parts on squares of 6 cm, 5 ms more a step in Chrome and 9 in Safari, and one such beam alone 1 ms, since a compound tries its parts one after the other in one thread. A part pays about what a box pays.

Before any ridge, the highest ground under the box is read from the tops ([decision 108](./108-a-ground-given-other-heights.md)), one texel every fourth point: above it, nothing is tried. That is for boxes too.

## Not chosen

- **No ridges under a compound:** the limit as it was, and nothing to pay.
- **A switch for who uses the engine:** one more thing to know, for a cost that everyday scenes do not see.
- **A thread for each part:** the parts of a compound have one when tried against other bodies. Not tried: what the threads find would have to come back to the sets of the one body.
- **Only wide parts, or only some squares:** each leaves out ridges by a rule a user cannot see.

## Consequences

- A compound of many box parts on a ground much finer than its parts is costly: the step of 200 beams of 16 parts on squares of 6 cm goes from 2 to 7 ms in Chrome, from 4 to 13 in Safari.
- A part is tried against the ridges of 8 squares each way at most, as a box: a part wider than 8 squares lets a ridge under its far side through.
- A part that is a hull, a ball or a capsule tries no ridge, as when it is a body.
- The contacts of the ridges share the 4 sets of 8 points a body has with the ground: with many parts on ridges, the first parts fill them.
- The key of such a contact names its part by 4 bits: 16 parts.

## Revisit if

A scene with many compounds on a fine ground is too slow, a compound of more than 16 box parts rocks on ridges, or a phone times it otherwise.
