# 194 · Four Ways to Hold a Jelly

*December 28, 2026 · 4 min read*

*What came after: the way chosen here did not hold up when the user looked at its demo. [Chapter 196](./196-a-material-not-a-pull.md) replaced it with a material, and decision 132 was rewritten. This chapter is left as it was told.*

**In short:** The user asked for soft bodies: a jelly, a rubber ball, a toy from a 3D model, working with everything else in the engine. Before building, four ways of holding the shape of a block of particles were read about and then tried on the same scenes in a script. The one chosen is *shape matching* in overlapping regions, as NVIDIA Flex does: small groups of particles, each pulled back as a whole to the shape it had at the start. Nothing of the engine changed in this step.

## The story

**Where we were.** A `SoftBody` is particles and the springs between them, laid out by whoever uses the engine ([decision 089](../decisions/089-a-soft-body-of-ones-own-and-ties.md)). The manual said what it lacked: "The engine adds nothing of its own, no pressure and no volume." A cube needs diagonals through its faces and its middle to stand at all.

**What others do.** Two readings ran side by side, each by an agent with no other task, on the methods ([notes](../topics/soft-body-methods-notes.md)) and on the engines ([notes](../topics/soft-body-engines-notes.md)). In short:

- **Flex and Obi:** particles in clusters, each cluster pulled back to its shape as a whole (*shape matching*).
- **Jolt and Bullet:** springs, and a volume kept for each tetrahedron or a pressure for the whole body.
- **PhysX 5 and Unreal:** a material on tetrahedra, with finite elements.
- **Rapier,** since September 2026: tetrahedra with three solvers to choose from.
- **On the web with WebGPU:** two projects, neither with rigid bodies that push back.

**Words first.** A step of the engine is cut into *substeps*, small steps of their own. In each, a method goes over all its work a few times: a *pass*. On the GPU a pass is one or more *launches* of a compute shader, and a launch costs time whatever it does. Springs need many: two springs that share a particle cannot be solved in the same launch, so they are sorted into *groups*, a launch each.

**The four ways.**

- **Springs** along the axes of the block, across its faces and through its cells: what a `SoftBody` is today.
- **Tetrahedra and volume:** the block is cut into tetrahedra, 5 for each cube of 8 particles, 625 in all. Their edges are springs, and each tetrahedron is also kept at its volume.
- **Neo-Hookean:** each tetrahedron is a piece of a material with a real stiffness, in pascals (a *neo-Hookean* material is the usual one for rubber), solved one particle at a time. It is the method our rigid bodies are solved with, *vertex block descent*.
- **Regions:** a *region* is a particle and the 26 around it. At every pass each region finds where it would be if it had only moved and turned, which gives each of its particles a *goal*, the place it would have in the shape at rest; the particle goes there.

**The script.** A block of 6 × 6 × 6 particles of 1 kg, 10 cm apart, so 600 mm a side, with 2 substeps and 3 passes each, as our springs have. The four are written to do what the GPU would do. "Inside out" counts the tetrahedra of the block whose volume has changed sign: a body crumpled for good. In the pressed scene a lid comes down to half the height of the block: a body that keeps its volume must get wider. The beam is 4 × 4 × 10 particles held by one end, and the less its tip hangs the firmer the method is.

| | springs | tetrahedra and volume | neo-Hookean | regions |
| --- | --- | --- | --- | --- |
| at rest on the floor: height, of 600 mm | 595 | 595 | 586, still moving | 592 |
| dropped from 3 m: inside out at the end, of 625 | 375 | 0 | 0 | 0 |
| every particle put on one plane: comes back | no | yes | yes | yes |
| pressed to half its height: width, from 600 mm | 658 | 934 | 805 | 985 |
| a beam held by an end: how far its tip hangs | 104 mm | 143 mm | 567 mm, falling | 317 mm |
| launches of the GPU a pass | 27 | 55 | 5 | 2, and 3 with the whole body below |

**What it says.** The springs of today fail the two scenes that matter most: a cube that lands hard stays crumpled. Tetrahedra with a volume recover, at 55 launches a pass. The material has real units, but 3 passes are far too few for it: a beam of a material ten times stiffer hung as low (632 mm against 567), so what one sees is the lack of passes and not the material, and it never comes to rest. Regions recovered in every scene tried, cost two launches for all the bodies of a world together, and need no groups: a launch reads the particles and writes one row for each region, or reads the regions and writes one particle each, so no two threads of the GPU write the same thing.

**Three things added to the method of the papers,** each tried in the script first:

- A particle in several regions gives each a share of its mass. Then the pulls on a body add up to nothing, by the arithmetic: the next chapter measures it.
- The goal of a region grows by what the region has lost of its volume, within bounds. A goal that stretches with the body, as the first paper has, blew up when the body was soft.
- The whole body as one more region, made from the sums of the others. A pull reaches from end to end in one pass. With a goal that is four fifths what the regions say and one fifth what the whole body says, the beam's tip hangs 1 mm.

## What we learned

- Springs alone cannot hold a volume: a spring is as happy inside out.
- A method with real units is only as good as the passes it gets. With ours, it was the softest of the four.
- Shape matching cannot stay inverted, since its goal is always a rotation of the shape at rest.
- A pull travels one region a pass: what makes a body firm with few passes is a region as large as the body.

## Decisions

- 132, then "A soft body holds its shape by regions", proposed; since rewritten as [a soft body is a material on a lattice of particles](../decisions/132-a-soft-body-is-a-material-on-a-lattice.md).

## Open questions

- Regions have no material: what stiffness means is for the next chapter to measure.
- The script has no rigid bodies and no other particles: what a crate does to such a body is not in it.

## Sources

- Müller, Heidelberger, Teschner, Gross, [Meshless Deformations Based on Shape Matching](https://matthias-research.github.io/pages/publications/MeshlessDeformations_SIG05.pdf), 2005.
- Müller, Bender, Chentanez, Macklin, [A Robust Method to Extract the Rotational Part of Deformations](https://matthias-research.github.io/pages/publications/stablePolarDecomp.pdf), 2016.
- Rivers, James, [FastLSM: Fast Lattice Shape Matching for Robust Real-Time Deformation](http://www.alecrivers.com/fastlsm/), 2007.
- The rest, with how much of each was read: the two pages of notes.
- The script: [soft-body-lab.mjs](../topics/soft-body-lab.mjs) and [soft-body-scenes.mjs](../topics/soft-body-scenes.mjs).

## Next

Build it on the GPU, and measure it against everything a particle meets.
