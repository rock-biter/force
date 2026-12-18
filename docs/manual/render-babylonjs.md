---
title: Babylon.js
group: Rendering
order: 4
---

Babylon.js's `WebGPUEngine` can draw what FORCE simulates straight from the world's GPU buffers: the
positions stay on the GPU, and a vertex shader written in WGSL reads them where the world wrote
them. This page has the pieces, then a complete program to copy. The code is for Babylon.js 9.40.0,
the package `@babylonjs/core`, and uses none of its private fields but one, the device.

[Drawn by Babylon.js](../../examples/docs/live/render-babylonjs/ "live")

## The same device

The world and the renderer must use the same device ([what a renderer reads](./drawing.md) says
why). three.js takes the world's device; Babylon.js 9.40.0 cannot be given one, and always asks the
browser for its own. So it goes the other way round: Babylon.js first, then the world on Babylon's
device.

```sh
npm install force-gpu @babylonjs/core
```

```ts
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js'
import { World } from 'force-gpu'

const engine = new WebGPUEngine(canvas, { antialias: true, adaptToDeviceRatio: true })
await engine.initAsync() // asks for the device
const world = new World({ device: engine._device /* , … */ })
```

`engine._device` is marked internal: Babylon.js has no public name for its device. It is in its
types, so TypeScript takes it, and a later Babylon.js may rename it.

Babylon.js asks for a device with the default limits and no optional features, which is all FORCE
needs. For more, give `deviceDescriptor` to the engine, as WebGPU's `requestDevice` takes it.

Babylon.js made the device, and `engine.dispose()` destroys it: call `world.destroy()` first. When
a device is lost Babylon.js makes another and goes on; the world stays on the lost one. What to do
then was not tried.

## Reading a buffer Babylon.js did not make

A Babylon.js material reads a GPU buffer through a `StorageBuffer`, and a `StorageBuffer` always
makes its buffer itself. But the material only asks it `getBuffer()`, which is public, as is
`DataBuffer`, the wrapper that answers. So a small class of your own gives the world's buffer
instead: `ExternalBuffer`, in the program below, 20 lines.

It still makes a buffer of its own, 16 bytes that nothing reads, and `dispose()` on it frees
those, never the world's buffer. Nothing private is touched, but it leans on what
`ShaderMaterial.setStorageBuffer` does with what it is given in 9.40.0.

## Particles

One sphere, drawn once for each particle: `mesh.forcedInstanceCount` says how many copies, with no
matrix for each as Babylon's own instances have. A `ShaderMaterial` with
`shaderLanguage: ShaderLanguage.WGSL` moves each copy to the center of its particle, read from
`world.particles.buffer`: one `vec4f` per particle, the center in x, y and z.

The WGSL of a `ShaderMaterial` is Babylon's own dialect
([Writing shaders for WebGPU in WGSL](https://doc.babylonjs.com/setup/support/webGPU/webGPUWGSL)):
`attribute`, `varying` and `uniform` as in GLSL, read as `vertexInputs.position`,
`vertexOutputs.vNormal`, `uniforms.color`; `gl_InstanceID` is `vertexInputs.instanceIndex`; and a
storage buffer is declared with no `@group` or `@binding`, which Babylon.js adds.

Three things differ from three.js:

- **Left and right.** Babylon.js is left-handed unless told. `scene.useRightHandedSystem = true`
  makes it as FORCE and three.js: x to the right, y up, z toward you. Without it the scene is drawn
  mirrored: a body at x = 3 m is on the left.
- **No light.** A `ShaderMaterial` is not lit by the lights of the scene: the fragment shader below
  has a light of its own. Whether a `StandardMaterial` or a `PBRMaterial` can be made to read a
  storage buffer was not tried.
- **Zero copies is one.** `forcedInstanceCount = 0` means "not forced", and one copy is drawn. For a
  world with no particle now, hide the mesh with `mesh.setEnabled(false)`.

If sets of particles come and go while the world runs, set `mesh.forcedInstanceCount` to
`world.particles.count` at every frame: the shader can read every row there is room for.

## A complete program

A world with a ground and a block of 1000 particles of 1 kg, drawn as spheres: the scene of
[Getting started](./getting-started.md). The imports are from the files of `@babylonjs/core`, not
from its index, so that a bundler takes only what is used.

```ts
import { DataBuffer } from '@babylonjs/core/Buffers/dataBuffer.js'
import { StorageBuffer } from '@babylonjs/core/Buffers/storageBuffer.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js'
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage.js'
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder.js'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js'
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { Scene } from '@babylonjs/core/scene.js'
import '@babylonjs/core/ShadersWGSL/ShadersInclude/sceneUboDeclaration.js' // for #include
import { Ground, Particles, World } from 'force-gpu'

const RADIUS = 0.1 // meters, of a particle

async function start(): Promise<void> {
  // Babylon.js makes the device: it cannot be given one.
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'width: 100vw; height: 100vh; display: block'
  document.body.append(canvas)
  const engine = new WebGPUEngine(canvas, { antialias: true, adaptToDeviceRatio: true })
  await engine.initAsync()

  // The world, on Babylon's device: a ground, and a block of 1000 particles of 1 kg.
  const world = new World({
    device: engine._device, // marked internal, but the only way to it
    ground: new Ground(),
    particles: { radius: RADIUS },
  })
  world.add(new Particles({ positions: block(10, 2 * RADIUS + 0.01) }))
  await world.init()

  const scene = new Scene(engine)
  scene.useRightHandedSystem = true // as FORCE and three.js: x right, y up, z toward you
  scene.clearColor = new Color4(0.91, 0.91, 0.91, 1)
  const camera = new FreeCamera('camera', new Vector3(5, 4, 7), scene)
  camera.setTarget(new Vector3(0, 1, 0))
  camera.minZ = 0.1
  camera.maxZ = 100
  grid(scene, 10) // the ground, drawn: cells of 1 m

  const particles = particlesMesh(scene, world, RADIUS)

  // At every frame: the world moves on by the time of the frame, then Babylon.js draws.
  engine.runRenderLoop(() => {
    world.update(Math.min(engine.getDeltaTime() / 1000, 0.1)) // seconds, a tenth at most
    particles.forcedInstanceCount = world.particles?.count ?? 0
    scene.render()
  })
  window.addEventListener('resize', () => engine.resize())
}

/**
 * A block of side × side × side particles, `gap` meters apart, its lowest layer 1 m up: four
 * numbers each, x, y, z and 1 / mass.
 */
function block(side: number, gap: number): Float32Array {
  const positions = new Float32Array(side ** 3 * 4)
  for (let i = 0; i < side ** 3; i++) {
    const jitter = () => (Math.random() - 0.5) * 0.01 // so that no particle is exactly on another
    positions.set(
      [
        ((i % side) - (side - 1) / 2) * gap + jitter(),
        1 + Math.floor(i / (side * side)) * gap,
        ((Math.floor(i / side) % side) - (side - 1) / 2) * gap + jitter(),
        1,
      ],
      i * 4,
    )
  }
  return positions
}

/** The lines of a square of `size` meters on the ground, a line every meter. */
function grid(scene: Scene, size: number): void {
  const lines: Vector3[][] = []
  for (let i = -size / 2; i <= size / 2; i++) {
    lines.push([new Vector3(i, 0, -size / 2), new Vector3(i, 0, size / 2)])
    lines.push([new Vector3(-size / 2, 0, i), new Vector3(size / 2, 0, i)])
  }
  CreateLineSystem('grid', { lines }, scene).color = new Color3(0.5, 0.5, 0.5)
}

/** A GPU buffer Babylon.js did not make, as a storage buffer a material can read. */
class ExternalBuffer extends StorageBuffer {
  private readonly external: DataBuffer

  constructor(engine: WebGPUEngine, buffer: GPUBuffer) {
    super(engine, 16) // a StorageBuffer makes a buffer of its own: 16 bytes that nothing reads
    this.external = new (class extends DataBuffer {
      override get underlyingResource(): GPUBuffer {
        return buffer
      }
    })()
    this.external.capacity = buffer.size // bytes
  }

  override getBuffer(): DataBuffer {
    return this.external
  }
}

/** A light from above and a sun, for a surface of normal `vNormal` and color `color`. */
const FRAGMENT = /* wgsl */ `
  varying vNormal: vec3f;
  uniform color: vec3f;

  @fragment
  fn main(input: FragmentInputs) -> FragmentOutputs {
    let normal = normalize(fragmentInputs.vNormal);
    let sun = max(dot(normal, normalize(vec3f(3.0, 10.0, 5.0))), 0.0);
    let sky = 0.5 + 0.5 * normal.y;
    fragmentOutputs.color = vec4f(uniforms.color * (0.25 + 0.3 * sky + 0.6 * sun), 1.0);
  }
`

/** The particles of the world as spheres, drawn straight from the world's buffer. */
function particlesMesh(scene: Scene, world: World, radius: number): Mesh {
  const particles = world.particles
  if (!particles?.buffer) throw new Error('start a world with particles before drawing them')
  const vertex = /* wgsl */ `
    #include<sceneUboDeclaration>
    attribute position: vec3f;
    attribute normal: vec3f;
    varying vNormal: vec3f;
    // the world's buffer: a vec4f for each particle, the center in xyz
    var<storage, read> centers: array<vec4f>;

    @vertex
    fn main(input: VertexInputs) -> FragmentInputs {
      // each copy of the sphere, moved to the center of its particle
      let center = centers[vertexInputs.instanceIndex].xyz;
      vertexOutputs.position = scene.viewProjection * vec4f(vertexInputs.position + center, 1.0);
      vertexOutputs.vNormal = vertexInputs.normal;
    }
  `
  const material = new ShaderMaterial(
    'particles',
    scene,
    { vertexSource: vertex, fragmentSource: FRAGMENT },
    {
      attributes: ['position', 'normal'],
      uniformBuffers: ['Scene'], // the camera, as scene.viewProjection
      shaderLanguage: ShaderLanguage.WGSL,
    },
  )
  material.setColor3('color', new Color3(0.31, 0.64, 1))
  material.setStorageBuffer(
    'centers',
    new ExternalBuffer(scene.getEngine() as WebGPUEngine, particles.buffer),
  )
  const mesh = CreateSphere('particles', { diameter: 2 * radius, segments: 8 }, scene)
  mesh.material = material
  mesh.forcedInstanceCount = particles.count // as many copies as particles
  mesh.alwaysSelectAsActiveMesh = true // Babylon.js does not know where the shader puts the spheres
  return mesh
}

start().catch((error) => {
  document.body.textContent = String(error) // no WebGPU here, most often
})
```

## Rigid bodies

`world.bodyBuffer` holds a row of 24 numbers for each body: where it is, how it is turned, its half
sizes and its shape ([what a renderer reads](./drawing.md#rigid-bodies)). Three meshes draw all the
bodies from this one buffer: one of boxes, one of balls and one of capsules. A box of side 2 is
scaled by the half sizes, turned by the quaternion and moved to the center; a body of another shape
is scaled to nothing. With `ExternalBuffer` and `FRAGMENT` of the program above:

```ts
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js'
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder.js'
import { BODY_FLOATS, SHAPE_BALL, SHAPE_BOX, SHAPE_CAPSULE } from 'force-gpu'

/**
 * The bodies of the world of one shape: SHAPE_BOX, SHAPE_BALL or SHAPE_CAPSULE. Set
 * `forcedInstanceCount` to `world.bodyCount` at every frame.
 */
function bodiesMesh(scene: Scene, world: World, shape: number): Mesh {
  const vertex = /* wgsl */ `
    #include<sceneUboDeclaration>
    attribute position: vec3f;
    attribute normal: vec3f;
    varying vNormal: vec3f;
    uniform shape: f32;
    // the world's buffer: six vec4f for each body
    var<storage, read> rows: array<vec4f>;

    // v turned by the quaternion q: v + 2 q × (q × v + w v)
    fn turned(v: vec3f, q: vec4f) -> vec3f {
      return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
    }

    @vertex
    fn main(input: VertexInputs) -> FragmentInputs {
      let first = vertexInputs.instanceIndex * ${BODY_FLOATS / 4}u;
      let center = rows[first].xyz;
      let turn = rows[first + 1u];
      let half = rows[first + 4u].xyz;
      // 1 for a body of this mesh's shape, 0 for the others
      let mine = 1.0 - min(abs(rows[first + 5u].x - uniforms.shape), 1.0);
      let p = vertexInputs.position;
      var v = p * half; // a box of side 2 or a ball of radius 1, made the size of the body
      if (uniforms.shape == ${SHAPE_CAPSULE}.0) {
        // a capsule of radius 1 and straight part 2: its straight part, from y = -1 to 1, is
        // stretched to the body's, and each end is scaled by the radius
        let radius = half.x;
        let straight = clamp(p.y, -1.0, 1.0);
        v = vec3f(p.x * radius, straight * (half.y - radius) + (p.y - straight) * radius, p.z * radius);
      }
      vertexOutputs.position = scene.viewProjection * vec4f(turned(v * mine, turn) + center, 1.0);
      vertexOutputs.vNormal = turned(vertexInputs.normal, turn);
    }
  `
  const material = new ShaderMaterial(
    'bodies',
    scene,
    { vertexSource: vertex, fragmentSource: FRAGMENT },
    {
      attributes: ['position', 'normal'],
      uniformBuffers: ['Scene'],
      shaderLanguage: ShaderLanguage.WGSL,
    },
  )
  material.setColor3('color', new Color3(0.8, 0.56, 0.3))
  material.setFloat('shape', shape)
  material.setStorageBuffer(
    'rows',
    new ExternalBuffer(scene.getEngine() as WebGPUEngine, world.bodyBuffer),
  )
  const mesh =
    shape === SHAPE_BOX
      ? CreateBox('boxes', { size: 2 }, scene)
      : shape === SHAPE_BALL
        ? CreateSphere('balls', { diameter: 2, segments: 16 }, scene)
        : CreateCapsule('capsules', { radius: 1, height: 4, tessellation: 24 }, scene)
  mesh.material = material
  mesh.forcedInstanceCount = world.bodyCount
  mesh.alwaysSelectAsActiveMesh = true // Babylon.js does not know where the shader puts the bodies
  return mesh
}

// after world.init()
const bodies = [SHAPE_BOX, SHAPE_BALL, SHAPE_CAPSULE].map((shape) => bodiesMesh(scene, world, shape))
// at every frame, before scene.render()
for (const mesh of bodies) mesh.forcedInstanceCount = world.bodyCount
```

Babylon's `height` of a capsule is its whole length, ends included: 4 for a straight part of 2 and
a radius of 1. A capsule cannot be scaled whole: its ends would stretch into points on a long
capsule, and flatten on a short one.

[Convex hulls](./shape-hull.md#drawing) and [bodies of several parts](./shape-compound.md#drawing)
are drawn the same way, each with a mesh of its own shape, not scaled, for the bodies whose row
says its number. That was not tried with Babylon.js.

## Ropes and cloths

**A cloth as a surface.** Particle `i` of a cloth of `columns` × `rows` is vertex `i` of a grid of
`columns − 1` × `rows − 1` squares (see [Cloth](./api-cloth.md)). So the mesh needs only the
triangles of that grid: its vertex shader finds where each vertex is through the register, with
`vertexInputs.vertexIndex`. `register` is a reserved word in WGSL: the buffer is called `rowOf`
here. With `ExternalBuffer` of the program above:

```ts
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import type { Cloth } from 'force-gpu'

/** A cloth of the world as a surface: vertex i of the grid is particle i of the cloth. */
function clothMesh(scene: Scene, world: World, cloth: Cloth): Mesh {
  const particles = world.particles
  if (!particles?.buffer || !particles.registerBuffer) throw new Error('start the world first')
  const { columns, rows } = cloth
  const indices: number[] = []
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < columns - 1; c++) {
      const a = r * columns + c // the corner of a square, then the two triangles that fill it
      indices.push(a, a + columns, a + 1, a + columns, a + columns + 1, a + 1)
    }
  }
  const mesh = new Mesh('cloth', scene)
  const data = new VertexData()
  data.positions = new Float32Array(columns * rows * 3) // not read: only how many vertices
  data.indices = indices
  data.applyToMesh(mesh)

  const vertex = /* wgsl */ `
    #include<sceneUboDeclaration>
    attribute position: vec3f;
    varying vPosition: vec3f;
    var<storage, read> centers: array<vec4f>;
    var<storage, read> rowOf: array<u32>;

    @vertex
    fn main(input: VertexInputs) -> FragmentInputs {
      let row = rowOf[vertexInputs.vertexIndex + ${cloth.first}u]; // its name, then its row now
      let center = centers[row].xyz;
      vertexOutputs.position = scene.viewProjection * vec4f(center, 1.0);
      vertexOutputs.vPosition = center;
    }
  `
  const fragment = /* wgsl */ `
    varying vPosition: vec3f;

    @fragment
    fn main(input: FragmentInputs) -> FragmentOutputs {
      // the normal of the triangle, from how the position changes from a pixel to the next
      let normal = normalize(cross(dpdx(fragmentInputs.vPosition), dpdy(fragmentInputs.vPosition)));
      let sun = abs(dot(normal, normalize(vec3f(3.0, 10.0, 5.0))));
      fragmentOutputs.color = vec4f(vec3f(0.31, 0.64, 1.0) * (0.4 + 0.6 * sun), 1.0);
    }
  `
  const material = new ShaderMaterial(
    'cloth',
    scene,
    { vertexSource: vertex, fragmentSource: fragment },
    { attributes: ['position'], uniformBuffers: ['Scene'], shaderLanguage: ShaderLanguage.WGSL },
  )
  const engine = scene.getEngine() as WebGPUEngine
  material.setStorageBuffer('centers', new ExternalBuffer(engine, particles.buffer))
  material.setStorageBuffer('rowOf', new ExternalBuffer(engine, particles.registerBuffer))
  material.backFaceCulling = false // seen from both sides
  mesh.material = material
  mesh.alwaysSelectAsActiveMesh = true
  return mesh
}
```

**A rope**, as a line or as a tube, was not tried with Babylon.js. It reads the same two buffers:
vertex `i` of a line is name `rope.first + i` ([ropes and cloths](./drawing.md#ropes-and-cloths)).

## When the world starts again

- Before `world.clear()` or `world.destroy()`, take away every mesh that reads the particles,
  `mesh.dispose(false, true)`, which disposes its material too: `clear` destroys their buffers, and
  Babylon.js would go on reading them.
- Up to 0.21.0, while `await world.init()` runs, hide the meshes of the bodies,
  `mesh.setEnabled(false)`: an `init` that needs room for more bodies destroyed `world.bodyBuffer`
  as it began ([when a buffer is replaced](./drawing.md#when-a-buffer-is-replaced)), and frames are
  drawn while it waits. Safari 26.3 then answers "Invalid CommandEncoder"; Chrome 160 said nothing
  when tried. From 0.21.1 the old buffer lasts until `init` ends, and there is nothing to hide.
- After it, make the meshes of the particles again. If `world.bodyBuffer` is not the one the bodies
  read, give them the new one, and show them if they were hidden:

  ```ts
  for (const mesh of bodies) {
    const material = mesh.material as ShaderMaterial
    material.setStorageBuffer('rows', new ExternalBuffer(engine, world.bodyBuffer))
    mesh.setEnabled(true)
  }
  ```

- One device has one queue, and the GPU runs what it is sent in that order. `world.update` sends
  its steps at once; Babylon.js sends what it draws at the end of the frame, after the function
  given to `engine.runRenderLoop` returns. So a `world.update` called there runs before the render
  reads the buffers. There is nothing to wait for.
