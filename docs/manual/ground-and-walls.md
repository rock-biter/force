---
title: Walls and the ground
group: How the engine works
order: 10
---

Pour sand into a glass box with no lid. The sand falls, piles up on the bottom and stops at the
four sides. The bottom and the sides never move, and they have no end you could fall off: they
are *walls*. The bottom is the *ground*, and it can also have hills. Every option is in
[Walls and ground](./api-walls.md). A surface of any triangles, with overhangs and holes, a room or a
rock from a modelling program, is a [mesh](./api-mesh.md).

## A wall is a three.js Plane

```ts
import { Ground, Wall, World, requestGPUDevice } from 'force-gpu'

const device = await requestGPUDevice()
const world = new World({ device, ground: new Ground(), particles: { radius: 0.1 } })

// the glass box: 2 m from its middle to each side, four walls that face inward
world.add(
  new Wall({ normal: [1, 0, 0], constant: 2 }), // at x = −2, facing +x
  new Wall({ normal: [-1, 0, 0], constant: 2 }), // at x = 2, facing −x
  new Wall({ normal: [0, 0, 1], constant: 2 }), // at z = −2, facing +z
  new Wall({ normal: [0, 0, -1], constant: 2 }), // at z = 2, facing −z
)
await world.init()
```

A wall is said as three.js says a `Plane`: a *normal*, the way out of the wall toward where things
are, and a *constant*. The points `p` on the wall are those where `normal · p + constant = 0`. The
wall at x = −2 faces +x, so its normal is `[1, 0, 0]`; the point (−2, 0, 0) is on it, and
1 × (−2) + constant = 0 gives a constant of 2 m. A `Plane` of three.js gives both:
`new Wall({ normal: plane.normal.toArray(), constant: plane.constant })`.

Everything behind the plane is solid: a particle or a body that finds itself there is pushed out
to the front. Start everything in front of every wall. A level ground is a wall too: normal
`[0, 1, 0]`, constant 0, the floor at y = 0.

Particles, ropes, cloths, soft bodies and rigid bodies all meet walls. How much they grip and
bounce there is the [material](./materials-and-gravity.md) of the wall and of what touches it.

## Walls never move

A world has 6 walls at most, a level ground among them. They are given with `world.add` before
`init`, and stay where they are: a wall cannot be moved, and `world.remove` of a wall throws
`Error`. `world.clear` takes them out with everything else.

Something that moves and pushes, a paddle, a lift, a door, is a *kinematic* body: one you move
with `moveTo` and `turnTo` at every frame, and that nothing in the simulation stops. Something that has an
edge, a table top, a step, is a *fixed* body: it never moves either, but it has a shape and an
end.

```ts
import { Body } from 'force-gpu'

// a table top that never moves, and a paddle 4 m wide that you slide along x
world.add(new Body({ type: 'fixed', shape: { box: [2, 0.1, 1] }, position: [0, 1, 0] }))
const paddle = world.add(
  new Body({ type: 'kinematic', shape: { box: [0.2, 1, 4] }, position: [-1.5, 0.5, 0] }),
)

// at every frame, before world.update
paddle.moveTo([Math.sin(time) * 1.5, 0.5, 0])
```

A kinematic body goes through walls: keep it inside them yourself. See
[Rigid bodies](./rigid-bodies.md#dynamic-kinematic-fixed).

Walls are not drawn: FORCE draws nothing. Draw your own in the same place, a `GridHelper` for the
floor, the edges of a box.

## A ground with hills

A world has one ground, given when it is made with the `ground` option, not with `add`. With no
numbers it is level, at y = 0. With a grid of heights it has hills: the displacement map you know
from three.js, as numbers. Its technical name is a *heightfield*.

```ts
const POINTS = 65 // heights along each side
const SIZE = 32 // meters
const heights = new Float32Array(POINTS * POINTS)
for (let row = 0; row < POINTS; row++) {
  for (let column = 0; column < POINTS; column++) {
    const x = -SIZE / 2 + (column * SIZE) / (POINTS - 1)
    const z = -SIZE / 2 + (row * SIZE) / (POINTS - 1)
    heights[column + row * POINTS] = 3 * Math.exp(-(x * x + z * z) / 32) // a hill 3 m high
  }
}
const ground = new Ground({ heights, rows: POINTS, columns: POINTS, size: [SIZE, SIZE] })
const world = new World({ device, ground, particles: { radius: 0.1 } })
```

The grid is laid out as the vertices of
`new PlaneGeometry(SIZE, SIZE, POINTS − 1, POINTS − 1).rotateX(−Math.PI / 2)`: height k is the y of
vertex k, the first row is the one farthest along −z, each row goes from −x to +x, and the ground
is centered on the origin. Each square is two triangles, cut as three.js cuts them, so what
touches the ground is what you draw. [Walls and ground](./api-walls.md#a-ground-with-hills) shows
the mesh.

[Sand on hills](../../examples/hills/ "demo")

## A ground that changes

A ground with hills can change while the world runs, in three ways.

- **`ground.update({ heights })`: new numbers from JavaScript.** For a change now and then: a level
  loaded, an image read as heights. The heights are copied, checked and sent to the GPU before
  the next steps. Cheap on a small grid; on a Mac M1 about 1 ms more a step up to 257 × 257
  points, about 15 ms at 1025 × 1025. It can also give another grid or another size.
- **`ground.animate(wgsl)`: a function that says how high a point is.** For a ground that moves
  at every frame, a swell, a wave: the GPU runs it before every step. Its inputs are the place
  (x and z in meters), the height given as numbers, and the simulated time in seconds; it can
  read 8 numbers you change from JavaScript, `ground.values`, with `value(k)`.

  ```ts
  await ground.animate(/* wgsl */ `
    fn height(place: vec2f, base: f32, time: f32) -> f32 {
      return base + value(0) * sin(place.x * 0.5 + time * value(1));
    }
  `)
  ground.values.set([0.3, 1]) // 0.3 m high, 1 radian a second
  ```

- **`ground.compute(write)`: compute passes of your own.** For what a function of a place and a
  time cannot say: a ground that remembers where it was dug, or that reads the bodies on it. You
  are given an encoder and the textures of the heights before each step, and you write plain
  WebGPU. Give `false` in a step where you write nothing, and the bodies on it can sleep.

[A ground that waves](../../examples/waves/ "demo")

[A ground that gives way](../../examples/tracks/ "demo")

`animate` and `compute` take each other's place; called with nothing, they take the shader or the
passes away, and the ground stays as it last was.

**The ground carries what lies on it.** The same grid at other heights is the same ground gone
there over the next step: a crate on it goes up or down with it, as on a lift. It moves up and
down only: a wave that travels drags nothing sideways. Another grid or another size is another
ground, and carries nothing: what ends up inside it is pushed out over a few steps.

## Asking how high it is

```ts
const y = ground.heightAt(4, -2) // meters, on the same triangles; undefined off the ground
```

`heightAt` works on the CPU, from the numbers last given: for putting things on the ground. With
`animate` or `compute` the heights are on the GPU alone, and `heightAt` goes on saying the old
ones until `await ground.read()` brings them back, a frame or two late.

## Limits

- **One height for each place:** no caves, no overhangs, no holes, one material for the whole
  ground.
- **Where it ends, things fall:** the grid has a rim, not walls. Add walls, or raise its border.
- **Squares no narrower than the radius of the particles,** and 8192 points a side at most.
- **A ground with hills is not one of the 6 walls,** and cannot be changed for a level one. A
  level ground has no `update`, `animate` or `compute`: they throw `Error`. For a ground that must
  start level and change later, give heights that are all 0.
- **No body sleeps while a shader writes the ground**, and every rigid body wakes at a step in
  which your passes write.
