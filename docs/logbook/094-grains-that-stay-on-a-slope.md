# 094 · Grains That Stay on a Slope

*December 5, 2026 · 2 min read*

**In short:** A grain on a crate slid as on ice. Now the two have friction, by the rule two particles already use, and a slab at 20° is the test: the grains stay when the friction is more than the slope asks, and slide off when it is less.

## The story

**Ice.** In [chapter 093](./093-grains-and-crates.md) a particle and a crate only pushed each other apart, along the shortest way out of the crate. Nothing acted along the face: grains ran off a tilted crate, and a crate on a heap was carried by nothing.

**The rule we had.** Two particles have friction since [decision 020](../decisions/020-friction-after-the-pushes.md): each contact looks at how far the two slid over each other in the substep, and takes that slide back, all of it if it is shorter than µ × their overlap (*static* friction: they stick), µ × the overlap of it otherwise (*kinetic*: they rub). µ is the friction number, 0 for ice. The overlap stands for how hard the two are pressed together.

**On a crate.** The same, with one thing more. A crate moves and turns, so the point of it a particle touches moves too, by the crate's speed plus what its spin gives at that point. The slide is how far the particle moved in the substep less how far that point did: a grain riding on a crate has not slid. Only the part of the slide along the face counts. And the two share what is taken back by lightness, as they share the push: the particle is held, the crate is dragged and turned by the grains that rub on it, each grain meeting its copy of the crate ([chapter 093](./093-grains-and-crates.md)).

**The slab.** A test with an answer known beforehand: a slab that never moves, 20° from level, 2000 grains falling on it. A thing on a slope stays if µ is more than the *tangent* of the angle, its rise over its run: for 20°, 0.36. After 10 seconds: with µ = 0, 0.2 and 0.3 no grain on the slab (70 were there after 1 s, on their way down); with 0.45, 120 grains; with 0.6, 133. The line falls where it should, between 0.3 and 0.45. One run for each value.

## What we take away

- A rule made for two particles also serves a particle and a body, once the body's point is given its own motion.
- Friction is measured on the slide between the two, not on how far one of them moved.
- A slope is a test with a known answer: what stays, and from which µ on.

## Open questions

- µ is that of the particles; the crates have their own between them. How two frictions become one is open since [decision 055](../decisions/055-a-row-for-each-material.md).
- A crate sliding on a slope of grains was not measured, nor the cost.
- Our particles do not turn, so they do not roll: a grain that stands for a ball should roll down a slope, where ours sticks or slides. The user wants friction studied again from there.
- One meeting of grains and crates for each substep, after the rounds of the particles.

## Sources

- None new for this step.
- Put aside for the soft bodies, not studied: [[LAB] Squishies](https://casestudies.forged.build/lab-squishies/), jelly cubes as tetrahedra solved with XPBD on the CPU, and [Swarm](https://casestudies.forged.build/swarm/), a million grains on WebGPU, both by Michael Modena.

## Next step

A sleep for the particles, as the crates have.
