---
title: three.js
group: Rendering
order: 2
---

three.js's `WebGPURenderer` can draw what FORCE simulates straight from the world's GPU buffers: the
positions stay on the GPU, and a vertex shader reads them where the world wrote them. The shader is
written in TSL, the *three.js shading language*: shader code written as JavaScript calls
(`positionGeometry.add(center)`), which three.js turns into WGSL or GLSL, as node materials do. This page has the pieces, then a complete program to copy. The code is for three.js r187,
the version the demos are made with.

[Particles, bodies of three shapes and a cloth, drawn with this page's code](../../examples/docs/live/render-threejs/ "live")

## The same device

Install three.js next to FORCE, and make the renderer on the world's device, so that both use the
same GPU memory ([what a renderer reads](./drawing.md) says why). `requestGPUDevice` asks the
browser for the GPU, and throws `WebGPUUnavailableError` where there is no WebGPU
([Device](./api-device.md)):

```sh
npm install force-gpu three
```

```ts
import { requestGPUDevice, World } from 'force-gpu'
import { WebGPURenderer } from 'three/webgpu'

const device = await requestGPUDevice()
const world = new World({ device /* , … */ })
const renderer = new WebGPURenderer({ device, antialias: true })
await renderer.init()
```

## Reading a buffer three.js did not make

The world keeps the particles in a *storage buffer*: a block of GPU memory that a shader reads as
an array, by any index, unlike a vertex attribute, which gives each vertex only its own value.
three.js wraps such a buffer in a `StorageBufferAttribute`, and TSL's `storage()` reads it in a
shader. But three.js makes the buffer itself, and r187 has no public way to read a GPU buffer it
did not create. This function puts the
world's buffer in three.js's private map of buffers, as if three.js had made it
([decision 012](../decisions/012-renderers-read-the-gpu-buffer.md)). It is one line, and a later
three.js may break it. Wrap the buffer in a `StorageInstancedBufferAttribute` (read once per
instance) or a `StorageBufferAttribute` (read by any vertex), and pass both here:

```ts
import type { StorageBufferAttribute, StorageInstancedBufferAttribute, WebGPURenderer } from 'three/webgpu'

function useExternalBuffer(
  renderer: WebGPURenderer,
  attribute: StorageBufferAttribute | StorageInstancedBufferAttribute,
  buffer: GPUBuffer,
): void {
  const backend = renderer.backend as unknown as { get(object: object): { buffer?: GPUBuffer } }
  backend.get(attribute).buffer = buffer
}
```

Never `dispose()` an attribute that wraps a buffer of the world: three.js would destroy the buffer,
which belongs to the world.

## Particles

One sphere geometry, repeated once for each particle as an `InstancedMesh`. Its vertex shader moves
each copy to the center of its particle, read from `world.particles.buffer`: one `vec4` per
particle, the center in x, y and z. The function `particlesMesh` of the program below does it.

If sets of particles come and go while the world runs, make the mesh for every row there is room
for, and draw the first `count` at every frame:

```ts
const rows = world.particles.buffer.size / 16 // 16 bytes a row: the particles there is room for
const mesh = new InstancedMesh(geometry, material, rows) // reading `rows` vec4 from the buffer
// at every frame
mesh.count = world.particles.count
```

## A complete program

A world with a ground and a block of 1000 particles of 1 kg, drawn as spheres: the scene of
[Getting started](./getting-started.md), about 100 lines.

```ts
import { Ground, Particles, requestGPUDevice, World } from 'force-gpu'
import { instanceIndex, positionGeometry, storage } from 'three/tsl'
import {
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  InstancedMesh,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  type StorageBufferAttribute,
  StorageInstancedBufferAttribute,
  WebGPURenderer,
} from 'three/webgpu'

const RADIUS = 0.1 // meters, of a particle

async function start(): Promise<void> {
  // One device for the world and for the renderer.
  const device = await requestGPUDevice()

  // The world: a ground, and a block of 1000 particles of 1 kg.
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })
  world.add(new Particles({ positions: block(10, 2 * RADIUS + 0.01) }))
  await world.init()

  // A three.js renderer on the same device.
  const renderer = new WebGPURenderer({ device, antialias: true })
  await renderer.init()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  document.body.append(renderer.domElement)

  const scene = new Scene()
  scene.background = new Color(0xe9e9e9)
  scene.add(new GridHelper(10, 10)) // the ground, drawn: cells of 1 m
  scene.add(new HemisphereLight(0xffffff, 0x777777, 2))
  const sun = new DirectionalLight(0xffffff, 2)
  sun.position.set(3, 10, 5)
  scene.add(sun)
  const camera = new PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100)
  camera.position.set(5, 4, 7)
  camera.lookAt(0, 1, 0)

  scene.add(particlesMesh(renderer, world, RADIUS))

  // At every frame: the world moves on by the time of the frame, then three.js draws.
  let last: number | undefined
  renderer.setAnimationLoop((now) => {
    // seconds since the last frame, a tenth of a second at most
    const seconds = last === undefined ? 0 : Math.min((now - last) / 1000, 0.1)
    last = now
    world.update(seconds)
    renderer.render(scene, camera)
  })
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

/** The particles of the world as spheres, drawn straight from the world's buffer. */
function particlesMesh(renderer: WebGPURenderer, world: World, radius: number): InstancedMesh {
  const particles = world.particles
  if (!particles?.buffer) throw new Error('start a world with particles before drawing them')
  const { count, buffer } = particles
  // The world's buffer, read in the vertex shader as `count` vec4: the center in xyz.
  const centers = new StorageInstancedBufferAttribute(count, 4)
  useExternalBuffer(renderer, centers, buffer)
  const center = storage(centers, 'vec4', count).toReadOnly().element(instanceIndex).xyz
  const material = new MeshStandardNodeMaterial({ color: 0x4ea3ff, roughness: 0.6 })
  // each copy of the sphere, moved to the center of its particle
  material.positionNode = positionGeometry.add(center)
  const mesh = new InstancedMesh(new SphereGeometry(radius, 16, 8), material, count)
  mesh.frustumCulled = false // three.js does not know where the shader puts the spheres
  return mesh
}

/**
 * Makes three.js read a GPU buffer it did not create. three.js r187 has no public way to do it:
 * this fills its private map of buffers first. A later three.js may break it.
 */
function useExternalBuffer(
  renderer: WebGPURenderer,
  attribute: StorageBufferAttribute | StorageInstancedBufferAttribute,
  buffer: GPUBuffer,
): void {
  const backend = renderer.backend as unknown as { get(object: object): { buffer?: GPUBuffer } }
  backend.get(attribute).buffer = buffer
}

start().catch((error) => {
  document.body.textContent = String(error) // no WebGPU here, most often
})
```

## Rigid bodies

`world.bodyBuffer` holds a row of 24 numbers for each body: where it is, how it is turned, its half
sizes and its shape ([what a renderer reads](./drawing.md#rigid-bodies)). The demos draw all the
bodies with three `InstancedMesh`, one of boxes, one of balls and one of capsules, from this one buffer
([`examples/kit/bodies-view.ts`](../../examples/kit/bodies-view.ts)). A box of side 2 is scaled by
the half sizes, turned by the quaternion and moved to the center; a body of the other shape is
scaled to nothing. The boxes alone:

```ts
import { BODY_FLOATS, type World } from 'force-gpu'
import { abs, cross, instanceIndex, min, positionGeometry, storage } from 'three/tsl'
import {
  BoxGeometry,
  InstancedMesh,
  MeshStandardNodeMaterial,
  StorageInstancedBufferAttribute,
  type WebGPURenderer,
} from 'three/webgpu'

/** The boxes of the world. Set `count` to `world.bodyCount` at every frame. */
function boxesMesh(renderer: WebGPURenderer, world: World): InstancedMesh {
  const SETS = BODY_FLOATS / 4 // vec4f in a row: 6
  const room = world.bodyRoom
  const rows = new StorageInstancedBufferAttribute(room * SETS, 4)
  useExternalBuffer(renderer, rows, world.bodyBuffer)
  const data = storage(rows, 'vec4', room * SETS).toReadOnly()
  const first = instanceIndex.mul(SETS)
  const center = data.element(first).xyz
  const turn = data.element(first.add(1))
  const half = data.element(first.add(4)).xyz
  const shape = data.element(first.add(5)).x // 0 a box, 1 a ball, 2 a capsule, 3 or more a hull…
  const box = min(abs(shape), 1).oneMinus() // 1 for a box, 0 for any other shape
  // a corner of the box of side 2, made the size of the body, then turned by the quaternion:
  // v + 2 q × (q × v + w v)
  const v = positionGeometry.mul(half).mul(box)
  const turned = v.add(cross(turn.xyz, cross(turn.xyz, v).add(v.mul(turn.w))).mul(2))
  const material = new MeshStandardNodeMaterial({ color: 0xc8955a, flatShading: true })
  material.positionNode = turned.add(center)
  const mesh = new InstancedMesh(new BoxGeometry(2, 2, 2), material, room)
  mesh.frustumCulled = false // three.js does not know where the shader puts the boxes
  return mesh
}
```

`flatShading` lets three.js work out each face's normal from the moved corners, so the light
follows the turn. The balls are the same with a `SphereGeometry(1)`, and
`min(abs(shape.sub(1)), 1).oneMinus()` in place of `box`: 1 for shape 1, 0 for every other; `examples/kit/bodies-view.ts` turns the normals by the quaternion instead, which a
ball needs to look round.

A capsule of radius 1 and straight part 2, `CapsuleGeometry(1, 2)`, cannot be scaled whole: its ends
would stretch into points on a long capsule, and flatten on a short one. Its straight part, from y = −1 to 1, is stretched to the body's,
and each end is scaled by the radius:

```ts
// with clamp and vec3 from 'three/tsl', in place of positionGeometry.mul(half)
const radius = half.x
const straight = clamp(positionGeometry.y, -1, 1) // the point's place on the straight part
const along = straight.mul(half.y.sub(radius)).add(positionGeometry.y.sub(straight).mul(radius))
const v = vec3(positionGeometry.x.mul(radius), along, positionGeometry.z.mul(radius))
```

## Between two steps

On a screen that does not draw 60 times a second, what moves stutters, unless it is drawn a little
ahead, by the time the world has not simulated yet: `world.alpha`, after 0.23.0
([why](./drawing.md#between-two-steps)). In `boxesMesh` above, the center and the turn become:

```ts
// with dot, normalize, uniform and vec4 from 'three/tsl' too
const ahead = uniform(0) // seconds, made once outside the function and shared by every mesh

const velocity = data.element(first.add(2)).xyz
const spin = data.element(first.add(3)).xyz
const center = data.element(first).xyz.add(velocity.mul(ahead))
// the quaternion turned on by the spin: q + (spin, 0) q × ahead / 2, made of length 1 again
const q = data.element(first.add(1))
const more = vec4(spin.mul(q.w).add(cross(spin, q.xyz)), dot(spin, q.xyz).negate())
const turn = normalize(q.add(more.mul(ahead.mul(0.5))))
```

And at every frame, between the two calls:

```ts
world.update(seconds)
ahead.value = world.alpha * world.step
renderer.render(scene, camera)
```

For particles, ropes and cloths, wrap `world.particles.velocityBuffer` as the positions are, and add
the velocity of the same row, times `ahead`, to the center.

## Ropes and cloths

These are recipes from the demos, not part of the package: copy them, and change them.

**A cloth as a surface.** A cloth is laid out as a three.js `PlaneGeometry`: particle `i` of a cloth
of `columns` × `rows` is vertex `i` of a `PlaneGeometry` with `columns − 1` × `rows − 1` segments
(see [Cloth](./api-cloth.md)). So the plane's own triangles join the right particles, and its vertex
shader only has to find where each one is, through the register:

```ts
import type { Cloth, World } from 'force-gpu'
import { storage, vertexIndex } from 'three/tsl'
import {
  DoubleSide,
  Mesh,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  StorageBufferAttribute,
  type WebGPURenderer,
} from 'three/webgpu'

/** A cloth of the world as a surface: vertex i of the plane is particle i of the cloth. */
function clothMesh(renderer: WebGPURenderer, world: World, cloth: Cloth): Mesh {
  const particles = world.particles
  if (!particles?.buffer || !particles.registerBuffer) throw new Error('start the world first')
  const rows = particles.buffer.size / 16 // every particle there is room for: 16 bytes each
  const positionData = new StorageBufferAttribute(rows, 4)
  useExternalBuffer(renderer, positionData, particles.buffer)
  const registerData = new StorageBufferAttribute(new Uint32Array(rows), 1)
  useExternalBuffer(renderer, registerData, particles.registerBuffer)
  const positions = storage(positionData, 'vec4', rows).toReadOnly()
  const register = storage(registerData, 'uint', rows).toReadOnly()
  const row = register.element(vertexIndex.add(cloth.first)) // its name, then its row now
  const material = new MeshStandardNodeMaterial({
    color: 0x4ea3ff,
    side: DoubleSide,
    flatShading: true,
  })
  material.positionNode = positions.element(row).xyz
  // its size does not matter: only its vertices and its triangles are used
  const mesh = new Mesh(new PlaneGeometry(1, 1, cloth.columns - 1, cloth.rows - 1), material)
  mesh.frustumCulled = false
  return mesh
}
```

**With `particlesMesh` too, the cloth is hidden.** `particlesMesh` draws every particle as a
sphere, those of the cloth too, and at the cloth's spacing the spheres cover its surface: the live
example above shows it. Drawing only the loose particles as spheres needs the register and the
names ([what a renderer reads](./drawing.md#names-and-the-register)), since the rows mix the
cloth's particles with the others: this page has no recipe for it yet. In a scene with a cloth and
no loose particles, leave `particlesMesh` out.

The demos give the cloth smooth normals instead, from the four neighbours of each vertex, and a
second light from behind: [`examples/debug/cloth.ts`](../../examples/debug/cloth.ts), class
`ClothView`, which can also draw a slab with a thickness.

**A rope as a line.** The same lines draw a rope with a three.js `Line` of `rope.count` vertices in
place of the plane: vertex `i` is name `rope.first + i`.

**A rope as a tube.** The demos draw each rope as a cylinder as thick as its particles:
[`examples/debug/rope.ts`](../../examples/debug/rope.ts), class `RopeView`. Each particle gets a
ring of vertices, and two rings in a row are joined by triangles. A ring needs two directions across
the rope, and a line gives none: the shader carries one down from the top of the rope, turning it
at each particle by as little as the rope turns (a *parallel transport*, or Bishop frame), so the
tube never twists more than the rope bends. A net, where a knot is shared by two ropes, gives the
names along each rope as a list.

[A net of ropes](../../examples/rope-net/ "demo")

## When the world starts again

- Before `world.clear()`, take out of the scene every mesh that reads the particles: `clear`
  destroys their buffers, and three.js would go on reading them. Before `world.destroy()`, every
  mesh that reads the world, the bodies too.
- After `await world.init()`, make the meshes of the particles again, and those of the bodies if
  `world.bodyBuffer` is not the one they read ([when a buffer is
  replaced](./drawing.md#when-a-buffer-is-replaced)).
- One device has one queue, and the GPU runs what it is sent in that order: the steps that
  `world.update` sends run before the render that follows reads the buffers. There is nothing to
  wait for.
