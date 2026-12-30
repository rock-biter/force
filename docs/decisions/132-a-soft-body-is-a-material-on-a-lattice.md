# 132 · A soft body is a material on a lattice, met on its true surface

*Accepted · December 29, 2026 · Proposed by Claude; the user accepted it after trying the demos. They had asked for soft bodies built and working with every other shape, saw two faults in the demos of the first forms, and then asked for bodies that do not have to be filled with the world's particles and that are touched where they are drawn ([chapters 194](../logbook/194-four-ways-to-hold-a-jelly.md) to [198](../logbook/198-the-surface-it-is-drawn-with.md)). Rewritten twice on the way: first shape matching in regions, then this material on a lattice of the world's particles. After the user looked at the demos, the rule on which side a point leaves by was added ([chapter 199](../logbook/199-never-out-of-the-far-side.md)).*

**Decision:** a soft body that holds its shape will be a lattice of cubes of its own size that covers its shape, where each cube is a piece of a rubber-like material; and everything will meet it on the surface it is drawn with, found by bringing what is near back to where it would be in the body at rest and reading there how far the surface is. It is no particles: `new SoftBody({ shape, cell, stiffness })`.

## Why

Filled with the world's particles, a body of a given size cost more the smaller the grains of the world were, by the cube: 216 particles of 5 cm for a box of 60 cm, 27 000 of 1 cm. We had not wanted that for rigid bodies ([decision 053](./053-rigid-bodies-as-blocks-after-the-particles.md)). And it was touched as an egg tray: measured in a script, 7 to 11 mm from the surface it is drawn with at the median, 23 to 37 at the 95th of 100.

Four ways to meet the true surface, a probe of 4 cm on a ball, a doughnut and a box, at rest and bent, how far off in millimeters ([the script](../topics/soft-body-surface.mjs)):

| | median | 95 of 100 | what else |
| --- | --- | --- | --- |
| spheres, as it was | 7 to 11 | 22 to 37 | up to 24% of the places missed by a grain of 1 cm |
| the normal of the surface, as our cloths | 0 to 3 | 4 to 34 | 90° off at the edges; the same misses |
| triangles between the outer corners, cubes of 8 cm | 0 to 2 | 0 to 5 | with cubes of 12 cm, 32 to 53 on the doughnut |
| the distance read at rest, cubes of 12 cm | 0 to 1 | 0 to 3 | the same with cubes of 8 |

The last does not depend on how large the cubes are. So the lattice can be as coarse as the bending wants: 512 cubes of 48 cm take 23 ms a step with 6 cells a side, 15 with 5, 5 with 3, on the same surface. With particles they took 19 at 6 a side.

## What is chosen with it

- **The lattice** covers every cube the shape touches, also by a corner. `cell`, in meters, says how wide a cube is; by default a quarter of the thinnest side, and a fifth of the longest at least. A cube partly full is that much lighter and that much softer. No node weighs less than half of one inside: with an eighth of the mass at its corners a cube trembled from 150 kPa on.
- **The material** is the one of the form before: five tetrahedra a cube, a constraint on shape and one on volume solved together (stable neo-Hookean, Macklin and Müller 2021), one thread a cube, 8 colors. λ is the λ of the formulas plus µ: without it a body that keeps no volume collapsed, and with it a column sags as its formula says at every stiffness tried.
- **Small steps of their own:** each substep of the world is cut in 3 for the soft bodies alone, `world.set({ softSteps })`, one pass of the material in each. For the same work, twice the steps with half the passes held a cube of 1600 kPa still where it had trembled at 600. The limit is stiffness × cell × step² / mass of a node = 2: 2600 kPa with cells of 10 cm, 2 substeps and the density of water, where it was 460.
- **The surface** is a signed distance: worked out for a ball and a box, read from a 3D texture for a surface of triangles, 5 texels a cube, one for all the bodies of the same shape.
- **What meets it, and how:** a particle, of sand, a rope or a cloth, is looked for in the deformed cubes. The body itself has points on its surface, about one a cube and more where it is round, that meet the ground, the walls, hills, a mesh, the rigid bodies, the other soft bodies and its own folds. And the rigid bodies look for the soft ones with 8 places each: corners, or the center of a small ball.
- **A contact is found once a substep and pushed in every small step.** Found where the bodies are as the substep begins, with how fast they come to each other. Many contacts on a node share its mass by how much each weighs on it.
- **A point of the surface leaves a rigid body on the side its own body is on.** The shortest way out can be the far face, for a crate that comes fast or a thin plate: the point is then taken through it, back to the side it came in by, and the two part at 3 m/s at most. Without it a crate at 20 m/s ended inside a ball 36 times of 36, and a soft cube that fell on a crate went around it 49 of 49; with it none, for the same time.
- **A soft body goes one cube a substep at most,** 14.4 m/s with cells of 12 cm and 2 substeps. At two cubes it goes through a plate of 2 cm.
- **No particles needed:** a world made without `particles` holds soft bodies.
- **Drawing:** `body.skin(points)` and `world.softBuffer`. A mesh follows the nodes, so what is drawn is what is touched.

## Not chosen

- **Larger spheres in place of the particles:** fewer, but a rougher egg tray, up to 59 mm off with spheres of 6 cm, and one grid of cells for grains and large spheres together reads far too many grains.
- **The normal of the surface, as our cloths do.** The user's first wish. Good in the middle of a face. At an edge the normals of two faces blend into one that is neither, and it still needs particles as small as the grains.
- **Triangles.** The user's second. Better than the normals; but about two to a cube, only as good as the lattice is fine, and a thing that got past one finds nothing that pushes it back. It is what Rapier and the article do.
- **A skin with pressure and no inside:** a balloon and not a jelly: pressed in one place it swells everywhere, and a doughnut would sag.
- **Memory of how hard a contact pushed,** as our rigid bodies have: it held piles before the small steps did, and it made a rolling ball go faster and faster. With the small steps it was no longer needed.

- **More substeps against fast crates:** they move the speed at which it fails and cost 70 to 80% more. They are still what is left for a crate that goes farther than its own thickness in a substep.
- **A limit to the speed of rigid bodies:** it would have to be about 7 m/s for a crate of 20 cm.
- **A way out for the whole rigid body** once its center is in the soft one: it frees what begins inside, which the rule on the points does too; it needs the inner cubes to be looked for, 6% more time, and with small crates it was sometimes worse.

## Consequences

- A soft body has no particles: no `tie`, no `spring`, no `pin` (since [decision 134](./134-a-soft-body-is-held-by-a-region.md) it has one, by a region), and it is not in `world.particles`. `world.grab` holds it.
- The first launch of a shape from a mesh takes time on the CPU, 30 to 150 ms for the toys of the demo, for its distances.
- A mesh must be closed. A part thinner than a cell is there, and bends as if it were a cell thick.
- Between its points a body can be crossed a little: two round toys at rest are 10 to 15 mm into each other with cells of 9 to 14 cm.
- A crate of 700 kg stays on a cube of 216 kg at 100 kPa and one of 1000 slides off; at 1000 kPa one of 2000 stays. One of 3000 went into the cube of 100 kPa.
- A body that spins loses 3% of its spin a second at 3 radians a second.
- A rigid body that goes farther than its own thickness in a substep can still get inside: a crate of 10 cm at 20 m/s, one of 20 at 30. With 4 substeps they did not.
- Two soft bodies that hit too fast for their stiffness stay one in the other: at 30 kPa and 14 m/s, at 100 kPa and 28.
- A particle under a rigid body, in a world with ropes or cloths, no longer goes through the ground where all have the world's radius: found with the form before this one, and kept.

## Revisit if

A soft body must be tied or torn, a rubber stiffer than the limit is wanted with 3 small steps, or bodies at rest cost too much: they are solved as the others.
