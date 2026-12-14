# 138 · Sand and Silk

*December 14, 2026 · 4 min read*

**In short:** Sets of particles, ropes, cloths and soft bodies now take a material, and their friction, between themselves and against walls, is that of the two materials that touch. The place kept for it turned out to be taken, a heap of slippery grains would not flow, and the cost is 6% in worlds with ropes, cloths or particles of several sizes.

## The story

**Where we were.** Since [chapter 137](./137-rubber-wood-and-ice.md) a rigid body is made of a *material*, an object with a friction, how much it grips, and a bounce; the world keeps a table with the two numbers of every pair of materials. Particles, and what is made of them, ropes, cloths and soft bodies, still had one friction for all. This chapter is the first of three: friction among particles and against walls now, against rigid bodies next, then the bounce.

**The place was taken.** On the GPU each particle has four numbers that do not change in a step, its *properties*: its radius, its name (a number it keeps while its row in the buffers changes), the rope or cloth it is part of, and a fourth, w, that decision 055 kept free for the material. Reading the shaders, it was not free: since particles can wait out of the world and come in later (decision 087), that number says so, 0 for in, 1 for out. Properties go by four, as a `vec4f`: one more means four more, 16 MB for a million particles. So one number now says both ([decision 101](../decisions/101-materials-for-particles.md)): w of 0 or more, the particle is in and w is the number of its material; less than 0, it is out, and its material is −w − 1. A particle of material 3 that leaves becomes −4, and 3 again when it returns.

**Whose friction.** Particles already had a friction of their own, apart from the bodies'. It is now the friction of a material of their own, `world.particles.material`, which a set gets when it is given none:

```ts
const silk = new Material({ friction: 0.1 })
world.add(new Cloth({ columns: 40, rows: 40, material: silk }))
world.add(new Particles({ positions })) // of the particles' own material
```

**Who pays.** FORCE compiles one of two versions of the *round of pushes*, the shader that pushes touching particles apart and gives them friction. A *set* is a group of loose particles added together, grains of sand; a world can also give each particle its own radius, *sizes*. The version for loose particles of one size reads, for each neighbour, only where it is. The other, for worlds with sizes, ropes or cloths, reads the neighbour's properties too, so its material is there for free. A world of loose grains moves to the second only if one of its sets has a material.

**The numbers.** The page of [the demo](../../examples/bounce/), with `?measure=particles`, runs these on the GPU. A particle pushed at 2 m/s along a floor should slide v² ÷ (2 × µ × g), with µ the friction of the pair and g gravity, 9.81 m/s²; by default µ is the root of the product of the two materials'. A pair can also be told its own number, with `world.pair`.

| | should be | GPU |
| --- | --- | --- |
| particles of rubber (1), of no material (0.5) and of ice (0.05), on a floor of 0.5 | 0.288, 0.408 and 1.289 m | 0.280, 0.399 and 1.281 m |
| the same on a floor of ice | 0.912, 1.289 and 4.077 m | 0.903, 1.281 and 4.067 m |
| rubber and the floor told to be 0.2 as a pair | 1.019 m | 1.011 m |
| a set of ice that waits out, comes in on the floor of 0.5, leaves and comes in again | 1.289 m both times | 1.281 m both times |

**A heap that would not flow.** A column of 2048 grains let go on a floor of the same friction falls into a heap. With 0.2 as the one friction of all particles, the old way, it spreads to 0.30 m high. With 0.2 as a material, it stood 0.79 m high, as with 0.5. Friction was right: the single particles of the table above had just slid as they should. But a heap also comes to *rest* by a rule of its own (decision 064): a particle that moved less than friction could hold, in one of the two or three *substeps* a step is cut into, stays exactly where it was, so that a pile stops creeping. That threshold was still worked out from one friction for all, 0.5. It now has a number for each material, and the heap of 0.2 spreads: 0.37 m high as a material, against the 0.30 of the old way. The two run on the two versions of the round, and we have not looked into what is left between them.

**What it costs.** On a heap of 65 536 loose particles, timing the old code and the new in turn, three times each and three heaps each time: the round with properties went from 9.01 to 9.58 ms a step, 6%, every run within 0.05 ms. We had expected the table to be the cost. With its read taken out the step was 9.20 ms, and with the rest by material taken out, 9.66: the table is not it. What costs is a friction that differs at each contact, where there was one number for all. The round for one size is unchanged, 8.45 ms; a world of loose grains that takes a material moves from that to 9.58, 13%.

**A cloth that slides too well.** We laid a cloth on a floor of 0.5 and tilted gravity, 4 m/s² along the floor, for 2 s. It should speed up by 4 − µ × g, and go twice that in meters. A cloth of ice, µ 0.16 with the floor, went 6.4 m for 4.9: as with a µ of 0.08. One of 0.2, µ 0.32 with the floor, went 4.8 m for 1.8: as with 0.16. Half, both times. With 0.5 it should not move, and did not. And a cloth with 0.32 for everything, which should slide, did not move either: the rule of rest held it. The old code does the same with one friction for all: it was there before materials, and we had never measured it.

## What we take away

- A number can carry two things if one of them is a yes or a no: the sign is free.
- Reading the code before building found the taken place; a decision record is what we meant, not what is there.
- A new number per thing must reach every rule that used the old one for all: friction had two, and we had found one.
- Measure the parts: the table we expected to cost does not, the varying friction does.

## Open questions

- A cloth on a floor has half the friction it is given, and the rule of rest can hold one that should slide.
- The heap of 0.2 is 0.37 m high as a material and 0.30 the old way.
- A particle against a rigid body still grips by the particles' own friction: the next step.
- Particles do not bounce: the step after.
- Not tried on Safari or on a phone.

## Sources

- Decisions [055](../decisions/055-a-row-for-each-material.md), [064](../decisions/064-a-particle-that-hardly-moved-stays.md), [087](../decisions/087-present-particles-first.md) and [101](../decisions/101-materials-for-particles.md), and [chapter 137](./137-rubber-wood-and-ice.md) for the table of pairs.

## Next step

The friction of a particle against a rigid body, by their two materials.
