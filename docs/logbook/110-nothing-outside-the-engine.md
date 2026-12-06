# 110 · Nothing Outside the Engine

*December 6, 2026 · 3 min read*

**In short:** The yellow ball under the pointer, the hand that pushes what is on a page, no longer exists as a thing of its own. On every page, with particles too, it is a rigid body that the user moves, and the particles meet it as they meet a crate. A rule of the user asked for it: all that is in a simulation is something the engine knows. On the way, an old fault with the clock of the GPU came back on every page, and we found a way around it.

## The story

**The rule.** [Chapter 109](./109-one-hand.md) made the ball a rigid body for the crates: a *kinematic* body, one that the user moves and that nothing in the simulation can move. The particles, the small spheres that heaps, ropes and cloths are made of, still knew it in their own way. The user asked for more than a fix: the ball must go as a concept. Everything in a simulation is a particle, a rigid body, a wall of the box the particles are in, or something else the engine itself handles ([decision 074](../decisions/074-nothing-in-a-simulation-outside-the-engine.md)).

**How the particles knew the ball.** In three shaders, the programs the GPU runs for each particle to push it away from what it overlaps. Each read the center and the radius of the ball from a small buffer, a block of memory on the GPU, and pushed the particle out of it. The page wrote where the ball was for every *substep*, one of the equal parts a step of the simulation, 1/60 of a second, is cut into. The buffer, those lines and that writing are gone.

**How they know it now.** Particles and rigid bodies already met, on the pages that have both: after the particles push each other, a shader pushes each particle out of the bodies it is in, and each body back. To find the bodies near it, a particle reads a grid of cells of 60 cm where every body has written itself. That shader was still in the examples: it is now in the package `force-gpu`. Every page with particles runs it, and with it the *passes* of the bodies, the shaders that move the rigid bodies, launched one after the other at each step. Even where the only body is the hand.

**A body larger than the grid thought.** A body wrote itself in 6 cells a side at most, 3.6 m: enough for a crate. The hand is a ball of 2 m of radius, 4 m wide, and wider if the user asks with a slider: its sides would have been left out. Now a body covers up to 16 cells a side, 9.6 m: room for a ball of more than 4 m of radius. And a kinematic body covers also where it will be at the end of the step that comes, by its speed. The page tells it where to go once for each picture it draws, and at 30 m/s, its most, it travels half a meter in a step, into particles that had not found it yet.

**The clock, again.** The pages measure how long a step takes on the GPU with *timestamp queries*: the GPU writes the time when a group of commands begins and when it ends. Commands reach the GPU in *sends*, lists handed over together. On the pages with crates the clock had a fault since they were made: read in the same send as the passes of the bodies, it made Chrome on a Mac lose its link to the GPU at the start, about one time in two with "Insufficient Memory" as the only word. Those pages gave up the clock. Now every page has the passes of the bodies, and so the fault: on the page of the heap, 2 starts of 2 failed with the clock as it was, and 1 of 3 with the clock moved to passes of its own inside the same send. What works, and we do not know why: the clock is read in two sends of their own, one before the first step that a picture needs and one after that step, each holding a pass that does nothing else. So, 20 starts in all, on five pages, and none failed. And the pages with crates show the time of a step, which they never had.

**Checked how.** In a browser with no window, where a page sends what it measures. The pointer is held over one point of the floor, by a parameter in the page's address. On four pages, a heap, a box that tilts, particles of many sizes and ropes, no particle is left inside the hand at 60, 120 and 180 steps. With no hand, the ropes give the same lines as before the change, where the particles are and how fast they go, to the last digit. How the push feels only a person can say: the user tried a heap, the tilted box, a pile of cloths and particles with crates.

## What we take away

- A special case in a shader is a second engine in small. Made a body, the ball got for free what bodies have: a place in the grid, a shape, a speed.
- A limit sized for crates, 6 cells a side, did not fit the first large body.
- A body that is told where to go must be looked for where it will be, not where it is.
- A fault can be walked around before it is understood. It stays written as not understood.

## Open questions

- What the passes of the bodies cost on a page with one body: not measured, on a Mac or a phone. With no body that the simulation moves, most of them have nothing to do.
- Why the clock and the bodies in one send lose the GPU.
- The grid is a table where two cells far apart can share a place. A body that covers many cells can then be written twice in one. For the hand it changes nothing. A large body that the simulation moves shares each push among the particles that touch it, and would count some of them twice.
- One thing is still outside the rule: on a page with cloths the pointer can also take hold of a cloth and drag it. It holds a few particles through a buffer the page writes.
- Not tried in Safari or on a phone.

## Sources

- None new.

## Next step

Cleaning the shaders of the particles of what the trials left.
