# 144 · Asleep in Name Only

*December 15, 2026 · 3 min read*

**In short:** How do engines of particles skip the work of those at rest? For single particles, the ones we read do not: what they call sleep is a freeze, which stops a pile from creeping and saves no time. We measured what a real sleep could save here: a heap of 100 000 at rest costs 15 ms a step, and 1.9 if nothing in it is solved. Nothing built, and the trial is put off.

## The story

**The question.** Our rigid bodies sleep ([decision 060](../decisions/060-what-is-at-rest-sleeps.md)): a heap of them at rest costs a seventh of one that falls. Our particles do not. A particle at rest is left where it was ([decision 064](../decisions/064-a-particle-that-hardly-moved-stays.md)), but it still does all its work. Particles find each other through a grid of cells: each looks for its neighbours in its own cell and the 26 around it, and pushes away those it overlaps. It does so in 3 *rounds*, in each of the small steps, the *substeps*, a step is cut into. So: how do others avoid that work? And where could we keep a count of calm steps for a particle, when in our buffers a particle has no fixed row: at every substep they are sorted again, so that those of a cell lie next to each other?

**What others do.** For each engine, what sleeps, and whether work is saved.

| Engine | What sleeps | By what | Work saved |
| --- | --- | --- | --- |
| Macklin and others, 2014, §4.5 | a particle | it moved less than a threshold in the step | no: the test is the last line of the step |
| NVIDIA FleX | a particle | its speed is under `sleepThreshold`: "will be considered fixed" | not said; its code is not public |
| Obi | a particle | its kinetic energy | no: "asleep particles are not taken out of the simulation and will not save performance" |
| Houdini Vellum | a particle | under a speed for a time, counted in `deactivation_time` | not said: it stops being moved |
| PhysX 5, particles | nothing | `isSleeping` returns `false` | no |
| Jolt, Bullet (deformable) | a whole soft body, a thing made of points and springs | its fastest point under a speed for a time, 0.5 s in Jolt | yes: a body asleep is not updated |
| three-avbd, an engine on WebGPU | rigid bodies, by *island*, a group that touch each other | still for a time, all of the island | yes, see below; "Particles never sleep" |

The first four lines are the same idea: a particle slow enough is not moved. That is our decision 064: what the field calls particle sleep, we already have. Where work is really saved, what sleeps is a whole body, a thing with a name that can be skipped. A loose particle has none. We found no engine, and no paper, that skips the work of single particles on a GPU; a search is not a proof that none exists.

**Two ways to skip.** three-avbd's design note names both, for rigid bodies. A compute shader runs once for each body, as a fragment shader does for each pixel: we call each run a thread. The first way: every shader still starts a thread for each body, and the thread of one asleep stops at its first line. They built this: with 1 body awake of 100 000, a step takes 0.142 of the full one. The second: make a list of those awake and start threads only for them, which is *stream compaction*. Designed, and put off: worth it, they write, from 100 000 bodies up.

**What it could save here.** Our rounds already do the first, but only for a particle that is *held*, one told never to move: its thread stops at once. So a world where every particle is held costs about what a world asleep would. On our Mac M1, milliseconds a step:

| Particles | A heap at rest | All held | All held, levels off |
| --- | --- | --- | --- |
| 20 000 | 3.2 | 1.3 | 0.7 |
| 100 000 | 15 | 3.9 | 1.9 |

The *levels* are another shader: for each particle, how many others lie between it and the ground, so that the lower ones of a pile push harder. It reads the neighbours too, also for a particle that is held, hence the last column: a sleep must skip it as well. Then a step at rest is an eighth of what it is now, 1.9 ms for 15. What is left is mostly the sorting of the particles by cell, which cannot stop while one of them moves.

**Where a count could live.** This is ours, and a guess until tried. Three things follow a particle when it is sorted: where it is, where it is predicted to go, and its level. The level is a whole number of 32 bits, and a pile needs few of them. The upper 16 could count calm steps, with no new buffer and nothing more to move.

**The hard part is waking.** One that sleeps reads no neighbour: that is the saving. So it cannot see what comes at it. A rigid body is told by its list of neighbours; particles have none ([decision 034](../decisions/034-no-lists-of-neighbours.md)). One idea, ours too: what moves marks the cell it is in, and one asleep reads only the marks of its 27 cells, not the particles in them. Our grid of bodies does this already, and so does the game Noita with its squares of pixels, on the CPU.

## What we take away

- "Sleep" names two things: freezing what is at rest, for how it looks, and skipping its work, for what it costs. For particles the engines do the first.
- Work is skipped where a whole thing sleeps. Single particles asleep on a GPU: we found no one who does it.
- Here the prize is known before building: from 15 ms to 1.9 for a heap of 100 000 at rest.
- Stopping a thread at its first line, which we do today for held particles only, already gives most of it; a list of those awake can wait.

## Open questions

- Waking: is a mark for each cell enough, and what does reading 27 marks cost against what it saves?
- A cell of our table can be shared by two cells of space far apart: a mark there wakes too many, never too few. How many?
- What wakes a particle asleep under a crate, or when gravity changes; whether ropes and cloths sleep.
- A pile half asleep: do those awake on top push through those asleep below, which no longer push back?

## Sources

- Macklin, Müller, Chentanez, Kim, [Unified Particle Physics for Real-Time Applications](https://doi.org/10.1145/2601097.2601152), 2014, §4.5 and algorithm 1.
- NVIDIA FleX, [NvFlex.h](https://github.com/NVIDIAGameWorks/FleX/blob/master/include/NvFlex.h), `sleepThreshold`.
- Obi, [the solver](http://obi.virtualmethodstudio.com/manual/7.0/obisolver.html); Houdini, [Vellum Solver](https://www.sidefx.com/docs/houdini/nodes/dop/vellumsolver.html).
- PhysX 5, [ScParticleSystemSim.cpp](https://github.com/NVIDIA-Omniverse/PhysX/blob/main/physx/source/simulationcontroller/src/ScParticleSystemSim.cpp); Jolt, [SoftBodyMotionProperties.cpp](https://github.com/jrouwe/JoltPhysics/blob/master/Jolt/Physics/SoftBody/SoftBodyMotionProperties.cpp).
- three-avbd, [SLEEPING_AND_DISPATCH_DESIGN.md](https://github.com/sbobyn/three-avbd/blob/main/docs/SLEEPING_AND_DISPATCH_DESIGN.md), §4.4, §4.9.
- Bullet's soft bodies and Noita ([an interview with its developers](https://80.lv/articles/noita-a-game-based-on-falling-sand-simulation/)) were read by an agent of ours, not by us.

## Next step

The trial waits: the user chose, the same day, not to try the sleep of particles now, and to take it up again later. What there is to try then: a count in the level, threads that stop at once for a particle asleep as for one held, a mark for each cell to wake. Next, something else from the [list of what is open](../open-points.md).
