# 108 · The Particles Move In

*December 6, 2026 · 4 min read*

**In short:** The particles, the ropes and the cloths of the demos now run from the package `force-gpu` too: 27 shaders, the code that compiles them and the code that runs them at each step. The page they lived in lost more than 800 lines. The part that simulates knows nothing of three.js, by a choice of the user.

## The story

**The other half.** [Chapter 107](./107-a-world-of-bodies.md) moved the rigid bodies, the crates and the balls, into `src`, the folder of the package. Everything else we built was still in one page of the examples, the page of the heaps: the particles that pile up, and the ropes and the cloths, which are particles joined by springs. It was 4200 lines where the simulation, the drawing with three.js and the panel of sliders lived together. Nineteen demos are that same page, each with its own settings written in its HTML: a heap in a box that tilts, ropes, a cloth, a net that catches a heap, a T-shirt.

**In two cuts.** The method is the one of the bodies: move the code as it is, then compare what the pages do before and after. The page was too tangled for one move, so we cut twice.

**First, the shaders and who compiles them.** A shader here is a compute shader, a program the GPU runs once for each particle; a *pipeline* is a shader compiled and ready to launch. The 27 shaders were in six folders of the examples, named after the demo that first needed each: they are now in `src/shaders/particles/`, untouched. The code that compiles them chooses among variants: particles of one size or of many, with springs or without, with or without the hand that drags a cloth by the pointer. It read those choices from the address and the HTML of the page. It is now a function of the package, `makeParticlePipelines`, and the choices are options that the page gives it. This cut took about 230 lines from the page.

**Then, the buffers and the passes.** The larger cut, about 620 lines, is now the function `makeParticlePasses`. It makes the buffers, the blocks of memory on the GPU where positions and speeds are kept. And it writes down, for the GPU, what a step of the simulation is, 1/60 of a second: a list of *passes*, each a shader launched on all the particles, one after the other. Two things in it had to change, not only move. The function built its own scene, a cube of particles, ropes or cloths, by what the page said. Now the page makes the scene and gives it to the function: where each particle starts, its size, and the springs between them. And the function used three.js.

**No three.js where we simulate.** The user asked for it: the part of the package that simulates must not depend on three.js. Someone may draw with another library, or with none. Two uses were left, both for the box the particles are in, which a slider tilts. One moved the starting positions by the matrix of the box: the page does it now, before giving the scene. The other rotated the floor and the walls of the box by a quaternion, four numbers that say a rotation. It is now ten lines of arithmetic, and the page gives the four numbers ([decision 072](../decisions/072-no-three-js-where-we-simulate.md)).

**The same numbers?** A page can run in a browser with no window and send what it measures: at steps 60 and 120, one and two seconds in, how many positions are no longer numbers (NaN), the space the particles take, how fast they go. We ran eight pages so, before the move and after each cut. Two, the ropes and the cloth, gave the same lines to the last digit. The other six differ, in the third or fourth digit of some speeds: the box that tilts, which goes through the new arithmetic, a net, particles of many sizes, cloths that float in slow currents, and two pages with crates. Two runs of the same code differ by as much: we checked it on two of the six, and take it for the others. Six more pages, with nets and piles of cloths, we ran only after the move: no number gone wrong. The page of the T-shirt sends nothing to this check, before the move as after, so it was not checked.

**What is still in the page.** The scenes, the drawing, the panel, the pointer. And a 28th shader, where particles and crates push each other: it will move when bodies and particles are run by one piece of the package.

## What we take away

- A move too large to compare is cut where the code changes least: first what only moves, then what must change.
- A setting read from the page becomes an option; a scene built inside becomes data given from outside.
- Two uses of three.js were all that tied the simulation to it: ten lines of arithmetic took their place.
- "The same numbers" needs to know how much two runs of the same code differ. Here some pages repeat to the last digit, and some do not.

## Open questions

- The package now has pieces, not yet an API for particles: nobody would write `makeParticlePasses` by hand. How one says a heap, a rope, a cloth is still to decide.
- The package has three things that run a simulation and do not know each other: `World`, the particles of the first chapters; `BodyWorld`, the rigid bodies of chapter 107; and these passes.
- Why pages with no crates in them differ from run to run.
- The shaders moved with all that single demos tried still inside, switched on by options. So did the shader of the bodies.
- Not tried: Safari, a phone, the T-shirt, and three older pages that measure or study the shaders and read them from their new place.

## Sources

- None new.

## Next step

Cleaning the shaders of what the trials left, as the user asked; then one world for bodies and particles.
