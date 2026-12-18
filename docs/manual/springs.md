---
title: Springs
group: How the engine works
order: 5
---

A rope in FORCE is a row of particles, each joined to the next by a spring. A cloth is a sheet of
them, a soft body any set you choose. This page is about what a spring does, and how the GPU solves
thousands of them at once.

## A spring between two particles

Take two particles of 10 cm in a rope, one diameter apart: their spring has a *rest length* of
20 cm. If something pulls them to 22 cm, the spring brings them back toward 20; if something
presses them to 18, it pushes them apart. As for contacts, nothing here is a force: the spring
moves the two positions, each end by its own 1 / mass, so the lighter end moves more. A particle
that is held, 1 / mass = 0, never moves, and the other end does all the moving. This is a
*distance constraint*, the spring of XPBD (extended position-based dynamics).

A spring names its two ends by their *names*, the numbers the particles keep for good, not by
their rows: see the register, below.

## Give and damping

*Give* says how soft a spring is, in millimeters per newton: with 1 mm/N, a pull of 10 N stretches
it by 1 cm. 0, the default, is a rod. In the code it is the *compliance*, 1 / stiffness, in meters
per newton. It is divided by the square of the [substep](./a-step.md#substeps), as XPBD does, so that the same number means
the same spring whatever the substeps. And each spring keeps a running total of what it has asked
for in the substep: without it, every extra [pass](#passes-over-the-springs) takes back a share of what is left, and enough
passes turn any spring into a rod. With it, a weight that should stretch a spring by 4.91%
stretched it by 4.91% with 3 passes and with 30 ([decision 039](../decisions/039-a-running-total-for-each-spring.md)).

*Damping* says how fast a spring's own swing dies: a ratio, 0 for none, 1 to come to rest without
going past it. It brakes only changes of the spring's length, and only in a spring that gives: a
rope swinging like a pendulum does not change length, and is not slowed by it. For that there is
the drag, on every particle, in 1 / s: `world.particles.set({ drag: 0.5 })`
([decision 040](../decisions/040-damping-and-drag.md)).

[A rope held at both ends: its give, damping and passes](../../examples/docs/live/rope-give/ "live")

## Groups that share no particle

The GPU solves a spring with one thread, which reads its two ends and writes them back in place.
If two threads of one launch wrote the same particle, one of the two moves would be lost, and
nothing would report it. So the springs are sorted into *groups* where no two springs share a
particle, and each group is a launch of its own (one run of the compute shader over the group),
one after the other
([decision 037](../decisions/037-springs-one-by-one-in-groups.md)).

![A rope in 2 groups, every other spring; group 0 of a cloth, the links along a row that start at an even column](./figures/spring-groups.svg)

- A rope has 2 groups: every other spring.
- A cloth has one group for each kind of link and parity: links along a row that start at an even
  column, at an odd one, the same down the columns, and so on. 4, 8 or 12 groups for 4, 8 or 12
  links.
- A soft body, and the ties, are sorted by the engine: each spring takes the first group where
  neither of its ends already is. The ties come in groups after those of the things. The world
  makes room for 12 groups, or more when the springs need more.

Why springs one by one in groups, and not each particle averaging what its springs ask? In a test script,
rods on a cloth with 8 links stretched 0.1% one by one and 3.1% averaged; the average needed about
30 passes to do what one by one does with 6.

## The register

The particles change rows at every substep, since they are kept in the order of their cells (see
[particles and cells](./particles-and-cells.md)). A spring that kept rows would join the wrong
particles. So at every substep, right before the springs, one pass writes the *register*: for each
name, the row that particle is in now ([decision 036](../decisions/036-names-and-a-register.md)).
A spring reads its two names there.

![The register: a spring between names 2 and 3 finds them in rows 4 and 0](./figures/register.svg)

A renderer finds a particle the same way, from `world.particles.registerBuffer`: a `u32` for each
name. Particle `k` of a rope has the name `rope.first + k`. Particle `i` of a cloth is
column + row × columns, as vertex `i` of a `PlaneGeometry`, so its name is `cloth.first + i`.

## Passes over the springs

In each substep the springs run before the contacts, in a few *passes*: each pass solves every group
once. 4 passes with a cloth, 3 without; set them with `world.particles.set({ springRounds })`. A
cloth with 12 links and 4 passes is 48 launches a substep. Then the levels and the rounds of
contacts push the particles, and can stretch the springs again.

## Ropes, cloths, soft bodies and ties

How each is made, held and grabbed is in [ropes, cloths and soft bodies](./ropes-and-cloths.md);
here, how their springs are laid out.

- `new Rope({ from, to })`, or a `length` or a number of `particles`: particles one diameter apart.
  `pinStart()`, `pinEnd()` and `pin(k)` hold particles where they start.
- `new Cloth({ columns, rows, links })`: laid out as a `PlaneGeometry`. With 4 links, each particle
  is joined to its neighbours along its row and its column, which keep the cloth from stretching;
  with 8, the diagonals too, which keep its squares from slanting; with 12, the default, links two
  places further along, which resist folding. These last have a give of their own, `bendGive`,
  1 mm/N by default ([decision 041](../decisions/041-bend-by-distance.md)).
- `new SoftBody({ positions, springs })`: your own particles, and springs as pairs of particle
  numbers, as the index of a three.js `LineSegments`. Each rests at the distance its two particles
  have at the start.
- `world.tie(one, i, other, j)`, before `init`: a spring between a particle of one thing and a
  particle of another, at the distance they start at ([decision 089](../decisions/089-a-soft-body-of-ones-own-and-ties.md)).

A held particle stays where it starts: a shape is given at the start, not pulled into later.

[A cloth held by two corners: its links and its give](../../examples/docs/live/cloth-links/ "live")

## Why long ropes stretch

A pass corrects each spring from where its two ends are, and the correction reaches only the
springs next to it. The pull of a held end reaches the middle of a long rope only after many
passes, and under a load the rope stretches in the meantime. In a test, a net of ropes of 61
particles of 1 kg held up 12 balls of 72 kg ([chapter 129](../logbook/129-a-sack-of-ropes.md)). With 3 substeps and 10 passes, rods that should not stretch at all ended with the edges of
the net 12% longer, and the most stretched spring 43% longer. Where they stretch, the holes open:

| Substeps | Passes | Give (mm/N) | Balls on the floor, of 12 |
| --- | --- | --- | --- |
| 2 | 6 | 0.5 | 12 |
| 2 | 6 | 0 | 9 |
| 3 | 10 | 0 | 0 |
| 3 | 10 | 0.005 | 0 |
| 3 | 10 | 0.01 | 9 |

More passes or more substeps make ropes stiffer, and both cost time. The contacts that come after
the springs stretch them again too: that is our guess for why 8 passes in place of 4 did not keep a
cloth hung as a curtain, falling, from crossing itself ([decision 043](../decisions/043-three-substeps-for-cloths.md)).
