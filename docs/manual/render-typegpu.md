---
title: TypeGPU
group: Rendering
order: 6
---

[TypeGPU](https://docs.swmansion.com/TypeGPU/) is a toolkit for WebGPU by Software Mansion: no
scene and no materials, like [vgpu](./render-vgpu.md), but the shaders are functions of TypeScript.
You mark a function with `'use gpu'`, a plugin of your bundler turns it into WGSL, and the types of
what it reads are checked as the rest of your code. It can draw what FORCE simulates straight from
the world's GPU buffers, and it needs no trick for it: taking a device that exists and reading a
buffer it did not make are both in its public API. This page has the pieces; the complete program
is the code of the example below, its button `</> code`. The code is for TypeGPU 0.12.12: its API
has changed between versions, and may again.

[Drawn with TypeGPU](../../examples/docs/live/render-typegpu/ "live")

## The same device

Install TypeGPU next to FORCE, with the plugin that turns its functions into WGSL:

```sh
npm install force-gpu typegpu
npm install --save-dev unplugin-typegpu
```

```ts
// vite.config.ts
import typegpu from 'unplugin-typegpu/vite'
import { defineConfig } from 'vite'

export default defineConfig({ plugins: [typegpu()] })
```

Then give TypeGPU the world's device, so that both use the same GPU memory
([what a renderer reads](./drawing.md) says why). TypeGPU wraps a device in a *root*, and
everything it makes on the GPU comes from the root:

```ts
import { requestGPUDevice, World } from 'force-gpu'
import { tgpu } from 'typegpu'

const device = await requestGPUDevice()
const world = new World({ device /* , … */ })
const root = tgpu.initFromDevice({ device })
```

`root.destroy()` does not destroy a device the root was given: the device stays yours. The other
way round works too, `new World({ device: root.device })` with the device TypeGPU made in
`tgpu.init()`, since FORCE needs only the default limits and no feature.

## Reading a buffer TypeGPU did not make

A shader of TypeGPU reads a buffer by a name, and the name is in a list made beforehand, a
*bind group layout*: each name with the type of what the buffer holds. The particles are a list of
`vec4f`, one for each particle, with no length written: the world's buffer is as long as the world
needs. `uniform` and `storage` are those of WGSL: a small value every shader reads, and a long
list.

```ts
import { d, tgpu } from 'typegpu'

const scene = tgpu.bindGroupLayout({ camera: { uniform: d.mat4x4f } })
const ofParticles = tgpu.bindGroupLayout({ centers: { storage: d.arrayOf(d.vec4f) } })
```

A *bind group* then says which buffer each name is. It takes a buffer of TypeGPU, or a `GPUBuffer`
as it is: the world's.

```ts
const camera = root.createBuffer(d.mat4x4f).$usage('uniform') // a buffer TypeGPU makes
const sceneGroup = root.createBindGroup(scene, { camera })

// after `await world.init()`: before it, the particles have no buffer
const particles = world.particles
if (!particles?.buffer) throw new Error('start a world with particles before drawing them')
let centers = particles.buffer
let particlesGroup = root.createBindGroup(ofParticles, { centers })
```

TypeGPU neither copies nor destroys the world's buffer. `d.mat4x4f` and `d.vec4f` are *schemas*:
one is a type in the shader, the layout of the bytes in a buffer and a type of TypeScript at once.

## Shaders in TypeScript

A function marked `'use gpu'` is read by the plugin and written again in WGSL. Inside one, `std`
has what GLSL has, `std.normalize`, `std.dot`, `std.mix`, and `d.vec3f(…)` makes a vector, whose
type in TypeScript is `d.v3f`.

TypeScript has no `*` between two vectors. TypeGPU's answer is `tsover`, a TypeScript of its own
that you install in place of the usual one: not tried here. Without it, write `a.mul(b)`,
`a.add(b)`, `a.sub(b)` and `a.div(b)` on vectors and matrices, as this page does; between plain
numbers `*` and `+` are the usual ones.

```ts
import { d, std } from 'typegpu'

/** The color of a pixel: a sun, and more light from above than from below. */
const lit = (normal: d.v3f, color: d.v3f) => {
  'use gpu'
  const n = std.normalize(normal)
  const sun = std.max(std.dot(n, std.normalize(d.vec3f(3, 10, 5))), 0)
  const sky = 0.5 + 0.5 * n.y
  return d.vec4f(color.mul(0.3 + 0.25 * sky + 0.55 * sun), 1)
}
```

A number of JavaScript that a `'use gpu'` function takes from outside itself, as `RADIUS` below,
is written into the shader as a constant when the shader is made. What changes while the page runs
goes in a buffer.

## Particles

One sphere, drawn once for each particle: an *instanced* draw, as a three.js `InstancedMesh`. The
mesh is a buffer of corners, three for each triangle, and a *vertex layout* says what a corner is.
You give the corners as plain arrays, and TypeGPU lays them out in the buffer by the schema.

```ts
// A corner of a mesh: where it is and its normal.
const Corner = d.struct({ position: d.vec3f, normal: d.vec3f })
const corners = tgpu.vertexLayout(d.arrayOf(Corner))

type V3 = [number, number, number]
const mesh = (data: { position: V3; normal: V3 }[]) => ({
  buffer: root.createBuffer(d.arrayOf(Corner, data.length), data).$usage('vertex'),
  corners: data.length,
})
```

The pipeline has a vertex function and a fragment function. The vertex function takes what a
corner has by its names, and the number of the copy as `$instanceIndex`: the row of its particle
in `ofParticles.$.centers`, which is how a shader reads the name `centers` of that layout. What it gives back with a `$` is for the GPU, `$position` as
`gl_Position`; the rest are varyings, and the fragment function takes them by the same names.

```ts
const RADIUS = 0.1 // meters, of a particle
const DEPTH = { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' } as const

const pipeline = root.createRenderPipeline({
  attribs: corners.attrib,
  vertex: ({ position, normal, $instanceIndex }) => {
    'use gpu'
    const place = ofParticles.$.centers[$instanceIndex].xyz.add(position.mul(RADIUS))
    return {
      $position: scene.$.camera.mul(d.vec4f(place, 1)),
      normal,
      color: d.vec3f(0.31, 0.64, 1),
    }
  },
  fragment: ({ normal, color }) => {
    'use gpu'
    return lit(normal, color)
  },
  primitive: { cullMode: 'back' },
  depthStencil: DEPTH,
})

// What never changes is given once: the mesh and the camera.
const sphere = mesh(round(0, 16, 8)) // a ball of radius 1, 16 sides around and 8 rings
const spheres = pipeline.with(corners, sphere.buffer).with(sceneGroup)
```

TypeGPU makes the WGSL and the pipeline at the first draw, not here: a mistake in a shader is an
exception thrown by that draw.

## A frame

At every frame the world moves on, the camera's matrix is written in its buffer, and one render
pass draws everything. `context` is the canvas, from `root.configureContext({ canvas })`, and
`depth` a depth texture as large as the canvas,
`root.createTexture({ size: [width, height], format: 'depth24plus' }).$usage('render')`. The
seconds, the matrix and the size of the canvas are worked out as in the example's code.

```ts
world.update(seconds) // the time of the frame, a tenth of a second at most
camera.write(matrix) // 16 numbers, column after column: three.js's projection × view

const encoder = root.createCommandEncoder()
const pass = encoder.beginRenderPass({
  colorAttachments: { view: context, clearValue: [0.91, 0.91, 0.91, 1] },
  depthStencilAttachment: { view: depth },
})
// every corner of the sphere, for each particle
spheres.with(particlesGroup).with(pass).draw(sphere.corners, particles.count)
pass.end()
encoder.submit()
```

If sets of particles come and go while the world runs, nothing changes: the draw takes the number
of copies at every frame. TypeGPU has no camera and no meshes of its own: the matrix, and the
functions `round` and `box` that make a ball, a capsule and a box, are plain JavaScript in the
example's code, and TypeGPU's pages suggest the library `wgpu-matrix`
for the first.

## Rigid bodies

`world.bodyBuffer` holds a row of 24 numbers for each body: where it is, how it is turned, its half
sizes and its shape ([what a renderer reads](./drawing.md#rigid-bodies)). From 0.21.1 the package
gives the row as WGSL text, `BODY_WGSL`; TypeGPU wants it as a schema, with the same fields in the
same order. `d.sizeOf` says how many bytes a schema takes: 96, as a row.

```ts
const BodyRow = d.struct({
  position: d.vec3f, // of its center, in meters
  mass: d.f32,
  turn: d.vec4f, // a quaternion, x y z w
  velocity: d.vec3f,
  fall: d.f32,
  spin: d.vec3f,
  moved: d.f32,
  half: d.vec3f, // its half sizes, in meters
  asleep: d.f32,
  shape: d.f32, // 0 a box, 1 a ball, 2 a capsule; 3 or more a convex hull
  row: d.f32,
  kinematic: d.f32,
  gravityScale: d.f32,
})
if (d.sizeOf(BodyRow) !== 96) throw new Error('a row of a body is 96 bytes')

const ofBodies = tgpu.bindGroupLayout({ bodies: { storage: d.arrayOf(BodyRow) } })
```

A pipeline for each shape reads the one buffer: a mesh of half size 1 is scaled by the half sizes,
turned by the quaternion and moved to the center, and a body of another shape is scaled to nothing.
Which shape a pipeline is for is a number of JavaScript, `shape`, written into its shader: the
`if` on it is decided when the shader is made, and the shader of the boxes has no line about
capsules.

```ts
import { SHAPE_BALL, SHAPE_BOX, SHAPE_CAPSULE } from 'force-gpu'
import { d, std, type TgpuRoot } from 'typegpu'

/** v turned by the quaternion q: v + 2 q × (q × v + w v). */
const turned = (v: d.v3f, q: d.v4f) => {
  'use gpu'
  return v.add(std.cross(q.xyz, std.cross(q.xyz, v).add(v.mul(q.w))).mul(2))
}

/** The bodies of one shape: a copy of its mesh for each row of the world's buffer. */
function bodiesPipeline(root: TgpuRoot, shape: number) {
  return root.createRenderPipeline({
    attribs: corners.attrib,
    vertex: ({ position, normal, $instanceIndex }) => {
      'use gpu'
      const body = ofBodies.$.bodies[$instanceIndex]
      const sizes = body.half
      let v = position.mul(sizes) // a box of side 2, a ball of radius 1: made the size of the body
      if (shape === SHAPE_CAPSULE) {
        // a capsule of radius 1 and straight part 2: its straight part, from y = -1 to 1, is
        // stretched to the body's, and each end is scaled by the radius
        const radius = sizes.x
        const straight = std.clamp(position.y, -1, 1)
        const along = straight * (sizes.y - radius) + (position.y - straight) * radius
        v = d.vec3f(position.x * radius, along, position.z * radius)
      }
      if (shape > SHAPE_CAPSULE) {
        v = d.vec3f(position) // a convex hull: its mesh is as large as the hull
      }
      if (body.shape !== shape) {
        v = d.vec3f(0) // a body of another shape, or a hole: nothing
      }
      const place = body.position.add(turned(v, body.turn))
      return {
        $position: scene.$.camera.mul(d.vec4f(place, 1)),
        normal: turned(normal, body.turn),
        color: d.vec3f(0.8, 0.56, 0.3),
      }
    },
    fragment: ({ normal, color }) => {
      'use gpu'
      return lit(normal, color)
    },
    primitive: { cullMode: 'back' },
    depthStencil: DEPTH,
  })
}

const shapes = [
  { shape: SHAPE_BOX, mesh: mesh(box()) }, // of side 2
  { shape: SHAPE_BALL, mesh: mesh(round()) }, // of radius 1
  { shape: SHAPE_CAPSULE, mesh: mesh(round(2)) }, // of radius 1 and straight part 2
].map(({ shape, mesh }) => ({
  count: mesh.corners,
  pipeline: bodiesPipeline(root, shape).with(corners, mesh.buffer).with(sceneGroup),
}))
let bodies = world.bodyBuffer
let bodiesGroup = root.createBindGroup(ofBodies, { bodies })
```

And in the frame, a copy for each row:

```ts
for (const { pipeline, count } of shapes) {
  pipeline.with(bodiesGroup).with(pass).draw(count, world.bodyCount)
}
```

A [convex hull](./shape-hull.md#drawing) is one more pipeline, with the hull's own triangles as its
mesh and the number `world.shapeOf(hull)` as its `shape`: the cones of the example. A
[body of several parts](./shape-compound.md#drawing) is not tried here.

## Ropes and cloths

Not tried with TypeGPU. The way is that of the other pages: a particle of a rope or a cloth is
found by its name through the register, `centers[rows[name]]`, with `world.particles.registerBuffer`
as one more name of the layout, a list of `d.u32`
([what a renderer reads](./drawing.md#ropes-and-cloths)).

## When the world starts again

- Between `world.clear()` and the end of `await world.init()` the particles have no buffer, and
  the one the bind group names is destroyed: draw nothing that reads them meanwhile.
- After `await world.init()`, make the bind groups again if the world has other buffers
  ([when a buffer is replaced](./drawing.md#when-a-buffer-is-replaced)). The layouts and the
  pipelines stay. `world.particles` is the same object, and its `count` is always the one now.

  ```ts
  const now = world.particles?.buffer
  if (now && now !== centers) {
    centers = now
    particlesGroup = root.createBindGroup(ofParticles, { centers })
  }
  if (world.bodyBuffer !== bodies) {
    bodies = world.bodyBuffer
    bodiesGroup = root.createBindGroup(ofBodies, { bodies })
  }
  ```

- `world.update` sends its steps to the GPU at once, and TypeGPU sends its frame at
  `encoder.submit()`. One device has one queue, and the GPU runs what it is sent in that order:
  call `world.update` before the draws, and they read what the steps wrote. There is nothing to
  wait for.
