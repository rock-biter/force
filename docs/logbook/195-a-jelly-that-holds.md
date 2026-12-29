# 195 · A Jelly that Holds

*December 28, 2026 · 6 min read*

*What came after: the way chosen here did not hold up when the user looked at its demo. [Chapter 196](./196-a-material-not-a-pull.md) replaced it with a material, and decision 132 was rewritten. This chapter is left as it was told.*

**In short:** A soft body that holds its shape is built: `new SoftBody({ shape: { box: [0.6, 0.6, 0.6] }, stiffness: 0.4 })`. The engine fills the shape with particles and holds it with regions, three launches of the GPU a pass for every body together. It was dropped on every other thing of the engine, and what it does on each is in a table below. 512 cubes of 216 particles take 15 ms a step in Chrome, where the same cubes held by springs, as a soft body was until now, take 25. Four faults were found by measuring and cured on the way. Two demos, `jelly` and `soft-toys`.

## The story

**What is built.** A shape, `{ box }`, `{ ball }` or `{ surface }`, is filled with particles one diameter apart when the world starts. The particles are gathered in *regions*: a center every two diameters, each with the 26 particles around it. A step is cut into substeps, 2 here. In every substep, after the springs and before the contacts, the regions are gone over twice, two *passes* (`shapeRounds`, a setting of the world). A pass is three *launches* of a compute shader, one after the other:

1. **regions:** a thread for each region reads its particles and finds where the region is and how it has turned.
2. **wholes:** a thread for each body with a `firmness` does the same for the whole body, from the sums of its regions. `firmness` says how much the body resists bending as a whole, where `stiffness` says how firmly each region holds: a pull travels one region a pass, so a long body needs it to be firm.
3. **goals:** a thread for each particle takes the average of where its regions would have it, and goes a part of the way.

No thread writes what another reads in the same launch, so there are no groups, as the springs have ([decision 132](../decisions/132-a-soft-body-is-a-material-on-a-lattice.md), proposed; how it works: [theory](../topics/soft-body.md)).

**The first run** held a cube at 597 mm of 600 and brought it back from a drop of 3 m. Then the numbers were checked, and four things were wrong.

**1. Neighbours that push each other.** A cube of 216 particles of 1 kg, spinning at 3 radians a second with no gravity, drifted sideways along its axis: 2.3 kg m/s after 4 s, from nothing. Not the regions: with their volume off the drift was gone, and the script kept its momentum to the last digit. In the engine two particles of one cloth push each other when they touch, so that a folded cloth lies on itself. In a block, every particle touches its neighbours from the start. They kept the block from being pressed at all, and their pushes, averaged, do not add up to nothing. Now two particles of one such body push each other only once they are nearer than 0.6 of a diameter. Without any push at all a crate went between the particles of a soft cube and stayed inside it.

Only after this was a soft body soft: at `stiffness: 0.3` a cube dropped from 1 m is 396 mm high and 706 wide at its flattest; before, it stayed 600 mm high and wide.

**2. A rotation that lags.** The same cube lost 60% of its spin in a second. The way of finding a region's rotation that we took from the paper turns a guess toward the answer, and covers two thirds of what is left each time. It is done three times, so a part of what the body turned since the last pass is always missing, the goals stay behind the body, and the pull toward them brakes it. In its place, a step of Newton's method, which looks at how fast the error changes and lands on the answer almost at once from near; the paper's step stays for where Newton's cannot be trusted. The same cube now loses 10% of its spin a second. That 10% is the method's own: a particle goes straight for a substep and is pulled back onto its circle. With 4 substeps it loses 6%.

**3. A wobble that does not die.** Shape matching damps nothing, and a soft cube wobbled for as long as it was watched. The damping takes back, once a substep, a part of how much the body's deformation has changed. Its first form was unstable. For one particle, with e how far it is from its goal, p what the speed makes of it, s the stiffness and d the damping, it was e ← (1 − s)(p − d (p − p before)): with s near 0 and d = 0.9, each substep multiplies an error by −1.43, so it grows. The fault: it compared with what the speed had made of the particle in the substep before, not with where the particle was left. Compared with what the last pass left, it is e ← e + (1 − d)(e − e before): a speed that shrinks, stable for any d up to 1. A cube at `stiffness: 0.3` and `damping: 0.9` is at rest 1.3 s after it lands, 540 mm high and 625 wide.

**4. One pass is not enough.** With one pass a substep a firm cube at rest swelled by a tenth and more and its particles ran at 6 m/s, the fastest a particle is let go; with two, three or more it rests. A pass leaves regions that overlap disagreeing, and the contacts and the speeds of the substep work on that. `shapeRounds` is 2 at least.

**Against everything else.** A cube of 6 × 6 × 6 particles at `stiffness: 0.5` dropped from 40 cm onto each thing; "rests" is with a speed of 0 after 7 s:

| onto | what it does |
| --- | --- |
| the floor | rests, 556 mm high |
| a fixed box, a table (a rigid body of several parts), a capsule lying down | rests on it |
| a box free to move | the two rest, the box 1 mm aside, the cube 1 mm into it |
| a ball; a pyramid | slides off, and still moves on the floor, at 0.3 m/s off the ball and 0.6 off the pyramid |
| a ground with hills | stays on it, at 0.02 m/s |
| a ring as a mesh | falls into its hole and rests on the floor |
| a heap of 2000 loose particles | sits in it, 17 cm above the floor |
| a cloth held by two sides | the cloth holds it, 66 cm above the floor, still swinging |
| five taut ropes | goes between them to the floor: a rope can end inside the cube |

**Weights.** A crate on a cube of 216 kg at `stiffness: 1`, with 2 substeps: 200 kg sits 4 mm into its top, with the cube 28 mm lower; 1000 kg slides off. With 4 substeps 2000 kg stays. On a cube at `stiffness: 0.3` the 200 kg slide off. What gives is the push between a particle and a rigid body, which is shared by their masses ([particles meet bodies](../manual/particles-meet-bodies.md)).

**Time**, on a Mac M1, for 512 cubes, 110 592 particles, once fallen in a heap, with 2 substeps and 2 passes over the regions, or 3 over the springs:

| | ms a step |
| --- | --- |
| held by regions, Chrome 160 | 15 |
| held by regions, Safari 26.3.1 | 20 |
| the same cubes held by 13 springs a particle, Chrome | 25 |
| what one more pass over the regions adds | 0.5 |

After 15 s, 157 of the 110 592 particles still move faster than 10 cm/s.

**For who draws.** `world.particles.shapeBuffer` has, for each region, a matrix of 3 × 3 and a vector: how the region is turned, and where it is. `body.skin(points)` ties each point of a mesh to four regions, and a vertex shader does the rest, as for a skinned mesh with bones. The demo `soft-toys` draws doughnuts, balls and blocks of three.js this way; `jelly` draws the particles.

## What we learned

- A thing every part of the engine agreed on, that two particles of one body push each other, was wrong for a new kind of body. It showed as momentum from nothing, in a scene made to check momentum.
- A rotation found "nearly" is a brake: the goals of a body that spins must not lag.
- A damping must be checked with its algebra as well as in a scene: at 0.5 the unstable form looked fine.
- Being particles gave every meeting for free, and their limits with it.

## Decisions

- 132, then "A soft body holds its shape by regions", proposed; since rewritten as [a soft body is a material on a lattice of particles](../decisions/132-a-soft-body-is-a-material-on-a-lattice.md).

## Open questions

- A heavy crate on a soft body, with 2 substeps.
- A body that meets itself; a rope that cuts in.
- `pin`, `spring` and `world.tie` for a body given as a shape.
- Not on a phone. Not grabbed with `world.grab` in a scene.

## Next

For the user to choose.
