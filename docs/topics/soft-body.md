# A soft body that holds its shape

*Theory · 11 min read · Updated January 2, 2027 · [Topic map](./README.md)*

**In short:** a jelly must come back to its shape after anything happens to it, be soft to the finger, still carry its own weight, and be touched where one sees it. FORCE bends it as a coarse *lattice* of cubes, each a piece of a rubber-like *material* with a stiffness in kilopascals, and finds what touches it on the true surface, by undoing the bend ([decision 132](../decisions/132-a-soft-body-is-a-material-on-a-lattice.md)). This page says how, what was measured, what was tried before, and where it stops.

## The idea

Put the shape in a crate of cubes, a few along each side, and throw away the cubes it does not touch. The corners of the cubes are the *nodes*: only they move. If a cube is sheared, stretched or pressed, it pushes its 8 nodes back, harder the more it is deformed and the stiffer the jelly is. What is inside a cube, a vertex of the mesh one draws or a point of the surface, is carried by the cube's nodes, by weights, as a vertex of a skinned mesh by its bones.

So there are two things: the lattice, which bends, and the surface, which is drawn and touched. The first can be coarse and the second as fine as one likes.

## How a small piece is deformed

A cube is cut into 5 tetrahedra, since a tetrahedron is the simplest solid: 4 corners, and one way to say how it is deformed. Take three of its edges at rest and the same three now. One matrix of 3 × 3 turns the first three into the second: **F**, the *deformation gradient*. For a tetrahedron that has only moved and turned, **F** is a rotation; scaled to twice its size, twice the identity.

Two numbers read from **F** say what matters, whatever the rotation:

- **√(|f₁|² + |f₂|² + |f₃|²)**, with f the columns of **F**: how much it is stretched, all directions together. √3 at rest.
- **det F**: its volume now over its volume at rest. 1 at rest, 0 if pressed flat, negative if turned inside out.

A *neo-Hookean* material, the usual one for rubber, has an energy made of these two, with two stiffnesses: µ against a change of shape, λ against a change of volume. Macklin and Müller (2021) wrote it as two *constraints* for each tetrahedron, the first number and det F − (1 + µ/λ), each with a *compliance*, a give, of 1 / (stiffness × volume of the tetrahedron). They are solved as our springs are, by XPBD: each moves the 4 corners along its gradient, by their 1 / mass. The det has a sign, so a tetrahedron inside out is pushed back through flat: such a body cannot stay inverted.

A user gives one stiffness, Young's modulus E, what a rod of the material resists a pull with, and how much it keeps its volume, the Poisson ratio ν: µ = E / 2(1 + ν), and λ = E ν / ((1 + ν)(1 − 2ν)) + µ. That last µ is of this form of the material: without it a body with ν = 0 fell into a point. At ν = 0.47, λ is 17 times µ.

**Solved together.** The first constraint always pulls a tetrahedron smaller, and the second holds its volume: at rest they balance. One after the other, each undoes a part of the other's work. The two are solved as one block of 2 × 2.

A cube the shape fills by a third is that much lighter and that much less stiff.

## One thread a cube

A thread of the GPU takes a cube: it reads its 8 nodes, solves its 5 tetrahedra one after the other, and writes the 8 back (`shaders/soft/soft-material.wgsl`). Two cubes that share a corner must not run in the same launch. Give each cube a color from whether its place in the lattice is even or odd along x, along y and along z: 8 colors, and two cubes of a color are two steps apart at least, so they share nothing. A pass is 8 launches, whatever the number of bodies.

The colors go forward in one pass and backward in the next. Always forward, each pass leaned one way, and a ball crept along the floor.

**The damping** is in the same thread. Of how far the 8 nodes went in this step, the move and the turn of the whole cube are left alone, and a part of the rest is taken back: the wobble dies, the flight and the spin do not.

## Small steps

A stiff material solved in one go and many passes trembles; solved in many small steps of one pass it does not, for the same work (Macklin and others, 2019). The soft bodies have passes of their own, so each substep of the world is cut in 3 for them alone, `softSteps`.

What limits the stiffness is one number: stiffness × cell × step² / mass of a node. FORCE solves no more than 2. With cells of 10 cm, the density of water, 2 substeps and 3 small steps that is 2600 kPa, a soft rubber; cells twice as wide, or twice the steps, 4 times that. Asked for more, a body is that stiff, and stable.

The lightest node decides. A corner of a lattice belongs to one cube and weighs an eighth of a node inside: a cube with corners so light trembled from 150 kPa on. No node weighs less than half of one inside.

## What it gives

A column of height L sags ρ g L² / 2E under its own weight, if nothing holds its base. A cube of 60 cm as dense as water, on a floor with no friction:

| stiffness | at rest, lower by | the formula |
| --- | --- | --- |
| 30 kPa | 49 mm | 59 |
| 100 kPa | 16 mm | 17.7 |
| 300 kPa | 6 mm | 5.9 |
| 1000 kPa | 2 mm | 1.8 |

The formula is for small changes, and at 30 kPa the cube is a tenth lower. On a floor that grips, the base stays as wide as it landed, and how much it sags depends on that: 33 to 55 mm at 30 kPa and 13 to 19 at 100, in the middle of the top or at a corner, let go from 0 to 2 m up, with cells of 6 to 12 cm.

## Where the surface is

A grain of sand comes near a doughnut that is bent, and pressed on one side. Where is the surface? Nobody knows, for the bent one. For the doughnut at rest it is known everywhere: a *signed distance field*, the SDF of GLSL raymarching. So (McAdams and others, 2011):

1. Which tetrahedron of the bent lattice is the grain in? Its four weights in it say so: all between 0 and 1.
2. The same weights on the corners at rest give the place of the grain in the doughnut at rest.
3. There the field says how far the surface is, d, and its gradient **g** the way out.
4. Both are bent back: the way out is **n** = **F**⁻ᵀ **g**, and the distance d / |**n**|.

A grain just outside takes the nearest tetrahedron, prolonged. The field is worked out for a ball and a box; for a mesh it is a 3D texture, 5 texels a cube, made on the CPU when the body is, one for all the bodies of a shape (`src/cage.ts`).

How far off, in millimeters, in the script [soft-body-surface.mjs](./soft-body-surface.mjs), for a ball, a doughnut and a box, a probe of 4 cm:

| | at rest, median | bent, median | bent, 95 of 100 |
| --- | --- | --- | --- |
| filled with spheres of 4 cm | 7 to 11 | 7 to 10 | 23 to 36 |
| the normals of those spheres, blended | 0 to 2 | 2 to 3 | 6 to 32 |
| triangles, cubes of 12 cm | 0 to 4 | 1 to 4 | 1 to 53 |
| the field, cubes of 12 cm | 0 | 1 | 2 to 3 |

**Who looks for whom.** Particles look for the bent cubes, filed in a hashed grid as Teschner and others (2003) did with tetrahedra. The surface of a soft body has points, one near every outer node and more where it is round, each a small ball that touches the surface from inside: those meet the ground, the walls, hills, a mesh and the rigid bodies, and look for the cubes of the other soft bodies and for the far cubes of their own, which is a fold. Rigid bodies look too, with 8 places each, since between two points a small ball sank.

**Which way out.** The nearest face, but for the point of a surface near an edge: there the nearest can be the wrong side, and a cube stayed hooked to another. It goes back along its own normal, the way it came from.

## Many contacts at once

Each contact works on the nodes as they were when the pass began, and a node can be pushed by twenty. Each takes the node for lighter than it is, by the sum of the weights of all its contacts on it: *mass splitting* (Tonge and others, 2012, share by the number; by the weights a patch as deep everywhere comes out in one pass). What one body gets the other loses, whatever the number.

A contact is found once in a substep and pushed in every small step. It is looked for where the bodies are, and kept if they come near enough in the substep: looked for where they would be at the end, two bodies just pushed apart seemed to be leaving, and one step in two found nothing.

## Firmness

`firmness` pulls each node toward where it would be if the whole body had only moved and turned. The turn is the rotation nearest to Σ m (**x** − **c**)(**r** − **c₀**)ᵀ, over the nodes now and at rest, found by a step of Newton from the one before (`soft-turn.wgsl`), with the step of Müller, Bender, Chentanez and Macklin (2016) where the matrix does not allow it. What is held (`pin`, [decision 134](../decisions/134-a-soft-body-is-held-by-a-region.md)) counts 100 times the rest in both sums, so the held part says where the whole is. It reaches from end to end of a body at once, where the material hands a push on from cube to cube.

## Held by something that moves

An antenna on a car, a load that hangs from a jelly: `pin` takes a rigid body too ([decision 135](../decisions/135-a-rigid-body-can-hold-a-soft-one.md)). In every small step (`soft-carry.wgsl`):

1. The held nodes are put on the body, where it is by then.
2. The material and the contacts pull at them, as at any other node. To the solver each is up to 8 times heavier than it is, since it cannot give way alone: that says how the pull is shared, and adds no weight.
3. How far each was pulled, times the mass it was taken for, is a push on the body. The body and its nodes are one stiff thing: the pushes, and how far from the center each acts, give one move and one turn.
4. The nodes are put back on it, and the body keeps the speed.

The mass of the held nodes counts as the body's, at its center, so a body does not tip under what it holds off its center, only under what hangs from that. `firmness` pulls the free nodes only, and the opposite of all it did goes to the holder. What stands in the holder at the start, or within a cell of it, does not meet it: the contact would push out what the hold puts back, at every step.

The check is the momentum of the two together, with no gravity, which should not change: 77.1 kg·m/s, and 74.9 after 16 s, for 45 kg of jelly on a crate of 100. The 3% is not explained.

One more source is [NatuPy](https://github.com/mino-minomushi/NatuPy), soft tissue on the chest of an avatar *(its docs and most of its paper read, not run)*. It is no simulation: a formula of five moving numbers, fitted to a finite element one and compared with that only, for one form of body, and nothing can touch it. One thing in it is for us, not built: **a skin that pulls only when it is taut,** softer first and stiffer after, so that the inside can be soft and not stretch too far.

## Drawn with the weight in it

A character is drawn with its soft parts hanging. Taken as the shape at rest, they hang a second time: those of a mannequin, at 3 kPa, 21 mm lower. The shape with no load is wanted, and only the loaded one is known: an *inverse* problem. Medicine has it with every scan, since a heart is never seen without blood in it.

The way most used there is Sellier's ([Barnafi, Regazzoni and Riccobelli](https://arxiv.org/abs/2312.11477), 2023, tell it and others): let the body give under the load, see how far each point went from where it should be, move the shape at rest a part of that the other way, again until nothing moves. It needs the simulation only. We had come to the same rounds by ourselves, with 0.8 of the way: 21, 6.1, 2.3, 2.0, 1.6, 0.5 mm. It may not end when the load is large for the stiffness, and the problem may have no good answer at all: the shape found can go through itself. The page does it, in [`flesh.ts`](../../examples/kit/flesh.ts), not the engine ([chapter 208](../logbook/208-drawn-with-the-weight-in-it.md)).

## The ways tried, in one table

A block of 6 × 6 × 6 particles, 2 substeps of 3 passes, in a script (`soft-body-lab.mjs`, `soft-body-scenes.mjs`, `soft-body-material.mjs`):

| | springs | tetrahedra and volume | neo-Hookean, vertex by vertex | regions | the material, as constraints |
| --- | --- | --- | --- | --- | --- |
| dropped from 3 m, tetrahedra inside out at the end | 375 of 625 | 0 | 0 | 0 | 0 |
| thrown flat on a plane, comes back | no | yes | yes | yes | yes |
| soft and able to stand, by one number | no | no | not with 3 passes | no | yes |
| launches of the GPU a pass | 27 | 55 | 5 | 2 | 8 |

*Regions* are *shape matching* (Müller, Heidelberger, Teschner and Gross, 2005; NVIDIA Flex makes soft bodies this way): each handful of neighbours is pulled a part of the way to where it would be if it had only moved and turned. It was built first, and could not be both soft and able to stand ([chapter 196](../logbook/196-a-material-not-a-pull.md)). The material was then laid on the world's own particles ([chapter 197](../logbook/197-a-doughnut-through-itself.md)), before it had a lattice of its own ([chapter 198](../logbook/198-the-surface-it-is-drawn-with.md)).

## What the other engines do

Read from their code and docs ([notes](./soft-body-engines-notes.md), and on the methods [here](./soft-body-methods-notes.md)): Flex and Obi use shape matching in clusters of particles; Jolt and Bullet springs with a volume for each tetrahedron or a pressure; PhysX 5 finite elements on voxels cut in 5 or 6 tetrahedra, with a second mesh, finer, for what touches; Unreal finite elements; Rapier, since 2026, tetrahedra with three solvers, met by the triangles of their boundary. The article this came from, [[LAB] Squishies](https://casestudies.forged.build/lab-squishies/), solves the same material on the CPU at 16 steps, on a cage pulled to 8 mm from the skin it draws, vertex against triangle.

## Where it stops

- **Between two points of its surface** a body can be crossed a little: two round toys at rest are 10 to 15 mm into each other with cells of 9 to 14 cm.
- **A much heavier rigid body slides off:** 700 kg stay on a cube of 216 at 100 kPa, 1000 do not.
- **A thin part** bends as if it were a cell thick.
- **Spin is lost:** 3% a second at 3 radians a second, 21% at 10, since a node moves along a straight line in a step.
- **A grain caught** between a heavy soft body and the floor stays partly in the body.
- **Time:** 512 bodies of 125 cubes, 15 ms a step on a Mac M1, and bodies at rest are solved as the others.
