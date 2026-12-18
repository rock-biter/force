---
name: force-gpu
description: Writes and fixes code that uses force-gpu (FORCE), a physics engine for the web that runs on the GPU with WebGPU - worlds of particles, rigid boxes, balls and capsules, ropes, cloths, soft bodies, walls and gravity, stepped on the GPU and drawn by three.js or another renderer straight from GPU buffers. Use whenever a project imports force-gpu, or the user wants GPU physics, particles, cloth or ropes in a web page with WebGPU.
---

# force-gpu

FORCE simulates and draws nothing. A `World` holds what you give it, moves it on in fixed steps of
1/60 s on the GPU, and leaves the results in GPU buffers that a renderer on the same `GPUDevice`
reads with no copy. Version 0.2: the API still changes. When unsure of a name or an option, read
`node_modules/force-gpu/dist/*.d.ts`: every option is documented there, with its unit and default.

## The shape of every program

```ts
import { Body, Ground, Particles, requestGPUDevice, World } from 'force-gpu'

const device = await requestGPUDevice() // throws WebGPUUnavailableError with no WebGPU
const world = new World({ device, ground: new Ground(), particles: { radius: 0.1 } })

// 1. Fill it: everything the world will hold, before init.
world.add(new Particles({ positions })) // Float32Array, 4 numbers a particle: x, y, z, 1/mass
world.add(new Body({ shape: { box: [1, 1, 1] }, position: [0, 3, 0], density: 400 }))

// 2. Start it: GPU memory is kept and shaders are compiled here.
await world.init()

// 3. Step it at every frame, with the frame's time in SECONDS (not milliseconds).
renderer.setAnimationLoop((now) => {
  world.update(seconds) // runs as many 1/60 s steps as the time holds, 4 at most
  renderer.render(scene, camera)
})
```

## Rules that break a scene when missed

1. **One device.** Give the world the same `GPUDevice` as the renderer
   (`new WebGPURenderer({ device })`). Buffers cannot cross devices.
2. **Fill, then start.** Things are given with `world.add` before `await world.init()`. After init
   only bodies and particle sets that were announced with `world.prepare(...)` before init can
   enter (`world.add`) and leave (`world.remove`). Ropes, cloths, soft bodies, walls and ties
   (`world.tie`) are given before init only.
3. **To change what a world holds otherwise:** `world.clear()`, add again, `await world.init()`
   again. Every init gives new buffers: make the drawing again after it.
4. **The particle radius belongs to the world**, set in `new World({ particles: { radius } })`. For
   another radius make another world (`world.destroy()` the old one after taking its drawing out of
   the scene). A world made without `particles` takes no particles, ropes, cloths or soft bodies.
5. **Units:** meters, kilograms, seconds; Y up; gravity 9.81 m/s² down unless `gravity` says
   otherwise. A box is given by its full sizes, `{ box: [width, height, depth] }`, a ball by its
   radius, `{ ball: r }`, a capsule by its radius and the length of its straight part along its own
   y axis, `{ capsule: [r, length] }`, as three.js's `CapsuleGeometry(radius, height)` (capsules:
   0.2.1 and later). From 0.21.0, a convex hull: `const hull = new Hull(points)` once (points
   flat as `geometry.getAttribute('position').array`, or triples; 32 vertices kept at most), then
   `{ hull }` on many bodies. A body with a hull is at its center of mass: draw
   `hull.positions` and `hull.indices`, or place the body at `hull.center` with `hull.turn` to lie
   on the points given; `world.shapeOf(hull)` is the shape number its rows hold. Add or prepare
   one before `init`. Hulls cost much more than boxes. Turns are quaternions `[x, y, z, w]`. Bodies default to 1000 kg/m³.
6. **Particle data:** positions are 4 numbers a particle, x, y, z and 1 / mass (0 = held still);
   velocities, when given, 3 numbers a particle. With `sizes: true`, the world's `radius` is that
   of its largest particle: a set with a larger one is refused.
7. **Walls never move**, and a world has 6 at most, a level ground included. From 0.21.0 a ground
   can have hills: `new Ground({ heights, rows, columns, size: [x, z] })`, a height in meters for
   each point of a grid, laid out and cut into triangles as
   `new PlaneGeometry(size[0], size[1], columns - 1, rows - 1).rotateX(-Math.PI / 2)` (height k
   is the y of vertex k: draw that mesh). Particles, ropes, cloths, soft bodies and rigid bodies
   all meet it. Its squares must be at least a particle's
   radius wide, and things fall off its rim: add walls around it. `ground.heightAt(x, z)` gives
   its height. `ground.update({ heights, rows?, columns?, size? })` gives it other heights
   while the world runs (an image as a ground: draw it on a canvas of `columns × rows` and read
   the pixels); the same grid at other heights carries what lies on it, up and down, as a lift
   does; another grid or size is another ground, and carries nothing. For a ground that moves at every frame,
   `await ground.animate(wgsl)` with a function
   `fn height(place: vec2f, base: f32, time: f32) -> f32` (place in meters, base the height from
   the numbers, `value(0..7)` reads `ground.values`): it runs on the GPU before each step;
   then `await ground.read()` before using `ground.heights` or `heightAt` on the CPU. For what
   a function cannot say (digging, reading the bodies), `ground.compute((encoder, at) => ...)`
   is called before each step: add compute passes in plain WebGPU that read `at.previous` and
   write `at.heights` (`texture_storage_2d<r32float, write>`); a texel not written keeps its
   height. Return `false` from it in a step that writes nothing (a crater now and then): the
   ground stays and bodies can sleep; a step that writes wakes them all. A level ground is `new Ground()`, and has no `update`. A `Wall` is written as a
   three.js `Plane`: `normal · p + constant = 0`, the normal pointing to the side things stay on.
   **Several parts as one body** (from 0.21.0), for what has a dent, a table, a cup, a hammer:
   `const table = new Compound([{ shape, position, turn, density }, ...])`, 1 to 16 parts, each a
   box, ball, capsule or hull placed as a mesh in a `Group`; then `{ compound: table }` on many
   bodies. The body is at the compound's center of mass: draw each of `compound.parts`, or place
   the body at `compound.center` with `compound.turn` to lie where the parts were placed. Add or
   prepare one before `init`, and give the world `neighbours: 48` or so where compounds touch.
   **Neighbours:** a body keeps 20 neighbours unless the world says more: `new World({
   neighbours })`, 4 to 256 (from 0.21.0). Keep 20 for bodies of about one size; 32 for cones,
   logs and long capsules in heaps; for one body much larger than those around it (a tray, a
   slab with crates on it) as many as can touch it at once, or it floats and never rests. Each
   costs 72 bytes a body and little time.
8. **Held particles stay where they start** (`pin`, `pinStart`, `pinRow`, 1/mass of 0): give a
   rope, cloth or soft body its final shape at the start, do not plan to pull it into shape later.
9. **Springs:** `give` is in millimeters per newton, 0 is a rod; `damping` is a ratio from 0 to 1
   and does nothing to a spring that does not give. A spring of a `SoftBody` or a tie rests at the
   distance its two particles have at the start, unless `rest` is given.
10. **Kinematic bodies** (`type: 'kinematic'`) go where the page says, with `moveTo(position)`
    before `update`: nothing in the simulation stops them. Use one for a hand or a paddle.

## Drawing (three.js r187, WebGPURenderer)

For another renderer the manual has a page each: `render-webgpu.md` (no library),
`render-babylonjs.md`, `render-vgpu.md`, `render-typegpu.md`, `render-pixijs-3d.md`. The buffers
are the same. In a WGSL shader of your own, `BODY_WGSL` (from 0.21.1) is the row of
`world.bodyBuffer` as `struct Body`: `position`, `turn`, `half`, `shape`. The world's buffers are
labelled `force-gpu …`.

- `world.particles.buffer`: one vec4 per particle, the center in xyz; `world.particles.count` of
  them. The rows change order at every substep (particles are kept sorted by space).
- To find a given particle of a rope, cloth or soft body, use `world.particles.registerBuffer`:
  one u32 per name, the row that particle is in now; particle `i` of a thing has the name
  `thing.first + i` (set by init).
- `world.bodyBuffer`: `BODY_FLOATS` (24) floats per body, `world.bodyCount` rows: position 0-2,
  mass 3, turn (quaternion) 4-7, velocity 8-10, spin 12-14, half sizes 16-18, asleep 19, shape 20
  (0 box, 1 ball, 2 capsule), kinematic 22. A capsule's half sizes are `[r, length / 2 + r, r]`:
  stretch the straight part of a `CapsuleGeometry` and scale its ends by the radius, never scale it whole. A row of a body that left the world is parked far away.

three.js has no public way to read a buffer it did not create; this works in r187:

```ts
import { instanceIndex, positionGeometry, storage } from 'three/tsl'
import { InstancedMesh, MeshStandardNodeMaterial, SphereGeometry, StorageInstancedBufferAttribute } from 'three/webgpu'

const { count, buffer } = world.particles! // after init
const centers = new StorageInstancedBufferAttribute(count, 4)
;(renderer.backend as any).get(centers).buffer = buffer // the world's buffer, no copy
const material = new MeshStandardNodeMaterial({ color: 0x4ea3ff })
material.positionNode = positionGeometry.add(storage(centers, 'vec4', count).toReadOnly().element(instanceIndex).xyz)
const mesh = new InstancedMesh(new SphereGeometry(radius, 16, 8), material, count)
mesh.frustumCulled = false
```

Never `dispose()` an attribute that wraps a world's buffer: three.js would destroy it.

## What to change when it looks wrong

| You see | Try |
|---|---|
| A pile that never rests, or flows like a liquid | particle `friction` up (default 0.5): `world.particles.set({ friction })` |
| Particles go through each other at speed | `substeps` up in `new World` (default 2, 3 with a cloth) |
| Ropes or nets sag and stretch too much | `world.particles.set({ springRounds })` up (default 3, 4 with a cloth), more substeps, `give: 0` |
| A cloth passes through itself | 3 or more substeps (the default with a cloth) |
| Particles stop at a speed | the safe speed limit, one radius per substep: `world.particles.set({ maxSpeed })` in m/s |
| Bodies slide too much, or balls and capsules roll for ever | `world.set({ friction, rolling })`, or a `Material` with its own `friction` for those bodies |
| Bodies should bounce | `new Body({ material: new Material({ restitution }) })`, 0 to 1 (default 0, none); of two things that touch the larger counts, so the floor needs none. `restitution` in `new World` is for what has no material |
| Particles should bounce (marbles, hail) | `new Particles({ positions, material: new Material({ restitution }) })`: off walls, the ground and bodies; never off each other. Sand that should not bounce off a rubber body: `world.pair(sand, rubber, { restitution: 0 })` |
| Some bodies should grip or bounce differently | one `Material` for each kind, shared by its bodies: `new Material({ friction, restitution })`, 32 in a world; `world.pair(a, b, { friction, restitution })` for one pair |
| Particles go into a rigid body among many | more than 16 bodies share a 60 cm cell of the grid particles find bodies in: fewer, larger bodies |

## API at a glance

| Export | What |
|---|---|
| `World` | `add`, `prepare`, `remove`, `tie`, `init`, `update`, `run`, `set`, `particles.set`, `clear`, `destroy`, `bodyBuffer`, `bodyCount`, `particles.{buffer,count,registerBuffer,sizesBuffer,velocityBuffer}` |
| `Body` | `{ shape, type, position, turn, velocity, spin, mass or density, material }`; `moveTo`, `place`, `reshape`, `reset` |
| `world.grab` | `await world.grab(rayOrigin, rayDirection, { reach, pull })` → `Grip` or undefined; `grip.moveTo(point)`, `grip.release()`: drag a cloth, rope or soft body (0.2.1 and later) |
| `Particles` | `{ positions, sizes?, velocities? }`: a set of loose particles |
| `Rope` | `{ particles or length, position, turn }` or `{ from, to }`; `pin`, `pinStart`, `pinEnd`; `first`, `count` |
| `Cloth` | `{ columns, rows, position, turn, links: 4/8/12, give, bendGive, damping, mass, thickness }` (thickness from 0.2.1: bodies meet it as a surface; as thick as its particles so no corner slips between them); `pin`, `pinRow`, `pinColumn`, `pinCorners`; laid out as a three.js `PlaneGeometry` |
| `SoftBody` | `{ positions, springs: [a, b, ...], give, damping }`; `spring(a, b, options)`, `pin` |
| `Wall`, `Ground` | `new Wall({ normal, constant, material })`; `new Ground({ material })` is the floor at y = 0 |
| `Mesh` | after 0.21.1: `new Mesh({ positions, indices, position, turn, scale, doubleSided, fold, material })`, a surface of triangles that does not move, from a three.js geometry's `position` and `index` arrays; `world.add(mesh)` before `init`; one a world, also beside a ground with hills; particles, ropes, cloths and soft bodies meet it, and rigid bodies: balls and capsules fully, **boxes, hulls and compounds only with their corners** (an edge of the mesh under a box's face is not felt yet); kinematic bodies do not; triangles have one side, the one three.js draws; draw the same geometry |
| `Material` | from 0.2.2: `{ friction, restitution }`, given as `material` to a `Body`, a `Wall`, the `Ground`, or (their friction, and their bounce off walls, the ground and bodies; two particles never bounce off each other) `Particles`, a `Rope`, a `Cloth`, a `SoftBody`; `world.particles.material` is the one of particles given none; `friction` and `restitution` can be set while the world runs; `world.material` is the one of what was given none; `world.pair(a, b, numbers)`, `new World({ mix })` |
| `PointGravity` | `{ position, strength, falloff: 'none' / 'linear' / 'inverse-square', radius, range }`, in `gravity: [...]`; its fields can change while the world runs |
| `requestGPUDevice`, `isWebGPUSupported`, `WebGPUUnavailableError` | getting a device |

The other exports (`makeParticlePasses`, `makeBodyPasses`, `SLOTS`…) are the engine's inside and
change without notice: do not use them in an app.

## More

The manual, one page per topic, in markdown:
https://raw.githubusercontent.com/rock-biter/force/main/docs/manual/ (index: https://rock-biter.github.io/force/llms.txt,
everything in one file: https://rock-biter.github.io/force/llms-full.txt). Every demo of
https://rock-biter.github.io/force/demos/ has a `</> code` button with its full source, written
with this API.
