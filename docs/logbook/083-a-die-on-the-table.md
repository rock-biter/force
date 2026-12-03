# 083 · A Die on the Table

*December 3, 2026 · 4 min read*

**In short:** How engines hold a rigid body, and how they solve its contacts in parallel on a GPU. Four ways to give a body its shape, each with its price, and two ways to solve many contacts together: groups of contacts that share no body, or groups of bodies that never touch. Which one FORCE takes is still open.

## The story

**The question.** A die thrown on a table moves and turns but never bends. Every engine keeps where its center is, how it is turned, how fast it goes and how fast it spins: in three.js terms, the `position` and `quaternion` that cannon-es or Rapier hand to a mesh at every frame. The real choice is how the engine knows the die's shape, and so how it finds that the die touches the table. The user put rigid bodies before the T-shirt's limits ([chapter 081](./081-a-t-shirt-shows-the-limits.md)), and how to hold them was never decided.

**Four ways.** FORCE today is particles: a grid of cells finds which ones touch, and each touching pair is pushed apart.

| Way | Who | What it reuses of FORCE | What it costs |
| --- | --- | --- | --- |
| 1. A body with a shape in math: a box, a capsule, a convex hull | Jolt, PhysX, Box3D | almost nothing | contact code for every pair of shapes |
| 2. A body whose shape is spheres stuck inside it | Harada, GPU Gems 3 | the cells and the pushes | bumpy surfaces, many spheres |
| 3. Spheres only, put back into a rigid pose at every step (*shape matching*) | NVIDIA FleX | everything | as 2, plus pushes that cross the body slowly, joints hard to build |
| 4. A mix: points on one body tested against the other's distance function | Guendelman and others, as FleX tells it | the cells | a corner can slip between two points |

A shape is *convex* when it has no dents; a convex hull is a model wrapped tight in a rubber sheet. *Joints* hold two bodies together and let them turn, as hinges and ball joints do. In 2020 Müller, Macklin and others, authors of FleX, left way 3 for rigid bodies: shape matching costs more with every particle, pushes cross a body slowly, joints are hard. Their new paper keeps "rigid bodies as single entities", with an orientation.

**The price of spheres.** With spheres of 0.5 cm, a die of 2 cm is 64 of them, a crate of 1 m is 8 million. Our particles can be at most 4 times wider than the smallest ([decision 035](../decisions/035-sizes-up-to-four-to-one.md)), so 2 cm at most: the crate is still 125 000. FleX suggests a scene's smallest detail no smaller than a tenth of its largest. Spheres make surfaces bumpy and friction unnatural, as Müller and Chentanez write. And two bodies of spheres can sink into each other and lock, as the T-shirt did. FleX stores in each sphere how far it is from its body's surface and which way is out, a *signed distance field*: even a sphere deep inside the other body knows where to go.

**One pair is easy.** A grain, one of our loose particles with center `p` and radius `r`, against a box with center `c` and half sizes `h`. Asked how to test it, the user wrote `length(max(abs(p - c) - h, 0.0)) < r`: the outer part of `sdBox`, the box's distance function from shader art. With the box turned, `p - c` is turned back first, as `worldToLocal` does. So in ways 1 and 4 our particles meet a body in a few lines each. Body against body is harder: two dice crossed edge on edge, like two pencils in an X, touch where no corner of either goes in, so testing corners misses it.

**The price of shapes.** PhysX runs rigid bodies on the GPU with CUDA, on Windows and Linux: finding pairs, contacts, and the *solver*, the part that works out the pushes. "All other features are performed on the CPU", raycasts and the checks along a whole path against tunneling among them. A convex hull stays on the GPU only up to 64 vertices and 64 faces, and contacts that do not fit the memory set at the start are dropped. Jolt and Box3D stay on the CPU, with GJK and EPA, two algorithms that find the closest points of two convex shapes.

**Contacts in parallel.** A contact joins two bodies as a spring joins two particles, and the two ways our particles and springs use apply:

- **One at a time, in groups of contacts that share no body**, as our springs ([decision 037](../decisions/037-springs-one-by-one-in-groups.md)). The groups are called *colors*, after coloring a map so that no neighbours share one. Box3D, by Erin Catto, the author of Box2D, out in mid-2026 and pointed out by the user, keeps 24 on the CPU. Still bodies such as the floor do not count; 4 colors are kept for contacts with them, solved first, and contacts between two moving bodies get the other 20. What fits none goes to an *overflow*, solved one by one. A crate with 30 dice on it makes 30 contacts that all share the crate: 20 fit, 10 overflow. On a GPU an overflow would leave one thread working while thousands wait.
- **Groups of bodies that never touch**, AVBD (Giles, Diaz and Yuksel, 2025), all on the GPU. Each body gathers all its contacts and moves itself, as each of our particles reads its neighbours. The crate and its 30 dice need 2 colors. On an RTX 4090, 110 000 blocks smashed by a sphere take 3.5 ms of solver, 9.8 ms with the search for contacts.

**A memory for contacts.** A die resting under nine others. Our engine runs 3 rounds of pushes per *substep*, the small slices a step is cut into. With no memory, at the first round the bottom die hardly feels the nine: a push travels one body per round, as FleX writes of solvers that push all at once. That is why FORCE has *levels*, where the lower of two particles looks heavier. Box3D and AVBD start each contact from its force of the step before (*warm starting*). [Chapter 027](./027-the-stored-nudge.md) ruled memory out for us, but in Box2D's way of pushing, by changing velocities, and only with particles: a heap shook for ever. With our way, moving positions, and with bodies, it was never tried.

### What is proven, and what is not

Read: the sources below, and Box3D's code for its colors. Not opened: the paper on *mass splitting* (NVIDIA's page is gone and ACM refused us), and Guendelman's paper, known here through FleX. Nothing of this was run.

## What we take away

- The choice is the shape, not the state: every engine keeps a position and an orientation.
- Spheres reuse our engine and cost particles, bumps and the 4 to 1 rule; shapes cost code for every pair.
- A particle against a box is a distance function: what our grains and cloths need from a rigid body is cheap.
- On a GPU, colors on bodies beat colors on contacts when one body touches many.
- A memory for contacts helps stacks; ours was ruled out only on velocities, with particles.

## Open questions

- Which way FORCE takes to hold a rigid body: still open.
- Moving positions with a memory for each contact: worth a test?

## Sources

- Takahiro Harada, [Real-Time Rigid Body Simulation on GPUs](https://developer.nvidia.com/gpugems/gpugems3/part-v-physics-simulation/chapter-29-real-time-rigid-body-simulation-gpus), GPU Gems 3, 2007.
- Miles Macklin and others, [Unified Particle Physics for Real-Time Applications](https://doi.org/10.1145/2601097.2601152), 2014: section 5, rigid bodies.
- Matthias Müller and others, [Detailed Rigid Body Simulation with Extended Position Based Dynamics](https://diglib.eg.org/items/114b20b0-8543-4c54-bd04-42ee60c71946), 2020.
- Matthias Müller and Nuttapong Chentanez, [Solid Simulation with Oriented Particles](https://matthias-research.github.io/pages/publications/orientedParticles.pdf), 2011: bumpy spheres.
- Chris Giles, Elie Diaz and Cem Yuksel, [Augmented Vertex Block Descent](https://graphics.cs.utah.edu/research/projects/avbd/), 2025.
- [Jolt Physics, Architecture](https://github.com/jrouwe/JoltPhysics/blob/master/Docs/Architecture.md); [PhysX, GPU simulation](https://nvidia-omniverse.github.io/PhysX/physx/5.6.1/docs/GPURigidBodies.html).
- Erin Catto, [SIMD Matters](https://box2d.org/posts/2024/08/simd-matters/), 2024, and [Box3D](https://github.com/erincatto/box3d), its [constraint_graph.c](https://github.com/erincatto/box3d/blob/main/src/constraint_graph.c).

## Next step

Choose how FORCE holds a rigid body, or test a memory for contacts first: the user decides.
