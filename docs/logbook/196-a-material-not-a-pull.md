# 196 · A Material, Not a Pull

*December 29, 2026 · 6 min read*

*What came after: The material described here stayed; the particles it was laid on did not. [Chapter 198](./198-the-surface-it-is-drawn-with.md) gave a soft body a lattice of its own, and decision 132 was rewritten. This chapter is left as it was told.*

**In short:** The user opened the demo of the soft bodies of chapter 195 and saw doughnuts that stay crumpled and toys that go into each other, and pointed to an article that makes its jelly another way. Both faults were real, and the first came from the method chosen. What holds a soft body is now a rubber-like material with a stiffness in kilopascals, as in the article, solved on the GPU. In a heap, a doughnut of 1 m at 100 kPa ends 61 mm from its shape, where it ended 154 mm from it and folded onto itself.

## The story

**What the user saw.** "Doughnuts that stay crumpled, objects that go into each other", in the demo `soft-toys`, and a link: [[LAB] Squishies](https://casestudies.forged.build/lab-squishies/), seven jelly cubes in a browser. Chapter 195 had called the soft bodies done on one picture of that demo and on scenes of cubes.

**Words first.** A soft body here is a shape filled with particles, small spheres, placed on a *lattice*: in rows, columns and layers, one diameter apart. A step of the engine is cut into *substeps*, small steps of their own, 2 here; in each, a method goes over its work a few times, a *pass*. On the GPU a pass is one or more *launches* of a compute shader, which runs one *thread* for each thing it works on. A *constraint* is a rule about a few particles, say two that must stay 10 cm apart, and solving it means moving them until it holds, more or less firmly: its *give*. XPBD is the method our springs are solved with, constraints with a give.

**The fault in numbers.** The heap of the demo, 24 toys of three.js, without a screen: for each toy, lay its shape at rest over it as well as it fits, and measure how far its particles are from that, on average. A toy that only moved and turned gives 0.

There are 8 toys of each kind, and the number given is the median of the 8.

| after 10 s, with the settings of the demo | doughnuts | balls | blocks |
| --- | --- | --- | --- |
| mm from their shape, median | 154 | 44 | 20 |

And over all 24 toys: 531 pairs of particles of one toy pressed together that stood far apart at the start, and no pair of particles of two toys pressed together.

So the doughnuts, 1 m wide, were crumpled and folded onto themselves, at rest. And no particle of a toy was in another toy: the toys went into each other only as they were drawn. A shape was filled with every point of the lattice inside it, and a lattice does not follow a surface: the sphere of an outer particle could stand out of the surface that is drawn by up to its radius, 4 cm, or stop that far short of it.

**Why they crumpled.** The method of chapter 194 pulls each particle a part of the way back to where its *region*, a handful of particles, would have it. The demo wanted soft toys, so it asked for a small part: 0.35 of the way in each step. That part is all that holds a body up against its own weight, too. A pull that is soft to the finger is too soft for gravity, and no number is right for both. The script of chapter 194 had no scene where a body had to be soft and stand.

**What the article does.** It treats the jelly as a *material*. The body is cut into tetrahedra, and each tetrahedron resists two things: a change of its shape, by a stiffness µ, and a change of its volume, by a stiffness about 30 times larger. That is a *neo-Hookean* material, the usual one for rubber, written as two constraints for each tetrahedron by Macklin and Müller in 2021. They are constraints of XPBD, as our springs are: each moves the corners of its tetrahedron, with a give that comes from the stiffness. A stiffness of a material is in pascals (E below, Young's modulus, which µ and the other follow from), and says both things at once: how much a finger sinks in, and how much the body sags. The article solves it on the CPU, 16 substeps in every frame, for 7 cubes.

Chapter 194 had tried this material by another method, which moves one particle at a time to where the forces on it balance, and found it far too soft with the 3 passes we give it. It had not tried it as constraints.

**The script again**, with the material as the article has it, and a block of 6 × 6 × 6 particles of 1 kg, 10 cm apart. How many millimeters lower than its 600 it is at rest, by substeps × passes (2 × 4 is 2 substeps of 4 passes). The last column is what the physics of a column under its own weight says, ρ g L² / 2E: its density, gravity, the square of its height, over twice its stiffness.

| | 2 × 2 | 2 × 4 | 4 × 2 | 16 × 1 | ρ g L² / 2E |
| --- | --- | --- | --- | --- | --- |
| the material at 100 kPa | 20 | 19 | 16 | 15 | 18 |
| at 1 MPa | 2 | 2 | 3 | 2 | 2 |
| regions, half the way a substep | 32 | 30 | 8 | 1 | it has none |

For this block the material gives what the physics says within 3 mm, whatever the substeps. The regions give what the substeps make of them.

**Two things the script found before the GPU did.**

- The two constraints of a tetrahedron must be solved together, as a block of 2 × 2, which is what the article does. One always pulls the tetrahedron smaller, the other holds its volume: one after the other they undo each other, and at 1 MPa the block at rest stood 641 mm tall, 41 more than its own height.
- A material can be too stiff for the substep. What decides is one number: stiffness × spacing of the particles × substep² / mass of a particle. A block with every particle put on one plane came back to its shape up to 6.9, and did not from 8.7, whatever the passes. The engine solves no stiffer than 5, to stay clear of that: 460 kPa for particles of 4 cm as dense as water with 2 substeps. A body asked to be stiffer is solved as if 460 had been asked.

**On the GPU.** The particles of a shape are on a lattice. A cube of the lattice, 8 particles, is cut into 5 tetrahedra, and one thread solves the 5 of its cube, reading and writing its 8 particles. Two cubes that share a corner must not be solved in the same launch: cubes are sorted into 8 *colors* by whether their place is even or odd along x, y and z, and two of a color share no corner. So a pass over the material is 8 launches, for all the bodies of a world together ([decision 132](../decisions/132-a-soft-body-is-a-material-on-a-lattice.md), rewritten). The regions of chapter 195 stay for three smaller things: the damping, which stops a body's wobble; `firmness`, an option that pulls a body back as a whole, for one firmer than the material can be; and drawing a mesh on a body.

**The surface.** The particles within a diameter of the surface are now moved until their spheres touch it from inside. A toy meets the others where it is drawn. A ball is round: let down on the floor it stays where it lands. Before, its outside was the steps of the lattice, and it rolled 20 cm on them.

**Faults on the way.**

- *The same order every pass.* With the 8 colors always from the first to the last, each pass leaned the same way, and a ball let down on the floor crept half a meter before it rested.
- *The order turned round every substep,* the first cure tried: a body at rest went between two answers, one a substep, and its particles never stopped.
- What is kept: of the 2 passes of a substep the first goes from the first color to the last and the second from the last to the first, and every substep does the same. The ball stays.
- *Neighbours pushed apart for ever.* Chapter 195 let two particles of one body push each other once nearer than 0.6 of a diameter. The particles moved to fit the surface are nearer than that from the start. Two particles of one soft body now do not push each other at all: the material keeps its volume, which the regions did not.

**What it does now.** A cube of 60 cm, 216 particles, 216 kg, at 100 kPa unless said; "wide" is its width along x:

| the scene | what was measured |
| --- | --- |
| at rest, 100 kPa | 583 mm high (the physics: 582), 609 wide |
| at rest, 30 kPa | 553 mm high, 633 wide |
| dropped from 1 m, 100 kPa | 440 mm high and 699 wide at its flattest; at rest after 1.5 s |
| asked for 1 kPa, 5 MPa and 100 MPa, dropped from 3 m | at rest each time; the last two are solved at the limit |
| a crate of 200 kg on it | held, 3 mm into its top; the cube 543 mm high |
| a crate of 1000 kg, of 2000 kg | slides off; no particle under the floor, where earlier in this step 2000 kg pushed some 102 mm under |
| thrown at 1 m/s spinning at 3 radians a second, no gravity | its 216.0 kg m/s kept after 4 s; a tenth of its spin lost a second, as in chapter 195 |

The heap of the demo again, after 10 s:

| what holds the toys | doughnuts, mm from their shape (median) | balls | blocks | pairs of particles of a toy folded together |
| --- | --- | --- | --- | --- |
| regions, 0.35 of the way a step | 154 | 44 | 20 | 531 pairs |
| the material, 100 kPa | 61 | 11 | 4 | none |
| the material, 300 kPa | 19 | 5 | 2 | none |
| the material, 30 kPa | 140 | 27 | 12 | 287 pairs |

At 30 kPa a doughnut of 1 m is a jelly too soft to carry itself: that is the material, and the number says so before the scene does.

A cube dropped on each other thing rests on the floor, a fixed box, a box free to move, a capsule, a table of several parts, a ground with hills, a heap of loose particles and a cloth; it slides off a ball and rests; it falls into the hole of a ring given as a mesh and rests; off a pyramid it still moves after 7 s; five taut ropes cut into it.

**Time**, for 512 cubes, 110 592 particles, on a Mac M1, with 2 substeps of 2 passes, in Chrome 160 once the cubes have fallen in a heap unless said:

| | ms a step |
| --- | --- |
| the material at 300 kPa | 18 |
| the regions of chapter 195, as firm as they go | 15 |
| springs | 25 |
| the material at 100 kPa, 8 cubes high | 33 |
| the material at 300 kPa, in Safari 26.3.1, while they land | 23 |

A heap of softer cubes is pressed closer, more particles touch, and our guess is that this is what the 33 are: the passes over the material are the same.

## What we learned

- "Done" was said on scenes of cubes and one picture. The user opened the demo and saw at once what no scene had: a thin shape, soft, in a heap.
- A setting that is a share of the way has no meaning a user can use. A stiffness in pascals can be looked up, and checked against a formula.
- The lack of passes, which made the material useless one particle at a time, did not hurt it as constraints at the stiffness of a jelly: a soft constraint is nearly solved in one go.
- A new push between neighbours, added in a hurry for one scene, broke the next method.

## Decisions

- [132 · A soft body is a material on a lattice of particles](../decisions/132-a-soft-body-is-a-material-on-a-lattice.md), proposed: rewritten, as the first form was never accepted.

## Open questions

- A rigid body much heavier than the soft one under it slides off.
- A body does not meet itself; a taut rope cuts in.
- A part of a shape thinner than two particles gets no particle, and nothing says so.
- The demos were looked at in Chrome without a window, at four moments, with the pointer moving. Not by the user yet, not on a phone.

## Sources

- Michael Modena, [[LAB] Squishies](https://casestudies.forged.build/lab-squishies/), December 4, 2026: read in full.
- Macklin, Müller, [A Constraint-based Formulation of Stable Neo-Hookean Materials](https://mmacklin.com/neohookean.pdf), 2021: the formulas, from the notes of chapter 194.
- The script: [soft-body-material.mjs](../topics/soft-body-material.mjs), with [soft-body-lab.mjs](../topics/soft-body-lab.mjs).

## Next

For the user to look at the two demos.
