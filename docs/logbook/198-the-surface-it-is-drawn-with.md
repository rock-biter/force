# 198 · The Surface It Is Drawn With

*December 29, 2026 · 8 min read*

**In short:** A soft body was a shape filled with the world's particles: small grains meant a huge number of them, and everything touched it as an egg tray, not where it is drawn. Now it is a coarse lattice of its own, and whatever comes near is brought back to where it would be in the *undeformed* body, where the true surface is known. A grain of sand and a doughnut meet on the surface one sees, 0.2 mm off at the median while the doughnut is undeformed and 1 mm when it is bent, however coarse the lattice is. And how coarse it is can now be chosen: 512 cubes take from 5 to 23 ms a step, where there was only one way, in 19.

## The story

**What the user asked.** Two things did not convince them. "To have soft bodies full of particles puts a large constraint on the engine, which we had discarded for rigid bodies": with small particles a body is made of a great many. And "the collisions on the surface are not coherent with the surface, because they are made of particles". They asked to try the normals first, as our cloths do, then triangles, and to weigh what each costs.

**Measured before anything else.** A script comes down with a probe, a sphere 4 cm in radius, on a ball, a doughnut and a box, at 300 places each, and asks each way of touching where contact begins. How far is that from the true surface, in millimeters? Each cell goes from the best to the worst of six cases, the three shapes undeformed and bent:

| way | median error | 95 of 100 places are within |
| --- | --- | --- |
| the body's particles as spheres, as it was | 7 to 11 | 22 to 37 |
| each particle as a piece of a plane, along the surface's normal | 0 to 3 | 4 to 34 |
| the triangles between the outer corners of a lattice of 8 cm | 0 to 2 | 0 to 5 |
| the same triangles, with a lattice of 12 cm | 0 to 4 | 0 to 53 |
| the way below, with a lattice of 12 cm | 0 to 1 | 0 to 3 |

The normals are right in the middle of a face. At the edge of a box they blend two faces into a direction that is neither, 90 degrees off, and a grain of 1 cm between particles of 4 finds nothing under it in 11 to 24 places of 100. The triangles are good while the lattice is fine.

**The fourth way.** In 2011 McAdams and others, at Disney, simulated characters as a coarse lattice of cubes with the character's skin inside, and needed the skin to collide with itself. Their way, with a doughnut and a grain of sand:

1. Find which cube of the bent lattice the grain is in.
2. Where would that place of the cube be if the doughnut were undeformed? Each cube bends in a known way, so it can be undone.
3. An undeformed doughnut is a doughnut: how far its surface is from there, and which way is out, is known, as an SDF in a shader.
4. Bend that direction and that distance as the cube is bent.

The lattice bends the body; the surface is something else, inside it.

**So a soft body is no longer particles.** It is a lattice as wide as one likes, `cell`, that covers the shape: every cube the shape touches. The corners of the cubes are its *nodes*, and only they move. The vertices of the mesh one draws are carried by the nodes of the cube each is in. A world can have soft bodies and no particle at all.

Sand, ropes and cloths look for the surface as the grain above. For what is larger, the floor, a crate, another soft body, it is the soft body that asks: it has a few hundred *contact points* on its true surface, about one a cube, carried by the nodes too. Each asks how deep it is in the floor or in the crate, and in another soft body, or in a far part of its own when it is folded, in the four steps above.

**The first run,** a cube lying on the floor, was right. Then the faults, each found by a number. The engine cuts a step of 1/60 of a second in two *substeps*; in each it looks for contacts, bends the material and pushes.

- *A corner hung under the floor,* 74 cm with the softest material. A node with no contact point near it has nothing to hold it up. Every outer node now has one.
- *Cubes in a pile sank into each other,* 10 cm in a pile of four. The push that holds up a pile had to be found again from nothing in each substep, and there was no time for it. Our rigid bodies start from the push of the substep before. Done the same way, the pile stood; but a ball rolling on the floor went faster and faster, from 1 to 1.9 m/s: the contact points at its back, that were already rising, went on being pushed up, and that turned it.
- *A stiff cube trembled in the air.* A node at a corner of the lattice belongs to one cube, one inside to eight, so it weighed an eighth: a light node on a stiff spring is thrown from side to side by the same push. No node weighs less than half of one inside now.
- *Every other step, two bodies did not see each other.* Contacts were looked for where the bodies would be at the end of the substep; just pushed apart, they seemed to be leaving. Now they are looked for where the bodies are.
- *A cube stayed hooked to another by an edge,* 5 cm in, and neither moved. A contact point near an edge left through the nearest face, the one at the side. Now it leaves by the way opposite to where its own surface faces, which is how it came in.
- *A body that fell faster than 6 m/s trembled by itself.* A contact point that goes fast looks far, found cubes of its own body, and took them for a fold.

**Small steps.** The pile and the trembling had a second cure, better than the first ones. The soft bodies have launches of their own now, so they can have steps of their own: for them alone, each substep is cut in more *small steps*, and in each the material is solved once in place of twice. The article of the jelly cubes that chapter 196 follows does so, with 16 steps. For the same work, with two small steps in place of two rounds on the material, a cube stood still at 1600 kPa where it had trembled at 600. (A kilopascal, kPa, says how stiff a material is: 30 is a jelly, 300 a firm gel, 2000 a soft rubber.) With three, the default now, the piles stand with no memory in the contacts, so that was taken out, and the ball rolls slower and slower, as a soft ball does.

**A small ball on a soft cube** sank 3 cm between two points of the surface. So the rigid bodies look too: 8 places each, the corners of a crate or the center of a small ball, asked as a grain of sand is. 3 mm now.

**What it came to.** The scenes of chapter 197, on the GPU, at 100 to 150 kPa. The first two rows are how far a doughnut of 1 m ends from its own undeformed shape, on average over it:

| | as particles | now |
| --- | --- | --- |
| 12 doughnuts hit by the ball under the pointer, at 30 m/s: the median one | 15 to 17 mm | 6 mm |
| 60 doughnuts in a pile: the worst one | 103 mm | 47 to 50 mm |
| the heaviest crate that stayed on a cube of 216 kg, of those tried | 200 kg | 700 kg |
| a taut rope under a falling cube | cuts into it | the cube slides off whole |
| the stiffest material solved, with cells or particles of 8 cm | 460 kPa | 1660 kPa |
| how much slower a body spins after a second, from 3 radians a second | 10% | 3% |
| 512 cubes of 48 cm, a step in Chrome | 19 ms, 6 particles a side | 23 ms with 6 cells a side, 15 with 5, the default, 5 with 3 |

Against the arithmetic: under its own weight a column L high sags ρ g L² / 2E, with ρ its density, g gravity and E its stiffness, if nothing holds its base. A cube of 60 cm on a floor with no friction sags 16 mm at 100 kPa, where the formula says 17.7; 6 at 300, for 5.9; 2 at 1000, for 1.8. In Safari 26.3.1 the same scenes gave the same numbers.

It falls and rests on the floor, walls, a box, a ball, a capsule, a hull, a table of several parts, a mesh, hills, a ground that moves, sand and a cloth, as before.

## What we learned

- "Fill it with what we have" made the first soft bodies meet everything in a day, and it was also where every fault of theirs came from. The user named it.
- A surface and what bends it are two things. While they were one, each had to be as fine as the other.
- Half the faults were in *finding* contacts, not in pushing them. More pushes in each step had made nothing better while every other step found nothing to push.
- A cure can be taken out. The memory of the contacts was needed for an hour, until the small steps came.

## Decisions

- [132 · A soft body is a material on a lattice, met on its true surface](../decisions/132-a-soft-body-is-a-material-on-a-lattice.md), proposed: rewritten.

## Open questions

- Two round toys that lie on each other are 10 to 15 mm one in the other: two soft bodies meet at their contact points, and between two points nothing holds them. More points did not change it.
- Two toys that met at 7 m/s stayed one in the other once, in a heap of 60, before the fault of the fast fall was cured. Not seen in 16 heaps since: rarer, or gone.
- A crate of 1000 kg slides off a cube of 216 kg at 100 kPa, and one of 3000 goes into it. At 1000 kPa the cube holds 2000.
- A grain of sand caught under a heavy soft body stays partly in it.
- Bodies that lie still are solved as the others. A soft body cannot be tied, pinned or torn.
- Not tried on a phone.

## Sources

- McAdams, Zhu, Selle, Empey, Tamstorf, Teran, Sifakis, [Efficient Elasticity for Character Skinning with Contact and Collisions](https://media.disneyanimation.com/uploads/production/publication_asset/18/asset/elasticSkinning.pdf), 2011: the section on collisions, read.
- NVIDIA, [PhysX 5.5.1, Deformable Volume](https://nvidia-omniverse.github.io/PhysX/physx/5.5.1/docs/DeformableVolume.html): a mesh that simulates, in voxels, and another that collides: read for that.
- Teschner, Heidelberger, Müller, Pomeranets, Gross, [Optimized Spatial Hashing for Collision Detection of Deformable Objects](https://matthias-research.github.io/pages/publications/tetraederCollision.pdf), 2003: tetrahedra filed in a hashed grid; its first pages.
- Michael Modena, [[LAB] Squishies](https://casestudies.forged.build/lab-squishies/): read again for how its bodies touch.
- The script: [soft-body-surface.mjs](../topics/soft-body-surface.mjs). The scenes on the GPU: a page that is not in the repo, run in Chrome 160 with no window and in Safari, on a Mac M1.

## Next

For the user to open the two demos, `jelly` and `soft-toys`.
