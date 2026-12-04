# 089 · Crates That Hold

*December 4, 2026 · 5 min read*

**In short:** The crates of chapter 088 sank into each other in a pile, and a tower squashed and hopped. Three causes, none the one we suspected first: too few places for neighbours, contacts that began soft, and an old overlap pushed out too fast. Now a pile ends with no pair more than 1 cm into another, and a tower stands still from the first step.

## The story

**Cheaper first.** [Chapter 088](./088-crates-on-the-gpu.md) left crates solved by AVBD, *Augmented Vertex Block Descent*, where each crate in turn moves to balance its contacts; crates that touch take different *colors*, groups solved one after the other. It left a step of 3 to 15 ms and a limit of 8000 crates. We read how three-avbd, the engine on WebGPU of [chapter 085](./085-two-engines-on-webgpu.md), runs 110 000 bricks, and took three of its ways in turn. Finding neighbours, colors and points of contact once a step, not at each of its 3 *substeps*: a quarter less time. Launching each color for its own crates only, with a launch whose size the GPU reads from a buffer (an indirect dispatch): slower up to 8000 crates, 30 µs a launch on our Mac, so set aside. And the contacts in one list, each crate taking as many places as it has contacts, about 7, in place of 144 kept for it: 50 000 crates in 60 ms a step, 1.2 µs a crate, where three-avbd's own times for 110 000 bricks come to 0.35 µs each.

**"I want it to work well."** The user had seen three-avbd: piles that stop, no crate in another. Ours sank deep. "Perhaps the contacts between edges are missing?" They were: we had only a corner of one crate on a face of the other. We read the demo of AVBD's authors and wrote all of it: 15 directions to test, a face trimmed to the shape of the other, one point where two edges cross. And we measured, by script, how deep every pair of a pile of 400 ends. Almost no change: 45 pairs deeper than 5 cm, the worst 57 cm.

**The real cause.** Of 58 deep pairs, 54 were crates that had never listed each other as neighbours. A crate had 8 places, and in a pile they fill. With 20 places: 3 pairs deeper than 5 cm, the worst 8 cm. And a dearer step, since more neighbours are more colors: 400 crates went from 2.2 to about 4 ms.

**Soft contacts.** "The tower squashes a lot before it settles," the user wrote. A contact in AVBD begins with a *stiffness*, how hard it pushes back for each meter of overlap, of 1, and learns more as the overlap lasts: at first it holds nothing. three-avbd starts it from the mass of the lighter body divided by the substep squared, which stops that body in one substep. With it a tower of 10 sank 3 cm, not 40, and in the pile no pair was left deeper than 1 cm.

**The hop.** "It still makes a little jump up at the start. three-avbd does not." Our cap on the force a contact remembers, 1 mm ([decision 056](../decisions/056-a-cap-on-the-force-a-contact-remembers.md)), kept a contact from remembering the weight of 30 crates: the tower sank, then stiffened and rose. At 1 cm it held, and bounced 13 cm instead. Then one number: α, the share of an old overlap left for later, 0.95 for our particles, 0.99 in three-avbd. With 0.99, no hop: the tower of 30 sinks 8 cm and stays. *(Wrong, as [chapter 090](./090-what-a-step-costs.md) found: the script that measured the hop missed a bounce at the start. A tower whose crates start 1 cm apart still bounces 17 cm; α changes that little.)* And the cap? With contacts that begin stiff nothing is thrown away without it, and towers stand 2 cm taller: we took it out, at the price of some 6 crates more of 400 that bounce off the pile.

**Already at rest.** One tower still dipped 10 cm: the one built with its crates touching. "Perhaps the first step should take them as already still?" the user asked. No contact holds any weight yet when a scene starts. So the page rehearses: 20 steps run, the crates put back after each, the contacts keeping what they learned. No dip.

**Our own collision.** The 15 directions had been written close to the demo's file. The user asked for code of our own, with the sources named: we wrote it again from the method, measuring one box along the axes of the other.

| Pile of 400 crates after 10 s | pairs deeper than 5 cm | deepest | all overlaps together |
| --- | --- | --- | --- |
| chapter 088 | 46 to 58 | 58 to 68 cm | 10 to 19 m |
| faces trimmed, edges | 45 | 57 cm | 13 m |
| 20 neighbours | 3 | 8 cm | 3.2 m |
| contacts that begin stiff, α 0.99 | 0 | 0.3 cm | 0.16 m |
| no cap on the remembered force, as it is now | 0 | 0.2 to 0.7 cm | 0.14 to 0.16 m |

## What we take away

- Measure before believing a cause: better contacts changed little, more places for neighbours almost everything.
- A contact that begins soft lets things sink; one that begins too stiff makes them bounce.
- A contact that remembers too little force sinks a tower; an overlap pushed out too fast makes it hop.
- What starts at rest should start with the forces of rest.
- The numbers of a solver are not the same for particles and for blocks.

## Open questions

- With 20 neighbours every crate may need 21 colors, all launched: 400 crates cost 4 to 6 ms a step, 4000 about 23. A list of pairs, and colors launched only if there are crates of them.
- Crates that bounce off a pile: 21 to 24 of 400 end farther than 8 m from the middle. A rule for bounce is missing.
- A step solved 4 times over as a whole, as three-avbd does, in place of 3 substeps each solved 3 times: 1.75 times faster, but a tower of 30 sinks 65 cm before it comes back, where now it sinks 8. Not chosen yet.
- A contact is 112 bytes, three-avbd's 64. Not tried in Safari or on a phone.

## Sources

- [avbd-demo3d](https://github.com/savant117/avbd-demo3d): source/collide.cpp, for how two boxes meet; source/solver.h.
- [three-avbd](https://github.com/sbobyn/three-avbd), read by an agent that cited file and line: src/avbd3d/gpu (collision, solve, layout), src/core/wgsl-topology.ts, docs/SLEEPING_AND_DISPATCH_DESIGN.md, docs/RESTITUTION_DESIGN.md, docs/USER_GUIDE.md, docs/data/bench3d. Its solver numbers in src/avbd3d/ref.

## Next step

The cost again: a list of pairs in place of 20 places a crate, and each color launched only where it has crates.
