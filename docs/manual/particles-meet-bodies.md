---
title: Particles meet bodies
group: How the engine works
order: 8
---

A crate falls on a heap of sand. The grains must get out of the crate, and the crate must be held
up by the grains. But the two are solved in different ways: the grains by rounds of pushes on their
positions ([contacts](./contacts.md)), the crate by its own *solver*, the part of the engine that moves and turns bodies
([rigid bodies](./rigid-bodies.md#how-the-solver-works)).
This page is about where the two meet.

## When, in a substep

A step is cut into [substeps](./a-step.md#substeps), small slices of time. In each, after the
rounds of pushes between particles, every particle that is inside a body, or nearer to it
than its radius, is pushed out of it, and the body is pushed back. Then the bodies are solved
against each other and the walls, starting from where the particles left them. The particles
finish last ([decision 053](../decisions/053-rigid-bodies-as-blocks-after-the-particles.md)). With
the bodies solved last, the ground has the last word: a crate under a falling cloth went 6 mm into
the floor this way, 190 mm with the bodies solved first.

## A second grid, of cells of 60 cm

A particle must find the bodies near it fast, as it finds other particles. So the bodies keep a
second grid, of cubes 60 cm a side. Each body writes itself in every cell that its box reaches into:
a box straight along the axes of the world around it, a particle's diameter wider on every side. A
particle then reads only the one cell its center is in, and finds there every body it may touch.

![A turned body, the box along the axes around it a particle wider, and the cells it is written in](./figures/body-in-cover-cells.svg)

The grid is made again once a step, at the end of its last substep, from where the bodies are then.
A [kinematic](./rigid-bodies.md#dynamic-kinematic-fixed) body's box, one you move yourself, is stretched by how far it will go in the next step, so that a particle in
its way finds it before it arrives. The cells are kept in a hashed table, as the particles' own
(see [particles and cells](./particles-and-cells.md)), with at least 16 384 places for cells.

A cell has places for 16 bodies ([decision 090](../decisions/090-the-grid-where-particles-find-bodies.md)).
A seventeenth body is not written there, and the particles of that cell go through it, with no
warning. In a test with 8 places, balls packed in a net of ropes lost contacts: over 300 steps, 7
particles of the net ended inside a ball with 12 balls, 65 with 20; with 16 places, none.

A cell's place in the table comes from its three coordinates, each times a large odd number, the
three added.

A cloth with a `thickness` ([decision 094](../decisions/094-a-cloth-with-a-thickness.md)) meets a
body as a surface: its particle leaves the body along the cloth's normal, away from the body, until
it is half the thickness from it, and not along the line from the body's nearest point.

## The push, shared by lightness

The particle goes out by the shortest way: out of the nearest face of a box, or straight away from
the center of a ball, or from the nearest point of the segment at the heart of a capsule. The two share the overlap by their *lightness*, as two particles do:

- the particle's is 1 / its mass: its real mass, not seen through the α of contacts;
- the body's, at the point it is touched and along the push, is 1 / its mass, plus how easily that
  push turns it, which grows the farther the point is from the body's center. A push at the edge of
  a crate turns it more and moves it less than one at its middle.

A fixed body, or one that sleeps, has a lightness of 0: the particle takes the whole overlap.
Friction is the rule of [contacts](./contacts.md): a particle's slide is measured against the
point of the body it touches, which moves and turns with the body
([decision 063](../decisions/063-friction-between-a-particle-and-a-block.md)). µ is that of the
two [materials](./api-material.md#particles-ropes-and-cloths), the particle's and the body's
([decision 102](../decisions/102-a-particle-and-a-body-by-their-two-materials.md)): 0.5 when
neither was given one. A particle that meets a body fast enough also bounces off it, by the
`restitution` of the two materials, and the body takes its share
([decision 103](../decisions/103-how-particles-bounce.md)).

## A body touched by many particles

Take a crate of 10 kg resting on 100 particles of 1 kg, each 1 mm into it. If each particle met the
crate as if it were alone, each would go down by 0.9 mm and push the crate up by 0.09 mm. The crate
takes all hundred pushes: 9 mm, nine times its overlap, and it jumps. So a body touched by N particles in a
substep meets each as a copy of itself N times lighter, and moves by the average of what its copies
moved. Here the crate goes up by about 0.9 mm and each particle down by about 0.1 mm: the overlap is
gone, and no more.

That is why there are two [passes](./a-step.md#the-passes-in-order), two runs of a compute shader over all the particles ([meeting.wgsl](../../src/shaders/meeting.wgsl)):

1. **count**: each particle adds one to every body it touches, and tells a body when a particle
   that moves touches it (see waking, below).
2. **push**: each particle, knowing N, pushes and is pushed.

Many particles push the same body at once, from many threads. A GPU can add from many threads at
once only whole numbers, so the pushes are summed as whole numbers of 1/100 000. In the next pass of
the bodies, *shove*, each body takes the sum: it moves by it over its mass, and turns by the sum of
the turns over how hard it is to turn. Then its solver holds it there, and adds its contacts with
other bodies and walls.

## Waking

A body asleep is held up by the particles under it, and hit by those that fall on it. In the count
pass, a particle that touches a body and moves faster than 10 cm/s tells the body it is not at rest;
faster than 50 cm/s, that something moves for real, which wakes the bodies around it too
([decision 062](../decisions/062-a-particle-that-moves-wakes-a-crate.md)). And a body asleep that
is touched by fewer than half of the particles that held it when it fell asleep wakes, and falls.

[Crates, balls and particles](../../examples/grains-crates-balls/ "demo")

## What to know

- In a world with `sizes`, every particle meets the bodies at the radius of the world, that of the
  largest particle: a small particle stays farther from a body than its own size. This is what the
  code does; we have not looked at it in a scene.
- In a world with a level ground where every particle has the world's radius, every particle is
  kept above the ground at the end of this pass: a crate lying on the floor would otherwise push a
  particle caught under it through the floor. Up to 0.22.0 that held only with no rope, cloth
  or soft body of springs; from 0.23.0 with them too. It is off where a set of particles has sizes of
  its own, and with a cloth that has a `thickness`.
- **A fault, not cured yet:** a ball or a capsule that falls with other bodies on a heap of particles
  can be thrown off, in one step, so fast that it is gone. With 60 small bodies on 4000 particles it
  happened in more than half of our starts with 2 substeps, the default, and never with 4, or with boxes
  alone ([chapter 204](../logbook/204-a-wheel-a-door-a-doll.md)).
- A body is written in 16 cells along each axis at most, 9.6 m. Past that, particles do not find it.
- The grid is made once a step. From the code: a body that moves farther than a particle's
  diameter within a step reaches cells it was not written in, and the particles there do not see it
  until the step ends. A test with a wider box around a falling ball did worse: a wider box fills
  more cells ([chapter 129](../logbook/129-a-sack-of-ropes.md)).
