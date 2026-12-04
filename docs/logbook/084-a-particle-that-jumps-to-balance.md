# 084 · A Particle That Jumps to Balance

*December 3, 2026 · 4 min read*

**In short:** AVBD, the solver of chapter 083, tried on our own particles and cloths, by script on the CPU, against our step. On seven scenes a heap settles, springs hold tighter, and the floating T-shirt stays in its place: 1 to 3 cm of drift where ours had 126 cm. What it costs on a GPU is not known yet.

## The story

**The question.** AVBD, *Augmented Vertex Block Descent* (Giles, Diaz and Yuksel, 2025), came from rigid bodies, but its parent VBD (Chen and others, 2024) was made for cloths and soft bodies. Could it replace our springs and our pushes, the moves that keep two particles from overlapping? We read both papers and the authors' own code, then tried it.

**Four ideas, one example: a ball of 1 kg.**

- **A particle at a time jumps to balance.** We fix one spring at a time. In VBD each particle, a *vertex*, gathers everything that pulls or pushes it and moves by force over stiffness, its three coordinates solved together as a *block*; every move lowers a number that measures how wrong things are, a *descent*. A weight of 10 N on a spring of 1000 N/m stretches it 10 ÷ 1000 = 1 cm: *Hooke's law*, which the user had to see worked out again. On two such springs side by side, 0.5 cm, the user answered: stiffnesses add up. In 3D a spring is stiff along itself and not across, so the stiffness is a 3 × 3 table.
- **Inertia is a spring too.** VBD pulls the ball toward the point it would reach alone in this step, with its speed and gravity, with a stiffness of mass ÷ step²: 3600 N/m at 1/60 s. Halve the step and it is 4 times stiffer; double it and it is a quarter, 900 N/m, as the user found. This is how VBD stays stable with stiff springs. We do the same another way: the *compliance* of our springs, how much they give, is divided by the step squared.
- **A contact that remembers,** the "augmented" of the name, from the *augmented Lagrangian*. A ball on the table: the contact keeps a running total of its force, λ, as our springs do ([chapter 064](./064-as-soft-as-asked.md)), and a stiffness that grows until the ball stops sinking. The contact only pushes, and keeps λ and its stiffness from step to step. "λ is 10 N, and it hardly sinks," the user said of a ball at rest.
- **Where a step starts.** Our step starts every particle in free fall, as position based dynamics (PBD) does, so a ball at rest starts each step a little inside the table, and the contacts push it out again. In a pile of 10 the floor pushes up the bottom one, which pushes the next, one particle per round: the bottom one is squeezed until the push has climbed the pile, the user saw. VBD starts a falling particle in free fall and a resting one where it was.

Groups that can move at once, *colors*, go on particles, not on springs: the T-shirt's springs need 8 colors of particles where we have 24 groups of springs.

**The test.** [A script](../topics/avbd-trial.mjs) runs our step and AVBD on seven scenes. Ours: 3 substeps, each with 4 passes over the springs and 3 rounds of pushes, the *levels* that make the lower of two particles look heavier, and the side two bodies came from kept. AVBD: 3 substeps of 3 sweeps over all particles, or one step of 10. With the authors' parameters a column of 10 sank by 3 to 7 cm. Two of them set how fast a contact stiffens, β, and how much of an old error is put right at each step, α; the authors' code warns β depends on the units. Tuned on the column and the box, our values are β = 1 000 000 for particles of 10 cm radius, against their 10 000, and α = 0.95, the paper's, against their 0.99.

| Scene | Ours | AVBD, 3 substeps × 3 sweeps | AVBD, 1 step × 10 sweeps |
| --- | --- | --- | --- |
| Column of 10, how much it sinks | 2 mm | 3 mm | 1 mm |
| Box of 216: deepest overlap, particles still moving | 1.3 mm, 10 | 0.6 mm, 0 | 0.3 mm, 0 |
| Hanging cloth, worst stretch | 0.3% | 0.2% | 0.0% |
| T-shirt floating with no gravity, 5 s: how far it moves | **126 cm** | **0.9 cm** | 2.6 cm |
| T-shirt dropped upright, after 4 s | slides on | stops | slides on |
| 6 cloths dropped in a pile: through another, sliding | none, 161 cm/s | none, 98 cm/s | none, 35 cm/s |
| Net with 150 grains: through, worst stretch | 0, 8.9% | 0, 1.4% | 0, 0.5% |

There is no friction in the script, so a body slides on the floor for as long as something pushed it sideways.

*Corrected in [chapter 086](./086-who-moves-whom.md): this AVBD braked bodies before they touched. Without the brake the floating T-shirt drifts 0.4 and 1.4 cm, the net throws 24 and 10 grains over its edge, the cloths of the pile still slide at 138 and 102 cm/s, and the upright T-shirt stops with one step of 10 sweeps, not with 3 × 3; the column, the box and the hanging cloth do not change. `CUSHION=1` gives back the numbers above.*

### What surprised us

**The drift is gone.** Our pushes move each particle by half the sum and half the average of what its contacts ask ([decision 015](../decisions/015-half-and-half-on-positions.md)). Two neighbours that touch different numbers of particles get different shares, and a leftover push moves the whole cloth: chapter 081's T-shirt. AVBD averages nothing.

**AVBD bounces.** Loaded with grains, its net rebounds like a trampoline and calms down slowly; with one step of 10 sweeps it threw 4 grains over its edge. Ours stops at once: our averages and our *speed limit*, at most three quarters of a radius per substep, take energy away. More right for physics, maybe less for a game.

### What is proven, and what is not

Measured, on the CPU: the table. Not measured: the cost on a GPU, where each color is a dispatch of its own, 3 to 20 colors in these scenes, so up to 180 a step; the CPU times mean nothing, our AVBD code is not optimized. Not seen: layers that pass through each other whole, which leave no overlap to count.

## What we take away

- In AVBD the particle does the work: it gathers springs, contacts and inertia and moves once.
- Remembering each contact's force settles a heap without our levels.
- With no average, a cloth does not move by itself.
- Its parameters depend on our units, and it keeps more bounce than our step.

## Open questions

- What it costs on a GPU, with colors made again at every step.
- Two engines already run AVBD on WebGPU, [webphysics](https://github.com/jure/webphysics) and [three-avbd](https://github.com/sbobyn/three-avbd): how do they do it?

## Sources

- Anka He Chen, Ziheng Liu, Yin Yang and Cem Yuksel, [Vertex Block Descent](https://graphics.cs.utah.edu/research/projects/vbd/), 2024: sections 3 and 4.
- Chris Giles, Elie Diaz and Cem Yuksel, [Augmented Vertex Block Descent](https://graphics.cs.utah.edu/research/projects/avbd/), 2025: sections 3 and 4.
- The authors' code, [avbd-demo3d](https://github.com/savant117/avbd-demo3d): solver.cpp, manifold.cpp and spring.cpp, for the parameters.

## Next step

How AVBD runs on a GPU, read in the two WebGPU engines, or a first try on ours: the user chooses.
