---
title: A step, from start to end
group: How the engine works
order: 2
---

A film is a row of still pictures, shown fast enough to look like motion. A simulation is the
same: the world jumps from one moment to the next, a *step* at a time. This page follows one step,
from the frame that asks for it to the last pass on the GPU.

## Frames and fixed steps

A step is 1/60 s of simulated time by default, about 16.7 ms, whatever the screen
([decision 007](../decisions/007-step-length-and-limit.md)). Frames are not: a screen at 120 Hz
draws every 8.3 ms, a slow phone every 33 ms. So `world.update(seconds)` puts the real time of the
frame into an *accumulator*, runs a step for each whole 1/60 s it holds, and keeps the rest for
the next frame:

```js
// world: a World, see Getting started
// a screen at 120 Hz
world.update(1 / 120) // 0 steps: 8.3 ms wait in the accumulator
world.update(1 / 120) // 1 step: now 16.7 ms have gathered
// a frame of 30 FPS
world.update(1 / 30) // 2 steps
```

A fixed step makes the world behave the same on every screen. At most 4 steps run in a frame, and
the time beyond them is thrown away: below 15 frames a second the world runs in slow motion
instead of falling further and further behind. Both numbers are options of the world: `step` and
`maxStepsPerFrame`.

### The time left over

What waits in the accumulator is `world.alpha`, from 0.23.1: a share of a step, from 0 to 1, 1
left out. On the screen at 120 Hz above it is 0.5 after the first frame, half a step waits, and 0
after the second.

It is for drawing. On that screen a ball that rolls at a steady speed is in a new place at every
other frame only: it stands, jumps, stands, jumps, and the eye sees a stutter where the simulation
has none. `world.alpha × world.step` says how many seconds the picture is behind, so a renderer can
draw the ball where it will be by then: [between two steps](./drawing.md#between-two-steps).

## Substeps

Each step is cut into equal *substeps*, and every substep is a small step of its own. Things move
less in 1/120 s than in 1/60 s, so fewer contacts are missed and fewer overlaps grow deep. How many:

- 2 in a world made with `particles` ([decision 029](../decisions/029-three-rounds-two-substeps.md)),
  for its bodies too, and also while it holds no particle;
- 3 when it has a cloth ([decision 043](../decisions/043-three-substeps-for-cloths.md));
- 3 in a world of rigid bodies alone ([decision 059](../decisions/059-blocks-are-solved-three-times-in-each-substep.md)).

The option `substeps` says another number. In a world with particles, `world.set({ substeps })`
changes it while it runs; without particles it is fixed when the world is made.

## The passes, in order

In plain words, a step does this:

1. The rigid bodies find which other bodies are near them, and where they touch. This is costly,
   so it happens once a step, not every substep.
2. Then, in each substep, everything moves to a first guess: where its speed and gravity take it.
3. The particles are sorted by where they are, so that each finds its neighbours fast. Springs
   pull their ends back to their length, and particles that overlap are pushed apart.
4. Particles and bodies push each other, then the bodies are solved against each other and the
   walls: each is moved and turned until it no longer goes into what it touches.
5. Each particle's speed is worked out from how far it moved, ready for the next substep.

The GPU does all of it with *compute shaders*: programs that compute numbers instead of drawing
pixels. A *pass* is one launch of a compute shader over all the particles, or all the bodies: one
thread for each, as a fragment shader runs once for each pixel. A step is many passes, often more
than a hundred, written one after the other into one *command buffer*, a list of work for the GPU,
and sent to the GPU together.

The list below is a reference: every pass by name, in order, with the page that explains it. You
do not need it to use the engine.

![The passes of a step, in order: once a step for the bodies, then the passes of each substep](./figures/step-pipeline.svg)

**Once a step, for the bodies,** at the start of the first substep:

- **mark**: which bodies have moved by more than 2 mm since their contacts were last found.
- **clear, fill, link**: a grid of cells 2.2 m wide; each body writes itself in its cell, then
  finds the bodies near it, in its cell and the 26 around.
- **tire, spread** (7 times), **doze**: which bodies have been calm long enough to sleep.
- **color** (twice): each body takes the smallest color none of its neighbours with a lower number
  had, so that bodies that touch are mostly not solved at the same moment; two goes do not
  always part them all ([colors](./rigid-bodies.md#colors)). In a world with joints it is
  **colorJoined** and **colorLower**, 4 times: two joined bodies share one
  only if all are taken.
- **find, gather**: the points of contact with the walls and with each neighbour, and for each
  body the list of the contacts it is part of. See [contacts, found once a step](./rigid-bodies.md#contacts-found-once-a-step).

**Then, in each substep:**

1. **begin**: each body moves on to a first guess, by its speed and gravity. A [kinematic](./rigid-bodies.md#dynamic-kinematic-fixed)
   body moves and turns by the speeds it was given.
2. **predict**: gravity is added to each particle's speed, and the particle moves to where that
   speed takes it in a substep: its first guess. Everything after corrects that guess.
3. **The address book**: count, sum, fill, move. The particles are sorted by the cell they are in,
   so that each finds its neighbours fast. See [particles and cells](./particles-and-cells.md).
4. **grab**: the hand of [`world.grab`](./api-world.md#grab), when it holds a rope, a cloth or a
   soft body, pulls the particles it holds toward its point.
5. **names, springs**: the *register* says in which row each particle is now (the sort moved
   them), then the springs pull their ends to their length, in a few passes over all their groups.
   See [springs](./springs.md). Then, from 0.23.0, the soft bodies that
   [hold their shape](./api-soft-body.md#a-body-that-holds-its-shape), which are no particles. They
   find what is near them, rigid bodies too; then they take 3 small steps of their own
   (`softSteps`): in each, their nodes go on by their speed, the material pulls the cubes back,
   8 launches, one for each color of them, and the contacts push. Particles and soft bodies push
   each other after the rounds below. In a world with no particles they take their turn between
   the passes of the rigid bodies.
6. **normals**: for a cloth made with a `thickness`, the direction its surface faces at each
   particle, so that what lies on it rests on its surface. (The low-level passes also have
   *tethers*, a trial for cloths that hold crates; a `World` does not run it.)
7. **levels**: how high each particle is in a pile, when the [levels](./contacts.md#levels-in-a-pile) are on.
8. **rounds**: 3 rounds of pushes between particles that overlap. See [contacts](./contacts.md).
9. **count, push**: particles that touch a body push it, and are pushed back. See
   [particles meet bodies](./particles-meet-bodies.md).
10. **shove, prepare, solve, learn, finish**: each body takes what the particles pushed it by, then
    the bodies are solved against each other and the walls, color after color, 3 times over.
    Bodies with [joints](./joints.md) have a solve of their own, **solveJoined**, beside the other
    for each color, and three passes go over the joints: **prepareJoints** before, **learnJoints**
    after each of the 3 times, **finishJoints** at the end, where a joint may break. Where a rope or a
    cloth is [tied to a body](./ropes-and-cloths.md#on-a-rigid-body), **begin** and **again** have put
    what is tied on its knot before each spring pass, **give** hands the body what it was pulled by
    before it is solved, and **follow** puts the knot back on it after.
11. **uncover, cover**: in the last substep only, each body writes itself in a second grid, where
    the particles will find it during the next step.
12. **finish**: a particle that hardly moved stays where it was, at rest; any other gets its new
    speed, how far it moved over the length of the substep, then the drag and the speed limit.
    See [contacts](./contacts.md) and [stability](./stability.md).

The bodies are solved after the particles have pushed them, so the ground and the other bodies have
the last word in each substep: with the bodies first, a crate under a falling cloth went 190 mm
into the floor, and 6 mm with the bodies last ([decision 053](../decisions/053-rigid-bodies-as-blocks-after-the-particles.md)).

## Before the steps

Before it writes the steps, `update` writes on the GPU what changed since the last frame: gravity,
if another was set (every sleeping body then wakes); the bodies added, commanded or changed; and
the sets of particles that came in or left. A [ground with hills](./api-walls.md#ground) that
changes, given new heights or moved by a shader of `ground.animate` or `ground.compute`, is written
before each step it changes in, and every body wakes for that step. When the particles carry names, one more pass,
`comings`, marks them by their names; a world with a single set of loose particles writes all of
its rows again instead.

## A world with no particles

It runs the passes of the bodies alone: those of once a step, then in each substep begin, prepare,
the solves and finish. No address book; no shove and no second grid, unless the world was made
with `particles`.

## What it costs

Most passes run over every particle or every body once. A few run many times:

- the springs: spring passes × groups, 4 × 12 = 48 launches a substep for a cloth with 12 links;
- the rounds: 3 a substep, each reading the 27 cells around every particle;
- the solve of the bodies: 3 times (one launch per color, then learn), 33 launches a substep with
  the 10 colors there is room for by default. A body not of the color being solved stops at once.

What a step costs in milliseconds depends on the scene and the device, and is not given here.
