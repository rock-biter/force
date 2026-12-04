# 086 · Who Moves Whom

*December 4, 2026 · 6 min read*

**In short:** Our particles touching rigid crates, tried by script in eight ways on twelve scenes. A crate meets a particle as if it were a particle itself, only lighter or heavier; what matters is which moves first. Under a load, solving the rigid bodies last and fixing at once the overlap the substep made held best. A crate made of particles locks into whatever it lies on; pushed out along its true shape, it slides.

## The story

**The question.** In [chapter 085](./085-two-engines-on-webgpu.md) the user proposed a mix: our particles wherever they are enough, and AVBD where rigid bodies touch. AVBD, *Augmented Vertex Block Descent*, is the solver of [chapter 084](./084-a-particle-that-jumps-to-balance.md), the part of an engine that moves bodies until their rules hold. When one of our particles touches a rigid body, who moves whom, and at which moment of a *substep*, one of the small steps a step is cut into?

**Who, and when.** Two particles that overlap share the push by *lightness*, 1 ÷ mass. Müller and others (2020) give a rigid body a lightness at the point it is touched: 1 ÷ its mass, plus how much that push turns it, more when the point is far from its center. A grain of 1 kg against the middle of a crate of 10 kg, 11 mm to put right: 10 mm for the grain and 1 for the crate, the user worked out. As for when, three engines answer three ways. In FleX, NVIDIA's library of particles (Macklin and others 2014), a rigid body is a group of particles that, after each round of pushes, is put back into the shape it had, only moved and turned: *shape matching*. Every contact is then between particles. Jolt, an open engine for games, solves its rigid bodies first, then lets its cloths and soft bodies touch them, and adds the change of speed to the rigid bodies at the end. three-avbd puts particles and rigid bodies in one AVBD loop. In Jolt's order, does a crate press harder on the table when sand lands on it? No, the user said: "the crate has already settled with the table before the sand". And a heavy crate on light grains sinks "until the push reaches the floor".

**The test.** [A script](../topics/coupling-trial.mjs) tries eight ways, on the CPU, with particles of 10 cm radius and 1 kg, 3 substeps, no friction. *Our substep* moves every particle by its speed and gravity, then fixes springs and overlaps in 3 rounds of pushes. In the B ways a crate touched by several particles at once meets each of them as a lighter copy of itself, its mass split among them: *mass splitting* ([chapter 018](./018-half-a-box.md)). AVBD has a parameter, α, the share of an old overlap it leaves for later: 0.95 in chapter 084. Where a cell has two numbers: at most during the run / at the end. In bold, the results the text talks about.

- **A**, all AVBD in one loop, each crate one block of 6 numbers, 3 to move and 3 to turn: three-avbd's way.
- **B**, AVBD on the crates first, then our substep on the particles: Jolt's order. **B0**, the same with α = 0.
- **Br**, our particles first, then AVBD on the crates: the user's proposal. **Br0**, the same with α = 0. **Brα**, α = 0.95, but the overlap counted as old is the one the crates had at the start of the substep, before anything moved: also the user's proposal.
- **C**, each crate a grid of particles, shape-matched: FleX's way. **Cs**, as C, but the particles only find which crate is near; the contact itself is with the crate's true shape, a box, by its *signed distance function* (SDF: the distance to the surface, negative inside). The user proposed it, as our cloths push along their normal ([decision 047](../decisions/047-pushed-by-the-surface.md)); FleX does it with a distance stored on each particle of a rigid body (its section 5.1).

| Scene, what is measured | A | B | B0 | Br | Br0 | Brα | C | Cs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 41 grains fall on a crate: crate into the floor, mm | 19 / 0.4 | **95 / 41** | 28 / 2.1 | 207 / 0.0 | **2.7 / 0.0** | 10 / 0.2 | 3.9 / 0.3 | 12 / 0.7 |
| 3 crates stacked, grains on top: stack lower, mm | 31 / 1.3 | 103 / 43 | 39 / 2.5 | bounces | **12 / 0.5** | 29 / 0.6 | 7.3 / 1.0 | 17 / 1.8 |
| 3 crates of 1 m, 80 and 60 cm in a pyramid: top lower than for true boxes, mm | 13 / 1.2 | 13 / 1.2 | 6.1 / 0.3 | bounces | 6.1 / 0.2 | 13 / 0.6 | **125 / 118** | 4.6 / 2.9 |
| A crate on a fixed crate, slope of 10°: slid, mm, of 545 with no friction | 549 | 549 | 549 | 549 | 549 | 549 | **0.1** | 549 |
| The same at 20°: slid, mm, of 1074 | 1081 | 1081 | 1081 | 1081 | 1081 | 1081 | **0.2** | 1081 |
| 341 grains packed between walls, no crate: top lower, mm | 4.7 | 1.7 | 1.7 | 1.7 | 1.7 | 1.7 | 1.7 | 1.7 |
| A lid of 10 kg on them: below the top, mm | 66 / 5.0 | 2.4 / 2.1 | 2.4 / 2.1 | 2.4 / 2.1 | 2.4 / 2.1 | 2.4 / 2.1 | 2.2 / 1.9 | 1.9 / 1.8 |
| A lid of 1000 kg: below the top, mm | 165 / 13 | 20 / 8.4, jitter | same | same | same | same | 7.7 / 3.4 | **3.3 / 2.3** |
| A net held by its corners, a crate of 100 kg on it: worst stretch of a spring | 1.4% | 8.3% | 8.3% | 7.7% | 7.7% | 7.7% | 9.7% | 7.2% |
| The same, the crate a radius aside: worst stretch | 1.3%, tips over | 8.0% | 8.0% | 7.9% | 7.9% | 7.9% | 9.9% | 6.6% |
| A cloth falls on a crate: crate into the floor, mm | 10 | **190** | 18 | 275 | **1.9** | 6.1 | 4.6 | 15 |
| 2 crates made 10 cm into each other: top one out at, m/s; how high it flies, m | 0.9; 0 | 0.9; 0 | **9.7; 1.6** | 2.6; 0.3 | **9.6; 1.5** | **0.9; 0** | **13; 8.8** | 13; 8.8 |

### What surprised us

**α decides it.** At each substep AVBD fixes only 1 − α of an overlap that was already there when the substep began, 5% with α = 0.95, so that bodies are not thrown out of each other. In B the particles push a crate into the floor after AVBD has solved the floor; the next substep finds an old overlap and fixes it slowly: the crate stays 41 mm deep under 41 grains, and goes 190 mm deep under a cloth. With α = 0 and the rigid bodies last, Br0, the floor has the last word in the same substep. But α = 0 also throws out what is really old: two crates made 10 cm into each other, as a game might place them by mistake, fly apart at almost 10 m/s. Brα keeps both: what the substep made is fixed at once, 10 mm under the grains and 6 under the cloth, and the crates made inside each other come out at 0.9 m/s, as in A and B. In Br, α counted from where AVBD starts treats each crate's own move of that substep as old, and crates bounce. Our particles have no α, and their speed limit, three quarters of a radius per substep, is 13.5 m/s: in C and Cs the top crate leaves at 13 m/s and flies 8.8 m.

**Spheres are an egg tray.** In the pyramid the particles of each crate drop into the hollows of the one under it, 5.9 cm at each of the two joints, and on a slope of 20° the crate does not move. Pushed out along its box, it slides as a box does, 1081 mm where ½ g sin θ t² gives 1074; the 0.7% more comes from moving in steps. It is the grain on a cloth of spheres of decision 047 again.

**The particles add up,** the user warned: our Mac M1 holds 50 000 to 70 000 particles. With particles of 1 cm, a crate of 1 m × 40 cm × 1 m is 50 000 particles, or about 8 500 for a shell one particle thick. FleX advises that the smallest part of a body be at least a tenth of the largest, and its pile of 1000 objects has 44 particles each. As a block of AVBD, a crate is one block whatever its size, though a larger one can touch more particles.

### What went wrong, what is proven, and what is not

The worst was in our AVBD itself. We find contacts up to a diameter apart and applied 1 − α to a gap as well as to an overlap, so bodies were braked before they touched: a grain falling on the floor took 1 s instead of 0.43. AVBD's own code finds a contact only once shapes touch, within 1 cm. α now applies to overlaps only. The brake was in chapter 084's script too; fixed the same way there, the T-shirt drifts even less, 0.4 and 1.4 cm instead of 0.9 and 2.6, the net throws 24 grains over its edge instead of none, and which of the two ways of dropping the T-shirt stops swaps; the column, the box and the hanging cloth do not change. `CUSHION=1` brings the brake back in both scripts. Also: straight columns of grains collapsed when AVBD made them bounce, so the sand is packed as oranges, each in the hollow of four. A crate first averaged its pushes, and the 1000 kg lid went through all the sand, until mass splitting. Equal crates stacked by their corners alone got a normal sideways and went through each other; they now take the axis of a face along which they overlap least, as engines do with *separating axes*. In Br the particles first pushed a crate that had not yet moved in that substep. In Cs a particle first touched a crate only when it touched one of its particles, though the box lies a radius out from their centers, the thickness limit of decision 047.

Measured, on the CPU: the table. No particle of the net or the cloth ended up inside a crate, in any way. Not best everywhere: under the 1000 kg lid every B shakes, 57 grains that never stop, the fastest at 1 m/s, a *jitter*, and Cs holds best; A keeps the net tightest, as AVBD's springs did in chapter 084, and tips its crate over on the net when the crate falls aside. A sinks 66 and 165 mm under the lids before its contacts stiffen, at a rate tuned for particles of 1 kg. Not measured: the cost on a GPU, friction, crates that do not lie flat on each other. Not understood: why Cs lets a crate loaded from above sink deeper than C, 12 mm against 3.9 under grains, though under the lids it is the other way round.

## What we take away

- A rigid body meets a particle as a particle of its own lightness at that point.
- The order counts: rigid bodies last, fixing at once what the substep made and slowly what is old, held best; heavy on light still shakes.
- A body of spheres locks; pushed out along its true shape, it slides.
- A body of particles costs particles by its volume; a block is one block whatever its size.

## Open questions

- How FORCE holds a rigid body, blocks of AVBD or particles with their distance; why Cs sinks deeper under a load; how to stop the shaking under a heavy lid, and to keep our particles from throwing deep overlaps out at 13 m/s.

## Sources

- Matthias Müller and others, [Detailed Rigid Body Simulation with Extended Position Based Dynamics](https://diglib.eg.org/items/114b20b0-8543-4c54-bd04-42ee60c71946), 2020: section 3.3.1.
- Miles Macklin and others, [Unified Particle Physics for Real-Time Applications](https://doi.org/10.1145/2601097.2601152), 2014: sections 5 and 5.1.
- [Jolt Physics, Architecture](https://github.com/jrouwe/JoltPhysics/blob/master/Docs/Architecture.md): soft bodies and their jobs. [avbd-demo3d](https://github.com/savant117/avbd-demo3d): manifold.cpp and solver.h, for α and the margin.
- [three-avbd](https://github.com/sbobyn/three-avbd), docs/DEFORMABLES_DESIGN.md: sections 2.3 and 5.

## Next step

How FORCE holds a rigid body: the user decides, from this table.
