# 081 · A T-Shirt Shows the Limits

*December 3, 2026 · 4 min read*

**In short:** The T-shirt of chapter 080 made into particles and springs, at its real size, and dropped in the engine on a page of its own. A first try. It works, and it shows where our engine is not ready for a real-world scene: it is too slow, the thin layers of a T-shirt pass through each other, and the cloth does not keep still.

## The story

**What we wanted.** A page that turns the model into the engine's cloth and drops it on the floor, or lets it float. The particles are small, as [decision 049](../decisions/049-the-user-sets-the-scale.md) says: the T-shirt stays 70 cm tall.

**The converter.** [A module](../../examples/tshirt/convert.ts) welds the model's vertices and puts a particle on each one. It puts a spring along every edge of a triangle. Across each edge that two triangles share, it adds a spring against folding, from the far corner of one to the far corner of the other, as in Ten Minute Physics. The groups that share no particle are found by the computer: 20 to 24 for the T-shirt, where our grid cloths have 12 made by hand. Each spring takes its rest length from the flat pattern or from the 3D model, as the panel chooses. A seam joins two pieces of the pattern, and the pattern has no distance between them, so with the pattern there is no spring against folding on a seam. That answers, for now, a question of chapter 080.

**The engine.** A page now sets the radius of its particles. The sizes we had tuned in meters on spheres of 10 cm follow it: the margin of the cells and the speed of the hand. The T-shirt is drawn as the model, on its particles. In GLSL terms, the vertex shader reads each position from the simulation's buffer, as for our grid cloths (*vertex pulling*). The normal at a vertex is the sum of the normals of the triangles around it. Before the first step nothing was drawn: the register, which says where each particle is in the buffer, was filled only by the first substep. Now it starts filled.

**A finer net.** Smaller particles need a finer net on the same T-shirt. Our T-shirt comes from its pattern, so [the page](../../examples/tshirt/pattern.ts) cuts it again with triangles one diameter wide: 1 491 particles at 1.25 cm, 4 153 at 0.75 cm, 9 334 at 0.5 cm. The finest takes 1.2 s to make and 4.4 ms a step, in headless Chrome on the Mac. The user set the page to 0.75 cm, 4 substeps, friction 0.5 and a fold give of 0.6 mm/N.

**It moves by itself.** Floating with no current, the T-shirt drifted away. On the floor, with FORCE+'s levels on (the lower of two particles looks heavier), it slid to the wall. The cause is the 2.5 to 4% of springs shorter than a diameter: there the push and the spring fight at every substep. One push between two particles should be equal and opposite. But each particle moves by half its sum plus half its average ([decision 015](../decisions/015-half-and-half-on-positions.md)), so its share depends on how many particles it touches. Two neighbours touch different numbers, so what is left over pushes the whole cloth. With particles of 0.4 cm, where no spring is shorter than a diameter, the T-shirt stayed still for 12 s, floating, and on the floor with the levels on. The page has the levels off: a patch, not a cure.

**The hand could not lift it.** Its reach had shrunk with the particles, to 7.5 cm. At 10 and 15 cm it lifts the T-shirt; pulling harder, more rounds of springs and less friction changed nothing. The page now has a hand of 15 cm.

**The limits, as the user saw them.**

- **Too slow for a real world.** The speed limit is three quarters of a radius per substep ([decision 045](../decisions/045-a-tighter-limit-from-three-substeps.md)): 1.35 m/s here. A real T-shirt dropped from 1 m lands at 4.4 m/s.
- **Thin layers pass through each other.** When the T-shirt falls and crumples, its front and back sink into each other and overlap. Between particles of one body the push does not keep the side they came from ([chapter 075](./075-which-side-you-came-from.md)), so a fold that crossed is not pushed back.
- **It is not still.** Besides the drift, folds sometimes slide over each other.

There is no clear way out yet. The user's call: these problems wait until rigid bodies are in.

### What is proven, and what is not

Seen in headless Chrome, by screenshots: the drift with particles of 1.25 cm and its absence at 0.4 cm, and which settings let the hand lift. Read in our shader: the share that depends on the count. Not measured: how large the drift is, in numbers; whether a finer net, with 1% of short springs at 0.5 cm, drifts less. The layers passing through each other were seen, not counted.

## What we take away

- A model becomes a cloth in the engine: particles, springs on the edges and across them, groups found by the computer.
- Every size tuned in meters must follow the particles, or not, one by one: the hand's reach should not have.
- A rule whose two halves of a push do not add up to zero, the share by count, moves a cloth by itself wherever push and spring fight.
- At a real scale the engine is too slow, and a thin cloth passes through itself.

## Open questions

Ideas, not tried:

- **Speed:** more substeps as the particles shrink, or a limit in m/s ([decision 018](../decisions/018-max-speed-in-meters-per-second.md)) with a check along the whole path (*continuous collision detection*).
- **The drift:** two particles that start closer than a diameter push only back to where they started, as in Vellum and Ten Minute Physics.
- **Layers:** keep the side between two particles of one body that are far apart along the cloth.
- **Slipping folds:** more friction between particles of one body?

## Sources

- Ten Minute Physics, [cloth](https://matthias-research.github.io/pages/tenMinutePhysics/14-cloth.html): the spring against folding across a shared edge.
- Houdini, [Vellum tips](https://www.sidefx.com/docs/houdini/vellum/vellumtips.html): particles that start too close.

## Next step

The T-shirt's limits wait for rigid bodies; which step comes next is still to choose.
