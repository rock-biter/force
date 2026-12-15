---
title: Walls and ground
group: API
order: 7
---

A `Wall` is a flat plane with no end that bodies and particles meet: the four sides of a box that
keeps a heap in, a slope, a ceiling. The `Ground` is the floor at y = 0, which is a wall too, or
[a ground with hills](#a-ground-with-hills), which is a grid of heights. Walls
set the limits of a scene, and never move: what moves and pushes is a kinematic body
([decision 086](../decisions/086-walls-stay-where-they-are.md)).

```ts
import { Ground, Wall, World } from 'force-gpu'

const world = new World({ device, ground: new Ground(), particles: { radius: 0.1 } })

// a box with no lid, 12 m from its middle to each side: four walls that face inward
world.add(
  new Wall({ normal: [1, 0, 0], constant: 12 }), // the wall at x = −12, facing +x
  new Wall({ normal: [-1, 0, 0], constant: 12 }), // at x = 12, facing −x
  new Wall({ normal: [0, 0, 1], constant: 12 }), // at z = −12, facing +z
  new Wall({ normal: [0, 0, -1], constant: 12 }), // at z = 12, facing −z
)
await world.init()
```

Walls are not drawn: FORCE draws nothing. Draw your own, a `GridHelper` for the floor, the edges of
a box, in the same place.

## Wall

```ts
new Wall(options: WallOptions)
```

A wall is said as three.js says a `Plane`: a normal and a constant. The points `p` on the wall are
those where `normal · p + constant = 0`. The normal points out of the wall, toward where things
are. Everything behind the plane is solid: a particle that finds itself there is pushed out to the
front. Start bodies in front of every wall.

A concrete case: a wall at x = −12 that faces +x. Its normal is `[1, 0, 0]`. A point on it is
(−12, 0, 0), and 1 × (−12) + constant = 0, so the constant is 12.

### WallOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `normal` | `Vec3` | | required | The way out of the wall, toward where things are. Any length: it is made of length 1. |
| `constant` | `number` | m | 0, a wall through the origin | Where the plane is: `normal · p + constant = 0` on it. |
| `material` | `Material` | | the world's own | From 0.2.2. What it is made of, for the bodies and the particles that touch it. See [Material](./api-material.md). |

From a three.js plane:

```ts
const plane = new Plane(new Vector3(0, 1, 1).normalize(), 2)
const slope = new Wall({ normal: plane.normal.toArray(), constant: plane.constant })
```

### Throws

`RangeError` if the normal has a length of 0, or a number of the normal or the constant is not a
finite number.

### Properties and methods

| Member | Type | What it is |
| --- | --- | --- |
| `normal` | `Vec3` | As given. Read only. |
| `constant` | `number` | As given. Read only. |
| `material` | `Material \| undefined` | As given. Read only. |
| `plane()` | `() => [number, number, number, number]` | The wall as the shaders read it: the normal made of length 1, then the constant divided by the same length. |

## Ground

```ts
new Ground(options?: GroundOptions)
```

With no heights, a flat floor at y = 0, which bodies and particles rest on ([decision 079](../decisions/079-a-ground-one-adds.md)).
What it is made of is a [material](./api-material.md): the world's own unless given. It is given
to the world with the `ground` option, not with `add`:

```ts
const world = new World({ device, ground: new Ground() })
```

### GroundOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `material` | `Material` | | the world's own | What it is made of, for what touches it. |
| `heights` | `ArrayLike<number>` | m | none: a level ground | After 0.2.2. A height for each point of a grid, row after row: `rows × columns` numbers. See [below](#a-ground-with-hills). |
| `rows` | `number` | | | Points of the grid along z, from 2 to 8192. With `heights`. |
| `columns` | `number` | | | Points of the grid along x, from 2 to 8192. With `heights`. |
| `size` | `[x, z]` | m | | How wide the ground is along x and along z. With `heights`. |

Throws `RangeError` if the heights are not `rows × columns` finite numbers, a side of the grid has
fewer than 2 points or more than 8192, the size is not more than 0, or rows, columns or a size
are given with no heights.

| Member | Type | What it is |
| --- | --- | --- |
| `height` | `number` | 0, in meters: the height of a level ground. |
| `wall` | `Wall \| undefined` | The wall a level ground is: normal `[0, 1, 0]`, constant 0. Nothing for a ground with hills. |
| `material` | `Material \| undefined` | As given. |
| `heights` | `Float32Array \| undefined` | A copy of the heights given; nothing for a level ground. |
| `rows`, `columns` | `number` | As given; 0 for a level ground. |
| `size` | `[x, z]` | As given, in meters. |
| `cell` | `[x, z]` | Meters between two points of the grid, along x and along z. |
| `heightAt(x, z)` | `number \| undefined` | How high the ground is there, in meters, on the triangle the engine has there; nothing where the ground does not reach. Worked out on the CPU: nothing is read from the GPU. |

Without a ground a world has no floor at all, and what nothing holds falls for ever: a scene in
space, with [gravity](./api-gravity.md) toward a point, has none.

## A ground with hills

After 0.2.2. A ground can be a grid of heights, a *heightfield*: the displacement map you know
from three.js, as numbers ([decision 104](../decisions/104-a-ground-with-hills-as-a-grid-of-heights.md)).
It never moves. Particles, ropes, cloths, soft bodies and rigid bodies, boxes, balls and capsules,
all meet it.

```ts
import { Ground, World } from 'force-gpu'
import { Mesh, MeshStandardMaterial, PlaneGeometry } from 'three/webgpu'

const POINTS = 65 // heights along each side
const SIZE = 32 // meters

// a height for each point: row 0 is the one farthest along −z, each row goes from −x to +x
const heights = new Float32Array(POINTS * POINTS)
for (let row = 0; row < POINTS; row++) {
  for (let column = 0; column < POINTS; column++) {
    const x = -SIZE / 2 + (column * SIZE) / (POINTS - 1)
    const z = -SIZE / 2 + (row * SIZE) / (POINTS - 1)
    heights[column + row * POINTS] = 3 * Math.exp(-(x * x + z * z) / 32)
  }
}
const ground = new Ground({ heights, rows: POINTS, columns: POINTS, size: [SIZE, SIZE] })
const world = new World({ device, ground, particles: { radius: 0.1 } })

// the same ground, drawn: height k is the y of vertex k
const geometry = new PlaneGeometry(SIZE, SIZE, POINTS - 1, POINTS - 1).rotateX(-Math.PI / 2)
for (let k = 0; k < heights.length; k++) geometry.attributes.position.setY(k, heights[k])
geometry.computeVertexNormals()
scene.add(new Mesh(geometry, new MeshStandardMaterial()))
```

**The layout is that of a `PlaneGeometry`.** The ground is centered on the origin. Height k is
vertex k of `new PlaneGeometry(size[0], size[1], columns − 1, rows − 1).rotateX(−Math.PI / 2)`:
the first row is the one farthest along −z, and each row goes from −x to +x.

**Each square is two triangles, cut as three.js cuts them:** from the point (column, row + 1) to
(column + 1, row). So what a particle touches is what you draw. A ball tested against the other
cut would rest a little above or below the mesh, wherever a square is not flat. `heightAt` gives
the height on the same triangles, for putting things on the ground:

```ts
const y = ground.heightAt(4, -2) // meters, or undefined off the ground
```

[Sand on hills](../../examples/hills/ "demo")

### How a particle meets it

A particle is tried against the triangles of the squares its shadow falls on
([decision 106](../decisions/106-how-things-meet-a-ground-with-hills.md)), by the point of each
triangle nearest to its center: on the face, on an edge or at a corner.

- On a slope it rests a radius from it, along the slope's normal, and friction holds it or lets it
  slide by the materials of the two, as on a wall.
- In a valley it touches both slopes.
- On a ridge it is pushed away from the edge itself, not by the plane of the slope beyond it.
- Where two triangles lie flat side by side, their shared edge pushes nothing aside: an edge counts
  only where the ground folds as a ridge by more than 5°.
- A particle that is under the ground is inside it, since a grid has one height for each place:
  it is put back on the surface, and the jump is not read as a speed.
- It bounces off the ground by the bounce of the two materials, as off a wall.

Measured on the GPU, a particle at a time: at rest on a slope of 20° with µ 1, exactly a radius
from it; in a valley of 45°, where touching both slopes puts it, to a tenth of a millimeter; sent
across a level ground of small squares with no friction, its speed sideways unchanged after 6 m.

### How a rigid body meets it

A ball is a point with its radius around it, and meets the ground as a particle does, by the
nearest point of each triangle under it. A capsule is a segment with a radius: it is tried at its
two ends and at points between them, 5 at most, never farther apart than the capsule is wide. So a
capsule lying across a ridge, both its ends in the air, rests on the ridge.

A box touches the ground in two ways. With its 8 corners, each met as a ball of no radius: all a
box needs on a level ground, on a slope, in a valley. And with its faces, where the ground comes
up into one between its corners: every edge of the ground that is a ridge is cut to the part of it
that is under the box, and the two ends of that part push the face they are under. So a box
astride a ridge, its four lower corners in the air, rests on the ridge.

To a body each slope it touches is one more wall: the same friction and bounce by the two
materials, the same sleep, the same rolling resistance. A body touches 4 slopes at most at once
(`GROUNDS`). One that is under the ground is pushed back up over a few steps, as a body made
inside another is.

Measured on the GPU, a body at a time, in Chrome and in Safari: a ball rolling down a slope of
20° covers 4.79 m in 2 s, where a ball that rolls without slipping covers 4.79 m, and one with no
friction 6.71 m, where sliding gives 6.71; in a valley of 45° it stops touching both slopes, its
center 0.3535 m over the bottom for 0.3536; it bounces back to 0.62 m for 0.64 with a bounce of
0.8; a capsule across a roof rests on its top; of 200 balls and capsules let fall on hills none
ended under the ground.

And boxes: a tower of ten crates on a level ground given as heights ends where it ends on a level
wall, to the last digit read; a crate sent across such a ground with no friction keeps its speed
and does not hop on the seams; a crate astride a roof rests on its top, whether points of the grid
are under it or not; it bounces back to 0.642 m for 0.64; of 240 crates, balls and capsules let
fall on hills none ended under the ground, and 220 slept after 25 s. A crate sliding down a slope
of 20° with a friction of 0.2 covers 3.20 m in 2 s where the formula gives 3.02: the same as on a
wall that leans, so this is the engine's, not the ground's.

### What to know

- **A box is tried against the ridges of 8 squares each way at most.** A box wider than 8 squares
  of the ground can have a ridge come up into it past those.
- **A box whose edge lies across a ridge,** neither on a face nor on a corner, is pushed by the
  face nearest to the ridge, not along the way between the two edges: it holds, and may rock.
- **Squares no narrower than a particle's radius.** `init` throws `RangeError` otherwise: a
  particle is tried against 3 squares each way at most.
- **Where the ground ends, things fall.** The grid has a rim, not walls: add walls around it, or
  raise its border.
- **A ground with hills is not one of the 6 walls,** and a world has one ground, given when it is
  made: for another, make another world.
- **One height for each place:** no caves, no overhangs. No holes yet, and one material for the
  whole ground.
- **The heights are kept in two textures** of one 32-bit float a point
  ([decision 105](../decisions/105-heights-in-a-texture.md)): 8 bytes a point, 8 MB for
  1025 × 1025. The world makes them at each `init`.
- **What it costs,** on a Mac M1 that was busy with other work, side by side with a level ground:
  a deep heap of 100 000 particles, 5 to 15% more a step; one layer of 100 000, where every
  particle touches the ground, 30 to 50% more. Not yet measured on a quiet machine, or on a phone.

## Walls in a world

- **Six at most, a level ground among them** (`WALLS`, [decision 084](../decisions/084-walls-as-things-met-by-bodies-and-particles.md)).
  So with a ground, the sixth wall added throws `RangeError`; without one, the seventh.
- **Given before `init`**, with `world.add`. After `init`, `add` of a wall throws `Error`.
- **They stay where they are.** A wall cannot be moved, and `world.remove` of a wall throws
  `Error`. `world.clear` takes the walls out with everything else: give them again before the next
  `init`. The ground, an option of the world, stays.
- **Bodies and particles meet them.** A kinematic body goes through them, as the demos' hand does.
- The friction and the bounce between a body and a wall are those of their two
  [materials](./api-material.md); so is the friction between a particle and a wall.
