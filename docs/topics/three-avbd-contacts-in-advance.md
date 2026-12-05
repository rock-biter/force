# three-avbd: particle pairs and fast bodies

*Reading notes · sbobyn, 2026 · [three-avbd](https://github.com/sbobyn/three-avbd) at commit `54a0fce` · [Topic map](./README.md)*

**In short:** three-avbd looks for contacts once, at the start of a step. For what moves too far in one step it makes the contact in advance, with the gap written inside it, so the contact does nothing unless the step would close that gap. One trick, used for particles against particles and for fast rigid bodies.

What we read: `wgsl-self-collision.ts` and `wgsl-particle-ccd.ts` in full; the header and the last pass of `wgsl-ccd.ts`; `CLOTH_DESIGN.md` §4 and its notes D3-7 and D3-11; `WORLD_COLLIDERS_DESIGN.md` §5; the "Particle CCD" section of `API.md`; two findings of 2026-12-04 in `FINDINGS.md`. All measures are theirs, on one machine (M4 Max). We ran nothing.

## The question it answers

A step of 1/60 s is a photo. Two things that are apart in one photo and past each other in the next were never seen touching: [tunneling](./README.md). Their cloth dropped edge-on at 60 Hz folded through itself, and a box at 17 m/s went through a floor 1 m thick. The usual cures are a smaller step, or following the whole path (*continuous collision detection*, CCD). Can it be done without either, and without looking for contacts again inside the step?

## The key idea

**A contact made in advance.** three-avbd is built on AVBD (Augmented Vertex Block Descent), the method of our crates. Inside a step its *solver*, the part that moves the bodies until nothing overlaps, goes over the contacts several times: the *rounds*. At each round it asks every contact one question: with the bodies where they are now, how deep is the overlap? No overlap, no push. So a contact can be made between two things that do not touch yet, as long as it stores how far apart they were. During the rounds the things move; the contact pushes only from the moment the gap is gone. This is a *speculative contact*.

One detail is theirs. AVBD does not repair all of what it finds wrong at the start of a step: it multiplies that distance by 1 − α and leaves the rest for later, so that a deep overlap is not thrown out all at once. The same rule would shrink a stored gap, and the contact would push too early. So they store the gap divided by 1 − α, and the two cancel. (Their gap also holds the *margin*, 1 cm by which two things at rest sit into each other.)

**Particles against particles.** A particle is a sphere of its radius. Two particles collide only when both belong to a cloth that asked for it (*self-collision*): the particles of those cloths are a few runs of indices, from a first to a last. Neighbours in the cloth must not collide, so some pairs are on a list to skip: the two ends of every spring, and, where two triangles share an edge, the two corners that are not on that edge. They forgot those corners at first, and a fold showed it.

With that alone, at 60 steps a second, a cloth folding on itself ended with the centers of two particles 7 to 11 mm apart, over three runs, where they allow 14 at the least. A pile of 32 sheets ended tangled. At 120 steps a second both held.

**The pad** (`particleCcd`). A *pad* is a distance added around a thing when looking for what it touches. For each pair, how far the two come toward each other in this step, from their last speeds: the *relative travel*, s = |v₁ − v₂| · dt.

- If s is under half a radius, nothing changes. Slow and resting pairs are as before.
- If it is more, the pair is looked for within s of touching, not only when touching.
- A pair found only thanks to the pad is kept only if the two are closing, and a particle keeps 8 of them at most. The rest are dropped and counted.
- Pairs are found with a grid: space cut in cells, and a particle looks in its own cell and the 26 around it. A particle whose path in the step ends 2 or more cells away also looks along the path: a tube 3 × 3 cells wide and up to 4 cells long, past those 27.

| Their scene, 60 Hz | Without | With |
| --- | --- | --- |
| Fold, closest two centers (14 mm allowed; one of the three runs) | 10.0 mm | 31.5 mm |
| Pile of 64 sheets at rest, closest two centers (16.1 mm allowed, one radius; at rest two centers are about 22 mm apart, by our own sum) | 15.8 mm | 17.6 mm |
| The same pile, pairs at rest | 205 571 | 114 596 |
| The same pile, GPU time of a step | 18.5 ms | 13.6 ms |

A pile that does not tangle has half the pairs, so the pad made the step cheaper.

**What went wrong.**

- The 8 kept are the first found, not the nearest, and the order inside a cell depends on which thread got there first (on a GPU each particle is worked by its own thread, all at once). The same pile differs from run to run, from step 14 on. During a landing millions of pairs are dropped.
- With the pad between particles and rigid bodies too, a tablecloth pulled fast carried off more of what stood on it: 420 things of 480, from 372. The cloth now grips what it used to slide under. So a second setting pads only particle against particle.
- Particles still pass deep during a landing. The pile untangles by itself afterwards.

**Fast rigid bodies** (`ccd`). The same contact in advance, for a body faster than a speed chosen for the whole world, against things that do not move by physics: floors, walls, meshes, moved platforms. The body is grown by its travel, v · dt + g · dt² (speed and gravity g, over the step dt), to find the contact, then the contact points are put back on its true surface. The grid is searched up to 2 cells further on each axis; past that the search is cut and a flag says so.

Two things they found after, from the titles of their findings and the comments in the code:

- **The rebound.** A contact remembers its push from one step to the next, to start from it. The step that stops a fast body ends with a large push, and the next step started from it and threw the body back. Now the contact of an impact starts the next step from zero.
- **The turn.** The pad counts how far the body will turn if it keeps its last spin. A box that stops tilted turns *because of* the step, and a corner can end through a thin wall. After the rounds, a pass of its own (the *turn check*) looks at the corners of each box that turned fast: a corner that was out and is now in is moved back out along the contact's direction, and the speed into the wall is removed. They measured 2% of a step for it.

Not covered by them: two fast bodies that both move by physics, and particles against meshes.

## What it means for FORCE

Measured since: their fold on our page holds with one substep, where theirs needs the pad ([chapter 099](../logbook/099-their-fold-on-our-page.md)); their pile does not: ours gives way from 16 cloths on, theirs holds 64 ([chapter 100](../logbook/100-their-pile-on-our-page.md)). The rest are our guesses, to check when we get to cloth on cloth:

- Our particles are moved by pushes on positions, with 2 substeps, and have no α. The division by 1 − α is of no use to us. The idea is: a pair found before it touches, that pushes only if it would overlap. It looks like the [predictive contact](./self-collision.md) we already met, to be checked.
- "Only above half a radius of travel" keeps a resting pile exactly as it is. It fits what we want from sleep, a pile at rest that is no longer computed.
- A cap per particle makes runs differ. If we cap, keep the nearest, or say so.
- Padding cloth against crates made their cloth grip. We have crates on nets: try particle against particle first.
- The turn check is a correction after the solve, outside it. Our crates could take it as it is.
- A tube of cells along the path costs less than wider cells for everyone.

## What we did not understand

- Why a particle keeps the first 8 pairs and not the nearest: cost, we suppose. Not said.
- How much of the pile's gain is the pad and how much the closing test.
- Whether any of it holds on a phone: nothing was measured off the M4 Max.
- How the solve reads the stored gap: we read the comments, not `evalContact` itself.
