# 101 · Their Pile, on Our Page

*December 5, 2026 · 3 min read*

**In short:** After the fold, the pile: the cloths that three-avbd, another engine on WebGPU, drops on a ball and a cube. Here theirs is ahead. Our cloths pass through each other from 16 cloths on, as our pages run, where theirs hold 64.

## The story

**The question.** In [chapter 099](./099-their-fold-on-our-page.md) our cloth held a fold that theirs passed through. One scene is not a verdict, and the other one they measure is where we expected trouble: a pile. Our own thin cloths, pushed by their surface, tangle at 12 ([chapter 078](./078-a-surface-for-each-cloth.md)).

**The scene.** Theirs: square cloths of 32 by 32 particles, each a sphere of 1.61 cm of radius, 1 m a side. They start level in a column, 7 cm apart, each turned a little more than the last, and fall on a ball and a cube that never move. We read what they read, 10 seconds long: the closest two particles of the cloths that no spring joins, over the last two seconds, in radii. Their line for "it held" is 1 radius. At rest ours are 2 radii apart, theirs 1.38.

**A ball and a cube we do not have.** Our engine has a floor, walls and one ball moved by the pointer: no shapes that stay still. So the ball and the cube are shells of particles that never move, touching each other. That is bumpy where theirs is smooth. A denser shell, a radius apart, made things worse: the cloths went into the cube and positions stopped being numbers. We did not look into why.

**The numbers.** A *substep* is a step cut in smaller ones: 2 substeps are 120 small steps a second. One run of each. In brackets, the pairs deep inside each other.

| Cloths | three-avbd, 60 a second | three-avbd, 120 | FORCE, 2 substeps | FORCE, 3, our pages | FORCE, 4 |
| --- | --- | --- | --- | --- | --- |
| 4 | 1.22 | 1.37 | 1.30 | 1.51 | 1.76 |
| 8 | 1.19 | 1.37 | 1.05 | 1.46 | 1.58 |
| 16 | 1.04 | 1.10 | 0.05 (2 713) | 0.54 (1) | 1.32 |
| 32 | 0.86 | 1.11 | 0.01 (72 048) | 0.04 (24 515) | 1.05 |
| 64 | 0.88 | 1.09 | no answer | no answer | 0.05 (5 037) |

With contacts made before the particles touch ([chapter 098](./098-a-contact-made-in-advance.md)), theirs at 60 give 1.11 and 1.09 for 32 and 64 cloths.

**What the table says.** Up to 8 cloths the two are level. From 16 on ours gives way, and not by a little: when theirs misses, its closest pair is at 0.86 radii; when ours misses, thousands of pairs are inside each other and the cloths are in the cube. More substeps move the limit: with 4, 16 and 32 cloths hold. They do not remove it: 64 do not.

**What we cannot tell apart.** Whether a cloth first passes through another cloth or through the cube. Where ours fails, the top cloth over the cube is below the cube's top. A shell of spheres has dimples, and a pile presses into them. With a smooth cube the numbers could be better.

**Two faults of ours on the way.** With 32 cloths and 2 substeps, one run ended with positions that are not numbers. And 64 cloths with 2 or 3 substeps never answered in ten minutes, with no error on the page: we think our own reading of the closest pair, done on the page, chokes when a pile collapses into a lump. A second run of 16 cloths at 3 substeps gave 1.15 where the table says 0.54: runs differ.

## What we take away

- A fold tests speed; a pile tests weight and many layers. We hold the first, they hold the second.
- Their contacts are part of one solve with everything else. Ours are pushes on positions, a few rounds: under many layers they do not agree in time.
- More substeps buy cloths, at a price: 4 substeps hold 32 cloths, not 64.
- We lack shapes that stay still. A shell of particles is not a wall.
- One run of each is a first look, not a measure.

## Open questions

- With a smooth ball and cube, where is our limit? It needs fixed shapes, on the roadmap after the cloths.
- Why positions stop being numbers with 32 cloths at 2 substeps.
- Would looking for pairs early, as they do, help a pile of ours? Their early contacts halved the pairs of a tangled pile.

## Sources

- [three-avbd](https://github.com/sbobyn/three-avbd) at commit `54a0fce`: `examples/cloth-pile-scene.ts` and `scripts/cloth-pile.ts` for the scene, `docs/CLOTH_DESIGN.md` (note D3-11) and `docs/FINDINGS.md` for their numbers. Our [reading notes](../topics/three-avbd-contacts-in-advance.md).
- Our numbers: [`pile-trial.mjs`](../topics/pile-trial.mjs), on the page of the pile of cloths with `?drop=0.07`.

## Next step

For the user to choose: why our pile gives way under many layers, or fixed shapes first.
