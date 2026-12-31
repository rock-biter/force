---
title: Ropes, cloths and soft bodies
group: How the engine works
order: 11
---

Take a string of beads. Each bead is a small ball, and the thread between two beads keeps them
from drifting apart. Lay many such strings side by side and tie each bead to its neighbours, and
you have a piece of cloth. That is how FORCE makes ropes, cloths and nets of your own: *particles*, the
same small balls as a heap of sand, joined two by two by *springs*. How a spring is solved is in
[Springs](./springs.md); every option is in [Rope](./api-rope.md), [Cloth](./api-cloth.md) and
[Soft body and ties](./api-soft-body.md).

A world takes them only if it was made with `particles: { radius }`, and all their particles have
that radius. They are added before `init`, and stay until the world is cleared.

## A rope

```ts
import { Ground, Rope, World, requestGPUDevice } from 'force-gpu'

const device = await requestGPUDevice()
// particles of 5 cm of radius, so 10 cm apart along a rope
const world = new World({ device, ground: new Ground(), particles: { radius: 0.05 } })

// from a point 4 m up to one 3 m to the side: 31 particles, held by the first, so it swings down
const rope = world.add(new Rope({ from: [0, 4, 0], to: [3, 4, 0] }).pinStart())
await world.init()
```

A rope is a chain of particles one diameter apart, each joined to the next. Say it in one of three
ways: by how many particles (`particles: 20`), by how long (`length: 3`, in meters, rounded to a
whole number of diameters), or by its two ends (`from` and `to`). With `particles` or `length` it
lies along Z through `position`, turned by the quaternion `turn`.

## A cloth

```ts
import { Cloth } from 'force-gpu'

// 40 × 30 particles, 10 cm apart: 3.9 × 2.9 m, upright, its middle 4 m up, held by its top row
const cloth = world.add(new Cloth({ columns: 40, rows: 30, position: [0, 4, 0] }).pinRow(0))
```

A cloth is laid out as a three.js `PlaneGeometry` with `columns − 1` × `rows − 1` segments: in its
own XY plane, facing +z, row 0 on top, each row from left to right. Particle `i` is vertex `i` of
that plane, so the plane's triangles join the right particles when you draw it.

Each particle is joined to its neighbours by 4, 8 or 12 springs (`links`, 12 by default): along
its row and column, which keep it from stretching; the diagonals too, which keep its squares from
slanting; and the particles two places away, which make it bend in curves, not creases.

[A cloth's links](../../examples/docs/live/cloth-links/ "live")

## A soft body of your own

A net, a sack, a jelly cube, a shape from a 3D model: give the particles and the springs yourself.

```ts
import { SoftBody } from 'force-gpu'

// a triangle 30 cm a side, 2 m up: x, y, z and 1 / mass (1 kg) for each particle
const triangle = world.add(
  new SoftBody({
    positions: new Float32Array([0, 2, 0, 1, 0.3, 2, 0, 1, 0.15, 2.26, 0, 1]),
    springs: [0, 1, 1, 2, 2, 0], // pairs of particles, as the index of a LineSegments
  }),
)
```

Each spring rests at the distance its two particles have at the start, so the body starts at rest
in the shape you give. It holds its shape only through its springs: a cube of 8 corners and 12
edges folds flat; it needs diagonals to stand.

From 0.23.0, a jelly, a rubber ball or a toy needs no springs and no particles: give a `shape`, and
the body is a piece of a rubber-like material, which keeps its volume, and is met on the surface it
is drawn with.

```ts
// a ball of jelly 30 cm in radius, 3 m up
world.add(new SoftBody({ shape: { ball: 0.3 }, position: [0, 3, 0], stiffness: 100 })) // kPa
```

See [a body that holds its shape](./api-soft-body.md#a-body-that-holds-its-shape), and, for a part of a
character, [a character with soft parts](./soft-characters.md).

[Soft bodies](../../examples/jelly/ "demo")

[A net of ropes](../../examples/rope-net/ "demo")

## Holding them still

A held particle stays where it starts, as if it had no end of mass: the nail a curtain hangs from.

| Thing | Methods |
| --- | --- |
| `Rope` | `pin(...k)`, `pinStart()`, `pinEnd()` |
| `Cloth` | `pin(column, row)`, `pinRow(row)`, `pinColumn(column)`, `pinCorners(size = 1)` |
| `SoftBody` | `pin(...k)`, or a 1 / mass of 0 in `positions`; one given as a `shape`, from 0.23.2, [`pin((x, y, z) => …)`](./api-soft-body.md#holding-a-part-of-it) |

They chain, and are called before `init`. A held particle cannot be let go, or moved, once the
world runs.

## On a rigid body

From 0.24.0. With a `Body` as the last thing you give it, each of those methods of a rope and a cloth
ties the particles to that body in place of the world: a crate at the end of a rope, a swing, a flag on a pole that you
move.

```ts
// a crate of 50 kg that hangs from a rope of 2 m, tied to the middle of its top
const crate = world.add(new Body({ shape: { box: [0.4, 0.4, 0.4] }, position: [0, 1, 0], mass: 50 }))
const rope = new Rope({ from: [0, 3.2, 0], to: [0, 1.2, 0] })
world.add(rope.pinStart().pinEnd(crate))
```

It goes both ways: the crate hangs from the rope, and pulls it. A body that you move, a `kinematic`
one, pulls and is not pulled: a car that tows a box. What to know:

- **They are tied as they stand when the world starts.** Lay the rope so that its end is where the
  knot belongs.
- **Tie it at the surface of the body.** A tied particle does not touch its body, but the others do:
  those that start inside it are pushed out.
- **A rope holds any weight.** Between two places it is held at, where one is a body, the engine adds
  a [tether](./joints.md#heavy-loads-on-long-chains), a joint that keeps the two from going farther
  apart than the rope is long. So a crate of 1000 kg on a rope of 1 kg stays within a millimeter of
  where it should be. The particles between the two stretch a little while it swings: along them the
  rope of 2 m was 2.12 m long, and 2 m again once it hung still. A rope with a `give` stretches as you
  asked, and has no tether.
- **A cloth has none.** One of 1 m and 11 × 11 particles held a box of 5 kg well; under 50 kg it
  stretched and bounced by 30 cm.
- **The body carries what is tied to it:** the mass of the tied particles counts as its own. It is
  added to the same world before `init`, and stays there: `world.remove` of it throws while the
  world runs. `place` moves the body and the tied particles, not the rest of the rope, which is then
  pulled after it.

The seat of a swing in [every joint in one place](../../examples/joints/) hangs from two ropes.

A soft body given as a `shape` is held by a rigid body in the same way: [holding it by a rigid
body](./api-soft-body.md#holding-it-by-a-rigid-body).

## Give and damping

*Give* is how much a spring stretches under a pull, in millimeters per newton: with 1 mm/N, a
particle of 1 kg, which weighs 9.81 N, hangs from it about 1 cm lower. 0, the default, is a rod.
Its technical name is *compliance*, the inverse of stiffness. A cloth has a second give,
`bendGive`, for the springs against folding: 1 mm/N by default, more for finer folds.

*Damping* is how fast a spring stops quivering in length: 0, the default, never; 1, at once,
with no bounce. It does not stop a rope swinging as a pendulum, since that does not change its
length: for that, slow every particle with `world.particles.set({ drag: 0.5 })`, in 1 / s.

[A rope's give](../../examples/docs/live/rope-give/ "live")

## A cloth with a thickness

Particles are balls, and a crate corner can slip between two of them. Give a cloth a `thickness`,
in meters, and rigid bodies and loose particles meet it as a smooth surface that thick, not as
its balls:

```ts
new Cloth({ columns: 40, rows: 40, position: [0, 3, 0], thickness: 0.1 })
```

As thick as its particles, here 10 cm for a radius of 5 cm, no corner of a crate passes between
two of them; thinner, some do. The cloths of a world given a thickness must all be given the same
one: two different ones throw `RangeError` at `init`.

## Ties between them

`world.tie` puts one spring between a particle of one thing and a particle of another: the end of
a rope tied to the corner of a cloth, two cloths sewn along an edge.

```ts
// particles of 5 cm: the rope above has 31 particles, 0 to 30; column 39 of row 0 is the cloth's top right corner
world.tie(rope, 30, cloth, 39)
```

A tie rests at the distance between its two particles when the world starts, unless you give it
a `rest`; it takes a `give` and a `damping` as the others. Both things must have been added.

## Grabbing them

`world.grab` takes hold of a rope, a cloth or a soft body under the pointer, with a ray as
three.js's `Raycaster` gives it:

```ts
raycaster.setFromCamera(pointer, camera)
const grip = await world.grab(raycaster.ray.origin.toArray(), raycaster.ray.direction.toArray())
grip?.moveTo([x, y, z]) // while the pointer drags
grip?.release() // when it lets go
```

It picks the particle nearest the camera within 1.5 radii of the ray, and holds it with its
neighbours within `reach`, 10 radii by default, less and less firmly toward the rim. It reads the
particles back from the GPU, so it is async, a few milliseconds, and gives `undefined` if the ray
meets none. A world has one hand: a new `grab` lets the last go. See
[grab](./api-world.md#grab).

## Drawing them

The particles change places in the GPU's buffers at every step. So every particle has a *name*
that never changes, and the world keeps a *register* that gives, for each name, where that
particle is now. Particle `i` of a rope, a cloth or a soft body is the name `thing.first + i`. A
cloth is drawn as its `PlaneGeometry`, a rope as a line or a tube through its names in order. See
[Names and the register](./drawing.md#names-and-the-register), and with three.js
[ropes and cloths](./render-threejs.md#ropes-and-cloths).

## What to know

- A world with a cloth runs 3 substeps and 4 passes over the springs in each by default. Long ropes
  stretch with too few: see [Springs](./springs.md#why-long-ropes-stretch).
- A cloth falling fast can pass through itself where it folds: 3 substeps, the default with a
  cloth, stopped it in the tests, 2 did not. See [Stability](./stability.md).
