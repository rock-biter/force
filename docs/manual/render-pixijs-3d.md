---
title: PixiJS 3D
group: Rendering
order: 7
---

[PixiJS 3D](https://github.com/pixijs/3d) is the 3D extension of PixiJS, the package `@pixi/3d`: a
scene, lights, shadows and materials of its own, as three.js has. It is not `pixi3d`, an older
package by someone else. It can draw what FORCE simulates with the positions never leaving the GPU,
but not as the other renderers do: you cannot write a whole shader for it, and it has no way to
read a buffer it did not make. So at every frame the rows of the world are copied, on the GPU, into
the buffer where PixiJS 3D keeps a few numbers for each copy of a mesh, and a small piece of shader
moves each copy by them. The code is for `@pixi/3d` 0.1.0 with `pixi.js` 8.23.0, its first
version, and it uses one field that PixiJS 3D marks as internal: a later version may change it.

[Drawn with PixiJS 3D](../../examples/docs/live/render-pixijs-3d/ "live")

## The same device

The world and the renderer must use the same device ([what a renderer reads](./drawing.md) says
why). PixiJS makes its own, so it goes first, with WebGPU asked for, and the world is made on its
device:

```sh
npm install force-gpu pixi.js @pixi/3d
```

```ts
import { World } from 'force-gpu'
import { Application, type WebGPURenderer } from 'pixi.js'

const app = new Application()
await app.init({ preference: 'webgpu', resizeTo: window, background: 0xe8e8e8, antialias: true })
const renderer = app.renderer as WebGPURenderer
if (!renderer.gpu) throw new Error('PixiJS is drawing with WebGL here: FORCE needs WebGPU')
const device = renderer.gpu.device
document.body.append(app.canvas)

const world = new World({ device /* , … */ })
```

Without `preference: 'webgpu'` PixiJS draws with WebGL, where there is no device at all. PixiJS's
types also have an option to be given a device, `gpu: { adapter, device }`: not tried here.

## A batch, a field, a piece of shader

Three things of PixiJS 3D do the work:

- A `BatchedMesh3D` draws many copies of a mesh in one draw, as a three.js `InstancedMesh`. Each
  copy is a *slot*, with its geometry, its material and its matrix.
- With `instanceData`, each slot also has a few `vec4` of its own, by name, kept in a buffer on the
  GPU.
- A *shader bit* is a piece of WGSL, the shader language of WebGPU, that PixiJS 3D puts into its own shader, as three.js's
  `onBeforeCompile`. In its `beforeTransform` it can change `position` and `normal`, and it reads
  the fields of its slot as `instance.<name>`.

For the particles the field is the row of a particle, its center in x, y and z and one number
more, and the bit adds the center to each corner of a sphere. `RenderPassBit.OPAQUE` says a slot is
drawn with the things that are not see-through:

```ts
import { BatchedMesh3D, Material3D, Matrix4, RenderPassBit, type ShaderBit, SphereGeometry } from '@pixi/3d'

const RADIUS = 0.1 // meters, of a particle

const particleBit: ShaderBit = {
  name: 'force-particle',
  bindings: { instance: { center: 'vec4<f32>' } },
  gpu: {
    vertex: {
      beforeTransform: /* wgsl */ `{
        position = vec4<f32>(position.xyz + instance.center.xyz, 1.0);
      }`,
    },
  },
}

// after `await world.init()`
const count = world.particles?.count ?? 0
const same = new Matrix4() // a copy is moved by the shader, not by a matrix
const sphere = new SphereGeometry({ radius: RADIUS, widthSegments: 16, heightSegments: 8 })
const blue = new Material3D({ baseColor: 0x4ea3ff, roughness: 0.5, extraBits: [particleBit] })
const spheres = new BatchedMesh3D({
  size: count,
  instanceData: { center: { value: [0, -100, 0, 1], type: 'vec4<f32>' } }, // out of sight until copied
})
for (let i = 0; i < count; i++) {
  spheres.setGeometryAt(i, sphere)
  spheres.setMaterialAt(i, blue)
  spheres.setMatrixAt(i, same)
  spheres.setPassesAt(i, RenderPassBit.OPAQUE)
}
view.root.addChild(spheres)
```

`view` is a `View3D` on PixiJS's stage, the scene, with its lights and its camera: they are made as
PixiJS 3D's pages say, and as the example's code does.

A bit has a second half, `gl`, in GLSL for PixiJS's WebGL renderer. FORCE needs WebGPU, so that
half is left out. The material is PixiJS 3D's own: the spheres take its lights.

## Copying the rows on the GPU

The fields of a batch are numbers in a `GPUBuffer`, a row for each slot, and a row of
`world.particles.buffer` is four numbers too. So one command copies the world's rows into the
batch's, buffer to buffer, with nothing passing through the CPU:

```ts
/** Copies the rows of a buffer of the world into the rows of a batch, on the GPU. */
const copyRows = (encoder: GPUCommandEncoder, from: GPUBuffer, to: BatchedMesh3D, rows: number) => {
  const store = to.batch.instanceStoreBuffer // marked as internal in @pixi/3d 0.1.0
  if (!store) return
  const { offset, stride } = to.instanceData // counted in numbers, of 4 bytes each
  const target = renderer.buffer.getGPUBuffer(store.buffer)
  encoder.copyBufferToBuffer(from, 0, target, offset * 4, rows * stride * 4)
}
```

`instanceData.offset` and `instanceData.stride` say where the rows of the batch start and how long
one is, and `renderer.buffer.getGPUBuffer` is how PixiJS gives the `GPUBuffer` of one of its
buffers. `batch.instanceStoreBuffer` is the one name here that is not in the public API.

The copy is 16 bytes a particle at every frame: the other renderers of this manual copy nothing.
The public way, writing `spheres.instanceData.data` from JavaScript, would need the positions
[read on the CPU](./drawing.md#reading-on-the-cpu) first, a frame or more late: not tried.

## A frame

PixiJS calls the functions given to its ticker at every frame, then draws. In one of them the world moves on, and
then the rows are copied:

```ts
app.ticker.add((ticker) => {
  const particles = world.particles
  if (!particles?.buffer) return
  world.update(Math.min(ticker.deltaMS / 1000, 0.1)) // seconds, a tenth of a second at most
  const encoder = device.createCommandEncoder()
  copyRows(encoder, particles.buffer, spheres, Math.min(particles.count, count))
  device.queue.submit([encoder.finish()])
})
```

One device has one queue, and the GPU runs what it is sent in that order: the steps, the copy, then
PixiJS's frame. There is nothing to wait for.

## Rigid bodies

`world.bodyBuffer` holds a row of 24 numbers for each body
([what a renderer reads](./drawing.md#rigid-bodies)). A batch takes only `vec4` fields, so the row
is six of them: `positionMass` is the position in x, y and z and the mass in w, `halfAsleep` the
half sizes and one number more, `shapeRow` the shape in x, and so on down the row. `BODY_FLOATS` is
24. They must lie in a row of the batch as the numbers lie in a row of the world: the check
below throws if they do not.

```ts
import { BODY_FLOATS } from 'force-gpu'

const BODY_FIELDS = ['positionMass', 'turn', 'velocityFall', 'spinMoved', 'halfAsleep', 'shapeRow']
const BODIES = world.bodyRoom // a slot for every row there is room for, those prepared too

const bodies = new BatchedMesh3D({
  size: BODIES,
  instanceData: Object.fromEntries(
    BODY_FIELDS.map((name) => [name, { value: [0, -100, 0, 0], type: 'vec4<f32>' as const }]),
  ),
})

const fields = bodies.instanceData.fields
if (
  bodies.instanceData.stride !== BODY_FLOATS ||
  BODY_FIELDS.some((name, k) => fields[name] !== k * 4)
) {
  throw new Error('the fields of a body are not laid out as its row')
}
```

The bit makes a mesh of half size 1 the size of its body, turns it by the quaternion and moves it
to the center, and turns the normal with it. A function of its own goes in `header`:

```ts
const bodyBit: ShaderBit = {
  name: 'force-body',
  bindings: {
    instance: {
      positionMass: 'vec4<f32>',
      turn: 'vec4<f32>',
      halfAsleep: 'vec4<f32>',
      shapeRow: 'vec4<f32>',
    },
  },
  gpu: {
    header: /* wgsl */ `
      // v turned by the quaternion q: v + 2 q × (q × v + w v)
      fn forceTurned(v: vec3<f32>, q: vec4<f32>) -> vec3<f32> {
        return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
      }
    `,
    vertex: {
      beforeTransform: /* wgsl */ `{
        let sizes = instance.halfAsleep.xyz;
        let shape = instance.shapeRow.x; // 0 a box, 1 a ball, 2 a capsule; 3 or more a convex hull
        var v = position.xyz * sizes; // a box of side 2, a ball of radius 1
        if (shape == 2.0) {
          // a capsule of radius 1 and straight part 2: its straight part, from y = -1 to 1, is
          // stretched to the body's, and each end is scaled by the radius
          let radius = sizes.x;
          let straight = clamp(position.y, -1.0, 1.0);
          let along = straight * (sizes.y - radius) + (position.y - straight) * radius;
          v = vec3<f32>(position.x * radius, along, position.z * radius);
        }
        if (shape >= 3.0) { v = position.xyz; } // a hull's mesh is as large as the hull
        position = vec4<f32>(instance.positionMass.xyz + forceTurned(v, instance.turn), 1.0);
        normal = forceTurned(normal, instance.turn);
      }`,
    },
  },
}
```

The slots of one batch can have different geometries, so one batch draws every shape: slot `i`
takes the mesh of the shape of body `i`, which your code knows, since it made the bodies.

```ts
import { CapsuleGeometry, CubeGeometry } from '@pixi/3d'

const wood = new Material3D({ baseColor: 0xcc8f4d, roughness: 0.7, extraBits: [bodyBit] })
const meshes = {
  box: new CubeGeometry({ width: 2, height: 2, depth: 2 }),
  ball: new SphereGeometry({ radius: 1, widthSegments: 24, heightSegments: 12 }),
  capsule: new CapsuleGeometry({ radius: 1, height: 4 }), // the height counts the two ends
}
for (let i = 0; i < world.bodyCount; i++) {
  bodies.setGeometryAt(i, meshes[shapeOfBody(i)]) // 'box', 'ball' or 'capsule': from your own code
  bodies.setMaterialAt(i, wood)
  bodies.setMatrixAt(i, same)
  bodies.setPassesAt(i, RenderPassBit.OPAQUE)
}
view.root.addChild(bodies)
```

And in the frame, next to the copy of the particles, one more, of 96 bytes a body. In a world with
no particles, take away the line of the ticker that leaves when there are none:

```ts
copyRows(encoder, world.bodyBuffer, bodies, Math.min(world.bodyCount, BODIES)) // never past the slots
```

A [convex hull](./shape-hull.md#drawing) is one more geometry, a `Geometry3D` from the hull's
`positions` and `indices` with a normal for each corner: the cones of the example, in its code. A
[body of several parts](./shape-compound.md#drawing) is not tried here.

## What PixiJS 3D does not know

PixiJS 3D moves nothing itself: for it, every copy is where the batch is. So what it works out
from where things are is wrong for these batches.

- **Shadows.** The pass that draws shadows does not run shader bits, PixiJS 3D's pages say: a copy
  would cast its shadow from the origin. Do not add `RenderPassBit.SHADOW` to the slots. The copies
  can still receive shadows of other things: not tried.
- **Culling.** A batch leaves out what the camera does not see only when asked, `cull`, and is not
  asked here: leave it off.
- **Picking** with the pointer, and the bounds of the batch: not tried, and not to be trusted.

## Ropes and cloths

Not tried with PixiJS 3D. A rope or a cloth as particles is drawn as above. A cloth as a surface
needs each corner of a mesh at a particle found through the register
([what a renderer reads](./drawing.md#ropes-and-cloths)), and a bit reads only the fields of its
slot: we do not know a way yet.

## When the world starts again

- Between `world.clear()` and the end of `await world.init()` the particles have no buffer: do not
  step the world and do not copy meanwhile. PixiJS goes on drawing the last rows it was given.
- After `await world.init()` there is nothing to bind again: `copyRows` takes the world's buffer at
  every frame, whichever it is now.
- A batch has as many slots as it was made with. If the world comes back with more particles or
  bodies, make a larger batch, or make it at first for the most you will have and copy only the
  rows there are: a slot never copied stays where its field was first put, here 100 m under the
  ground.
