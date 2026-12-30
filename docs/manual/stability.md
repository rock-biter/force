---
title: Stability, and what to change
group: How the engine works
order: 8
---

A simulation is *stable* when it does what you expect and keeps doing it: piles that rest, ropes
that hold their length, nothing that jumps through what it should hit. This page gathers the
settings that buy stability, what each costs, and what to try when something goes wrong. Where a
number was measured, it says where; where it was not, it says so.

## The speed limit

A particle that moves 5 radii in a substep can jump right over another: at the start of the substep
it is before it, at the end past it, and the two were never seen touching. So, at the end of every
[substep](./a-step.md#substeps), the engine cuts each particle's speed to *one radius a substep*
([decision 027](../decisions/027-the-safe-speed-limit-by-default.md)): then a particle that runs
into a still one gets at most a radius into it, never past its center, and is pushed back the way
it came.

![Too fast, a particle goes through another; at a radius a substep, it is caught](./figures/speed-limit.svg)

From 3 substeps on the limit is three quarters of a radius, since two cloths that meet at a full
radius a substep pass through each other
([decision 045](../decisions/045-a-tighter-limit-from-three-substeps.md)). In m/s, with the step of
1/60 s:

| Radius | 1 substep | 2 | 3 | 4 |
| --- | --- | --- | --- | --- |
| 10 cm | 6 | 12 | 13.5 | 18 |
| 5 cm | 3 | 6 | 6.75 | 9 |
| 2.5 cm | 1.5 | 3 | 3.4 | 4.5 |
| 1 cm | 0.6 | 1.2 | 1.35 | 1.8 |

Mind the small particles. A falling particle reaches 12 m/s after 7.3 m, but 1.2 m/s after only
7 cm: a world of 1 cm particles at 2 substeps falls in slow motion. Only the speed is cut, not where
the particle is. With sizes, the limit is that of the largest radius.
You can set your own, in m/s, and take the risk: `world.particles.set({ maxSpeed: 10 })`, or `0`
for none.

From 0.23.0, a soft body given as a [`shape`](./api-soft-body.md#how-fast-it-can-go) goes *one
cell of its lattice a substep*: 14.4 m/s with cells of 12 cm and 2 substeps, and there is no
setting for it but `cell` and `substeps`. Rigid bodies have no limit. One that goes farther than its
own thickness in a substep can end inside a soft body: 12 m/s for a crate of 10 cm and 2 substeps,
twice that with 4.

## What each setting buys, and what it costs

| Setting | Default | Buys | Costs |
| --- | --- | --- | --- |
| `substeps` | 3 in a world of bodies alone; in a world made with `particles`, 2, or 3 with a cloth, for its bodies too | finer steps, a higher speed limit | the whole substep again |
| [`rounds`](./contacts.md#many-contacts-and-rounds) | 3 | shallower overlaps in piles | a search of 27 cells per particle, each round |
| [`springRounds`](./springs.md#passes-over-the-springs) | 4 with a cloth, else 3 | stiffer ropes and cloths | one launch per group, each pass |
| [`softSteps`](./api-soft-body.md#its-numbers), of `world.set` | 3 | stiffer soft bodies, and harder hits between them | about a third of their time, each step |
| [`levels`](./contacts.md#levels-in-a-pile) | 0.5 | piles that hold what is on them | a pass a substep |
| [`iterations`](./rigid-bodies.md#colors) | 3 | bodies that sink and hop less | 10 launches and a learn, each |

What was measured, on a Mac with an Apple M1:

- 100 000 particles in a liquid ([decision 029](../decisions/029-three-rounds-two-substeps.md)):
  3 rounds in each of 2 substeps took 14.4 ms a step and left 7 pairs more than 1 cm deep; 2 in
  each of 2, 11.4 ms and 41 pairs; 2 in each of 3, 18.7 ms and none. One run each.
- Crates ([decision 059](../decisions/059-blocks-are-solved-three-times-in-each-substep.md)): 3
  substeps of 3 solves took 8.4 ms a step for 4000 crates and 38.5 ms for 20 000; a tower built
  touching hopped 0.8 cm.
- Cloths: 3 substeps in place of 2 make a step cost about 1.5 times as much
  ([decision 043](../decisions/043-three-substeps-for-cloths.md)).

Nothing here was measured on a phone. Two demos of soft bodies were:
[what to know](./api-soft-body.md#what-to-know).

## What to change when

**A pile that trembles, or never comes to rest.** Keep `rest` on, the default: without it a pile of
20 000 particles still moved after two minutes; with it, after 28 s, 9 particles in 10 moved less
than 0.03 cm in a second ([decision 064](../decisions/064-a-particle-that-hardly-moved-stays.md)).
More friction holds steeper slopes. Then try the levels: 0.5 is gentler,
and looked steadier on tall heaps than 1.5; that was seen by eye, not measured
([decision 068](../decisions/068-a-gentler-level-strength-for-heaps.md)). More rounds leave
shallower overlaps.

**A tower of crates that sinks or hops at the start.** Call `world.rehearse()` after `init`: the
contacts learn the weight they hold before the first step counts.

**A cloth that passes through itself.** A world with a cloth already runs 3 substeps: in a test script,
a cloth hung as a curtain and dropped from 3 to 10 m: 2 substeps let it cross itself, 3 and 4 never did
([decision 043](../decisions/043-three-substeps-for-cloths.md)). Try 4 if it still does, and keep
the speed limit. Two cloths that cross stay crossed: [the side kept](./contacts.md#the-side-kept) does not know which side is right
([decision 046](../decisions/046-the-side-kept.md)).

**A rope that stretches.** More `springRounds`, or more `substeps`. Long ropes under heavy loads
stretch most: see [why long ropes stretch](./springs.md#why-long-ropes-stretch). A `give` of 0 is already the stiffest spring.

**Balls that go through a net.** A net that stretches opens its holes: stiffen it as a rope. And a
cell of the [grid where particles find bodies](./particles-meet-bodies.md#a-second-grid-of-cells-of-60-cm) holds 16 bodies: past that, particles go through the
seventeenth ([decision 090](../decisions/090-the-grid-where-particles-find-bodies.md)). In the net
of ropes below, particles of 5 cm threw a ball out over the rim, and of 2.5 cm did not; why, we have
not looked into.

[A net of ropes with balls in it](../../examples/rope-net/ "demo")

## Known limits

- **Places that run out, with no warning:** 16 bodies in a cell of the grid where particles find
  bodies; 63 bodies in a cell of the bodies' own grid, and 20 neighbours for a body, unless the world is made with more (`neighbours`); 8 points of
  contact for a pair of bodies, and a list of contacts with 16 places for each body on average
  (`contactsPerBody`). Past these, contacts are lost. After 0.23.1 bodies that nothing moves, fixed
  and kinematic, take no place in that list among themselves, nor with the ground and the walls.
- **Long ropes stretch** with a few passes, as above.
- **Mass ratios.** α makes heavy particles push through light ones less than they really would
  ([decision 015](../decisions/015-half-and-half-on-positions.md)). Under a crate of 1000 kg, 57 of
  341 grains still shook in a test ([decision 053](../decisions/053-rigid-bodies-as-blocks-after-the-particles.md)).
  Bodies of very different masses against each other have not been tried
  ([decision 059](../decisions/059-blocks-are-solved-three-times-in-each-substep.md)).
- **Sizes.** The engine is made for a largest particle up to 4 times the smallest
  ([decision 035](../decisions/035-sizes-up-to-four-to-one.md)), and does not check it. A particle larger than the world's `radius` is refused by `world.add`.
- **Large bodies.** From the code, not measured: bodies more than 2.2 m apart at their centers may
  not find each other, and a body wider than 9.6 m is not fully seen by particles.
- **One device.** Most numbers here come from one Mac with an Apple M1.
