---
title: Walls and ground
group: API
order: 8
---

A `Wall` is a flat plane with no end that bodies and particles meet: the four sides of a box that
keeps a heap in, a slope, a ceiling. The `Ground` is the floor at y = 0, which is a wall too, or
[a ground with hills](#a-ground-with-hills), which is a grid of heights. A surface of any triangles is a [mesh](./api-mesh.md). Walls
set the limits of a scene, and never move: what moves and pushes is a kinematic body
([decision 086](../decisions/086-walls-stay-where-they-are.md)). How they work, and which way to
make a ground change, is told from the start in [walls and the ground](./ground-and-walls.md).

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
| `heights` | `ArrayLike<number>` | m | none: a level ground | From 0.21.0. A height for each point of a grid, row after row: `rows × columns` numbers. See [below](#a-ground-with-hills). |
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
| `size` | `[x, z]` | As given, in meters; `[0, 0]` for a level ground. |
| `cell` | `[x, z]` | Meters between two points of the grid, along x and along z; `[0, 0]` for a level ground. |
| `origin` | `[x, z]` | Where the first height is, in meters: the corner at −x and −z, `[−size[0] / 2, −size[1] / 2]`. |
| `update(change)` | `(change: Partial<GroundHeights>) => void` | From 0.21.0. Gives a ground with hills other heights, and another grid or size if they are said. See [below](#a-ground-given-other-heights). |
| `animate(code?)` | `(code?: string) => Promise<void>` | From 0.21.0. Has the heights written by a shader at every frame, or by none. See [below](#a-ground-written-by-a-shader). |
| `values` | `Float32Array` | Eight numbers for that shader, which reads them with `value(k)`. Change them at any time. |
| `shader` | `string \| undefined` | The code given to `animate`, if any. |
| `read()` | `() => Promise<void>` | Brings the heights back from the GPU, where a shader wrote them: `heights` and `heightAt` then say the ground as it is now. |
| `compute(write?)` | `(write?: GroundWriter) => void` | From 0.21.0. Has the heights written by compute passes of your own, before every step. See [below](#passes-of-your-own). |
| `writer` | `GroundWriter \| undefined` | The function given to `compute`, if any. |
| `heightAt(x, z)` | `number \| undefined` | How high the ground is there, in meters, on the triangle the engine has there; nothing where the ground does not reach. Worked out on the CPU: nothing is read from the GPU. 0 everywhere for a level ground. |

`GroundHeights` is the grid of a ground with hills, the four numbers of the table above that
`update` takes: `{ heights, rows, columns, size }`. `GROUND_POINTS` is 8192, the most points a
side of the grid can have.

Without a ground a world has no floor at all, and what nothing holds falls for ever: a scene in
space, with [gravity](./api-gravity.md) toward a point, has none.

## A ground with hills

From 0.21.0. A ground can be a grid of heights, a *heightfield*: the displacement map you know
from three.js, as numbers ([decision 104](../decisions/104-a-ground-with-hills-as-a-grid-of-heights.md)).
Particles, ropes, cloths, soft bodies and rigid bodies of every shape all meet it. It
does not move by itself; [`update`](#a-ground-given-other-heights) gives it other heights.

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

### A ground given other heights

```ts
ground.update({ heights }) // the same grid, other heights
ground.update({ heights: finer, rows: 129, columns: 129 }) // another grid
ground.update({ size: [64, 64] }) // the same heights, spread wider
```

`update` takes what `new Ground` takes for its grid, `heights`, `rows`, `columns` and `size`, and
changes only what is given ([decision 108](../decisions/108-a-ground-given-other-heights.md)). It
can be called while the world runs. Before its next steps the world writes the heights on the GPU,
wakes the bodies that sleep and finds their contacts with the ground again. What ends up under the
new ground is put back on it; what is left in the air falls.

An image as a ground is this: draw it on a canvas as many pixels wide and high as the grid has
points, which resamples it whatever its own size, and read how light each pixel is.

```ts
const canvas = new OffscreenCanvas(columns, rows)
const context = canvas.getContext('2d')
context.drawImage(image, 0, 0, columns, rows)
const pixels = context.getImageData(0, 0, columns, rows).data
const heights = new Float32Array(columns * rows)
for (let k = 0; k < heights.length; k++) heights[k] = (pixels[k * 4] / 255) * 3 // white: 3 m
ground.update({ heights })
```

What to know of it:

- **The ground carries what lies on it** ([decision 110](../decisions/110-a-ground-that-moves-carries.md)).
  The same grid and size at other heights is the same ground gone there over the next step: a
  rigid body on it goes up or down with it, at its speed, and goes on when it stops, as on a
  lift. Measured: on a ground rising 0.3 m/s or 1 m/s, or sinking 0.5 m/s, a ball, a crate and a
  capsule stay at their distance from it to 0.2 mm. Particles follow within 2 to 8 mm. It moves
  up and down only: a wave that travels drags nothing sideways.
- **Another grid or another size is another ground:** it carries nothing to where it is. What
  ends up inside it is put out over a few steps.
- **What it costs.** The heights are copied, checked, sent to the GPU, and a compute pass works
  out a second texture from them. With 20 000 particles on the ground, a step with the heights
  given again took about 1 ms more than one without up to 257 × 257 points, about 3 ms at
  513 × 513, and about 15 ms at 1025 × 1025, on a Mac M1: at that size 12 of them were our
  JavaScript making a million numbers. Fine at every frame for a small ground, not for a large
  one: for that, have a shader write the heights on the GPU, [below](#a-ground-written-by-a-shader).
- **Walls stay.** A ground made wider keeps its walls where they were: give them again, with
  `world.clear` and `init`.
- **A level ground has no `update`:** it throws `Error`. Make the world with a ground with
  heights, all 0 if it must start level.
- Throws `RangeError`, and changes nothing, if the grid cannot be, or its squares would be
  narrower than the radius of the world's particles.

### A ground written by a shader

For a ground that moves at every frame, numbers from JavaScript are too slow on a large grid.
`animate` takes a piece of WGSL instead, with a function that says how high a point is, and the
engine runs it on the GPU before every step
([decision 109](../decisions/109-a-ground-written-by-a-shader.md)). It is a fragment shader for
heights: given a place, a height.

```ts
await ground.animate(/* wgsl */ `
  fn height(place: vec2f, base: f32, time: f32) -> f32 {
    return base + value(0) * sin(place.x * 0.5 + time * value(1));
  }
`)
ground.values.set([0.3, 1]) // value(0): how high, in meters; value(1): how fast
```

| | |
| --- | --- |
| `place` | The x and the z of the point, in meters. |
| `base` | The height the point has from the numbers given with `new Ground` or `update`: the shader can add to hills, or to an image. |
| `time` | The seconds of simulated time at the step that follows: the shader runs before each step. |
| `value(k)` | Number k of `ground.values`, from 0 to 7: what a slider changes, with no new shader. |

The code can have other functions of its own, a noise for one. `await ground.animate()` takes the
shader away: the ground stays as it last wrote it, until an `update`.

What to know of it:

- **The heights are on the GPU alone.** `ground.heights` and `ground.heightAt` go on saying the
  numbers last given. `await ground.read()` brings back what the shader wrote, a frame or two
  late: enough to draw the ground, or to put a thing on it.

  ```ts
  await ground.read()
  const heights = ground.heights // a Float32Array, for a ground with hills
  if (heights) for (let k = 0; k < heights.length; k++) position.setY(k, heights[k])
  position.needsUpdate = true
  ```

- **Code that does not compile** makes `animate` reject with an `Error` that says the line and
  what the compiler found, and the ground stays as it was. Before `init`, the code is kept and
  `init` compiles it.
- **It carries what lies on it,** as with `update`: under a swell of 40 cm, sand and 60 crates,
  balls and capsules rode it for ten seconds, and none ended under the ground.
- **No body sleeps** while a shader writes the ground.
- **What it costs.** With 20 000 particles on the ground, a step with the shader took 0.7 ms more
  than one without at 257 × 257 points, and 3 ms more at 1025 × 1025, on a Mac M1: a fifth of
  what the same ground costs from numbers.
- **Nothing checks what the function gives.** A number that is not one, or a cliff, is the ground.
- Throws `Error` for a level ground.

### Passes of your own

A function of a place and a time cannot dig where it dug before, or read the bodies on the
ground. For that, write the heights with compute passes of your own, in plain WebGPU on the
world's device ([decision 111](../decisions/111-passes-of-ones-own-for-the-ground.md)). The ground
calls you before each step, with an encoder and its textures:

[A ground that gives way](../../examples/tracks/ "demo")

```ts
ground.compute((encoder, at) => {
  // `at` is a GroundStep: the textures to read and write, and where and when (table below)
  const pass = encoder.beginComputePass()
  pass.setPipeline(pipeline)
  pass.setBindGroup(0, groupFor(at))
  pass.dispatchWorkgroups(Math.ceil(at.columns / 8), Math.ceil(at.rows / 8))
  pass.end()
})
```

```wgsl
@group(0) @binding(0) var before: texture_2d<f32>;
@group(0) @binding(1) var written: texture_storage_2d<r32float, write>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(before);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let at = vec2i(id.xy);
  // the ground as it was, a little lower: it sinks 10 cm a second
  textureStore(written, at, vec4f(textureLoad(before, at, 0).r - 0.1 / 60.0, 0.0, 0.0, 0.0));
}
```

`at`, a `GroundStep`, holds:

| Field | Type | What it is |
| --- | --- | --- |
| `heights` | `GPUTexture` | The heights to write: bind it as `texture_storage_2d<r32float, write>`. |
| `previous` | `GPUTexture` | The heights of one step ago, to read as `texture_2d<f32>`. |
| `base` | `GPUTexture` | The heights given as numbers, with `new Ground` or `update`, to read. |
| `columns`, `rows` | `number` | Points of the grid along x and along z. |
| `origin` | `[x, z]` | Where the first height is, in meters. |
| `cell` | `[x, z]` | Meters between two points, along x and along z. |
| `time`, `step` | `number` | The seconds of simulated time at the step that follows, and how long a step lasts. |

The function itself is a `GroundWriter`: `(encoder: GPUCommandEncoder, at: GroundStep) => boolean | void`.

- **A point you do not write keeps the height it had:** a pass can write only the part of the
  ground it changes.
- **Read `previous`, write `heights`:** a shader cannot read the texture it writes.
- **The textures are other ones after a change of grid.** Make your bind group for those given,
  and again when `at.heights` is not the one of the last call.
- **The ground carries what lies on it** from `previous` to `heights`, as with `animate`.
- **Numbers given with `update` reach you as `base`:** they are no longer the ground.
- **Called before each step, not each frame:** at 30 frames a second, twice in an `update`, each
  time with `at.time` and `at.step` of that step.
- `ground.compute()` takes the passes away. `animate` and `compute` take each other's place.
- Throws `Error` for a level ground.

For a change now and then, a crater at one moment, give `false` in the steps in which you write
nothing ([decision 113](../decisions/113-one-way-to-write-the-ground-with-passes.md)):

```ts
ground.compute((encoder, at) => {
  if (!boom) return false // nothing to write: the ground stays
  boom = false
  // ... the pass that digs
})
```

- **A step in which you write wakes every rigid body,** and the engine works out again what it
  derives from the heights. A step in which you give `false` costs what a ground nobody writes
  costs: bodies at rest sleep. With two bodies on a small ground, 0.29 ms a step against 0.68
  for passes that write at every step.
- **What you added to the encoder before giving `false` is not sent.**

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
(`GROUNDS`): where it is near more, as a ball in a bowl of many small faces, the 4 it is deepest
in. One that is under the ground is pushed back up over a few steps, as a body made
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

- **A ball or a capsule is tried against 6 squares each way at most:** enough for a radius of
  about two squares. A wider one can miss a bump on its far side.
- **A box is tried against the ridges of 8 squares each way at most.** A box wider than 8 squares
  of the ground can have a ridge come up into it past those. The same for each box part of a
  [compound](./shape-compound.md).
- **A box whose edge lies across a ridge,** neither on a face nor on a corner, is pushed by the
  face nearest to the ridge, not along the way between the two edges: it holds, and may rock.
- **Squares no narrower than a particle's radius.** `init` throws `RangeError` otherwise: a
  particle is tried against 3 squares each way at most.
- **Where the ground ends, things fall.** The grid has a rim, not walls: add walls around it, or
  raise its border.
- **A ground with hills is not one of the 6 walls,** and a world has one ground, given when it is
  made. It cannot be taken away, or changed for a level one.
- **One height for each place:** no caves, no overhangs. No holes yet, and one material for the
  whole ground.
- **Centered on the origin,** and one ground for a world.
- **The heights are kept in three textures** of one 32-bit float a point
  ([decision 105](../decisions/105-heights-in-a-texture.md)): the heights, the highest near each
  point, and the heights of before, for a ground that moves. 12 bytes a point, 12 MB for
  1025 × 1025, and 4 more with a shader that writes them.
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
