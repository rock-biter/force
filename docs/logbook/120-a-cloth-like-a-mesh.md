# 120 · A Cloth Like a Mesh

*December 7, 2026 · 3 min read*

**In short:** How does a developer who uses FORCE say a rope or a cloth? Our first answer, a list of numbers handed to the world, did not please the user. Theirs is the one we took: things added to the world one by one and placed like a three.js mesh, GPU memory counted by the engine when it starts, and a way to announce what will come later.

## The story

**Where we were.** [Chapter 119](./119-ropes-and-cloths-in-other-engines.md) found that most engines describe a rope or a cloth in two layers: a general list of points and *springs*, links that keep two particles at a given distance, and *builders* on top that fill it in. In FORCE a rope or a cloth is made of *particles*, small spheres, and everything lives in the `World`, the object of our package that holds what is simulated and moves it on. The user had chosen the two layers.

**The first proposal.** We wrote it as [decision 080](../decisions/080-ropes-and-cloths-as-one-description-with-builders.md). Today `world.particles.reset` replaces all the particles of the world with a new list of numbers. That list would also hold springs and grids of particles, and functions such as `rope()` and `cloth()` would return pieces of it. A last function would join the pieces and say at which particle each one began. The user said no. Calling `reset` makes no sense to them, and neither does joining pieces by hand: that is the engine's work. A cloth should be handled like a mesh: one says how many rows and columns, then where it goes and how it is turned. Decision 080 is kept as *withdrawn*, so the reason stays written down.

**The user's design.** A `Cloth` has `columns` and `rows` of particles, one diameter apart. Its `position` is its center, and `turn`, a quaternion as for *rigid bodies*, the solids that do not bend, turns it. `links` says how many springs each particle has: 4, to its neighbours along its row and column, which keep the cloth from stretching; 8, with the diagonals too, which keep its squares from slanting; 12, with links two places further along as well, which resist folding. A `Rope` is given by how many particles it has, or by a length in meters, rounded to a whole number of diameters, and is laid along Z. Or it is given by a start and an end. Both have methods to *hold* particles, giving them an infinite mass so that they never move, and options with defaults that work. A net is a cloth turned flat and held by its corners. The world is filled with `world.add(…)`, then started with `await world.init()`. The two layers stay, but inside: the classes are the builders, and the general list of springs is made by the engine, where the developer never sees it. We added one thing: the cloth lays out its particles in the order of a three.js `PlaneGeometry`, row by row from the top left corner, as its source shows. So particle *i* is vertex *i* of a `PlaneGeometry` with `columns − 1` and `rows − 1` segments, and a renderer draws the cloth straight from the engine's buffer, with no table to map one onto the other.

**Can things come and go while it runs?** The user asked, and the answer starts from one fact: in WebGPU a buffer, a block of GPU memory, never changes size once made. A world that takes a rope in the middle needs room kept from the start, or buffers made again larger, with a stop while it happens. The user chose room kept, as we already do for rigid bodies and as three-avbd, a web engine by another developer that we follow, does. An `InstancedMesh` of three.js works the same way: it is made for a maximum, and a count says how many are in use.

**Prepare.** Then the user went further. At `init` the engine sees all that was added, so it can count the room itself. And `world.prepare(…)` announces a thing that will enter only later. Before the first step of the simulation, the engine then compiles the shaders, the GPU programs, that springs need, and sorts the springs of that thing too into the groups the GPU solves at once, so a rope that appears in the middle stops nothing. We added that a prepared thing is placed where it is when it enters, not where it was when announced, and can leave with `world.remove` and come back. **Known in advance.** At first we let a thing nobody had announced in, if a margin the engine kept held it. The user turned that down: every thing must be known to the engine, added from the start or prepared, and any other is refused with an error. A margin the engine guesses is too small or too large; only the developer knows what may come. For a game where what comes depends on the player, the developer can give the world a margin of their own, and `world.tryAdd(…)` then puts in a thing nobody announced if there is room, and answers whether it did, with no error: the game decides what to do when the room is over. Both are now decided: [081](../decisions/081-a-world-is-filled-then-started.md), a world is filled, then started; [082](../decisions/082-a-cloth-and-a-rope-placed-like-a-mesh.md), a cloth and a rope placed like a mesh.

**Scenes, for later.** One last idea of the user's, to weigh later: *scenes*, each a list of things, with a thing in several scenes at once. The world would then keep room only for the scene that needs the most.

## What we take away

- Our first proposal showed how the engine stores things and left the joining to the developer: the right one starts from the code the developer writes.
- An engine that knows everything before it starts is predictable: what ran once runs again.
- A buffer on the GPU does not grow. Adding while running costs room kept, and knowing in advance lets the engine get ready before the first step.
- An order shared with three.js, particle *i* as vertex *i*, saves a table between the engine and the renderer.

## Open questions

- How a margin is said, in particles and bodies or in things, and which shaders it compiles.
- Room kept empty must cost no time: the work on the GPU has to run only over what is present. Not built yet.
- Whether particles of different sizes still have to be asked for when the world is made, now that `init` sees them all.

## Next step

Build the world of decision 081, `add`, `prepare`, `init` and `remove`, first with the rigid bodies and the particles joined to nothing that we already have.
