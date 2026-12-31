---
name: force-gpu
description: Writes and fixes code that uses force-gpu (FORCE), a physics engine for the web that runs on the GPU with WebGPU - worlds of particles, rigid bodies (boxes, balls, capsules, convex hulls, bodies of several parts), joints (hinges, sliders, ragdolls), ropes, cloths, soft bodies, walls, a ground with hills, materials and gravity, stepped on the GPU and drawn by three.js or another renderer straight from GPU buffers. Use whenever a project imports force-gpu, or the user wants GPU physics, particles, rigid bodies, cloth or ropes in a web page with WebGPU.
---

# force-gpu

FORCE simulates and draws nothing. A `World` holds what you give it, moves it on in fixed steps of
1/60 s on the GPU, and leaves the results in GPU buffers that a renderer on the same `GPUDevice`
reads with no copy. Version 0.23: the API still changes. When unsure of a name or an option, read
`node_modules/force-gpu/dist/*.d.ts`: every option is documented there, with its unit and default.
Notes like "from 0.21.0" say the version a feature came in; versions went 0.2.1, 0.2.2, then 0.21.0.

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

// 3. Step it at every frame with the time SINCE THE LAST FRAME, in seconds.
//    Not the absolute time setAnimationLoop gives, and not milliseconds.
let last: number | undefined
renderer.setAnimationLoop((now) => {
  const seconds = last === undefined ? 0 : Math.min((now - last) / 1000, 0.1)
  last = now
  world.update(seconds) // runs as many 1/60 s steps as the time holds, 4 at most
  renderer.render(scene, camera)
})
```

## Rules that break a scene when missed

1. **One device.** Give the world the same `GPUDevice` as the renderer
   (`new WebGPURenderer({ device })`). Buffers cannot cross devices.
2. **Fill, then start.** Things are given with `world.add` before `await world.init()`. After init
   only bodies and particle sets that were announced with `world.prepare(...)` before init can
   enter (`world.add`) and leave (`world.remove`), and joints, in a world that started with at least
   one. Ropes, cloths, soft bodies, walls and ties (`world.tie`) are given before init only.
3. **To change what a world holds otherwise:** `world.clear()`, add again, `await world.init()`
   again. Every init gives new particle buffers: make the drawing again after it.
4. **The particle radius belongs to the world**, set in `new World({ particles: { radius } })`. For
   another radius make another world (`world.destroy()` the old one after taking its drawing out of
   the scene). A world made without `particles` takes no particles, ropes, cloths or soft
   bodies of springs; a soft body given as a `shape` needs none (from 0.23.0).
5. **Units:** meters, kilograms, seconds; Y up; gravity 9.81 m/s² down unless `gravity` says
   otherwise. Turns are quaternions `[x, y, z, w]`. Bodies default to 1000 kg/m³. A spring's
   `give` is in millimeters per newton.
6. **Particle data:** positions are 4 numbers a particle, x, y, z and 1 / mass (0 = held still), never
   x, y, z alone: up to 0.23.2 a wrong array of a length that fits is taken in silence, and can
   throw bodies away; velocities, when given, 3 numbers a particle. With `sizes: true`, the world's `radius` is that
   of its largest particle: a particle larger than it is refused.
7. **Hulls and compounds come before init.** A world compiles the code for them only if a body
   added or prepared before `init` has one; otherwise `world.add` or `body.reshape` throws.
8. **Held particles stay where they start** (`pin`, `pinStart`, `pinRow`, 1/mass of 0): give a
   rope, cloth or soft body its final shape at the start, do not plan to pull it into shape later.
   With a rigid body as last argument they are held by that body instead, and go where it goes: a
   soft body given as a `shape` from 0.23.2, ropes and cloths from 0.24.0.

## Rigid bodies

- `new Body({ shape, type, position, turn, velocity, spin, density or mass, gravityScale, material })`.
- **Types:** `'dynamic'` (default, moved by the simulation), `'fixed'` (never moves: a table, a
  pillar), `'kinematic'` (moved by you with `body.moveTo(position)` before each `update`, and
  from 0.24.1 turned with `body.turnTo(quaternion)`, about its center; nothing stops it, it goes
  through walls: a hand, a paddle, a turntable). Say where it is now, at every frame: it carries what
  lies on it. Up to 0.24.0 it went by jerks where frames and steps do not keep the same pace.
- **Shapes:**
  - `{ box: [width, height, depth] }`, full sizes as a `BoxGeometry`;
  - `{ ball: r }`;
  - `{ capsule: [r, length] }`, `length` the straight part along its own y, as
    `CapsuleGeometry(radius, height)`;
  - `{ hull }`: `const hull = new Hull(points, { vertices? })` made once and shared by many bodies.
    Points flat as `geometry.getAttribute('position').array`, or triples; 32 vertices kept at most.
    A body with a hull is at its center of mass: draw `hull.positions` and `hull.indices`, or place
    the body at `hull.center` with `hull.turn` to lie on the points given. Much costlier than a box.
  - `{ compound }`: several parts as one body, for what has a dent (a table, a cup, a hammer):
    `new Compound([{ shape, position, turn, density }, ...])`, 1 to 16 parts, each a box, ball,
    capsule or hull placed as a mesh in a `Group`. Draw each of `compound.parts`, or place the body
    at `compound.center` with `compound.turn`.
- **Commands:** `moveTo`, `turnTo`, `place` (teleport, at rest), `reset({...})` (made again: not its type
  nor material), `reshape(shape)`, `gravityScale = n`. Each is written on the GPU before the next
  steps. FORCE never reads bodies back: to know where one is, read `world.bodyBuffer` (async copy).
- **Neighbours:** a body keeps 20 neighbours unless `new World({ neighbours })` says 4 to 256. Keep
  20 for bodies of about one size; 32 for cones, logs and long capsules in heaps; 48 or so where
  compounds touch; for one body much larger than those around it (a tray, a slab with crates on
  it) as many as can touch it at once, or it floats and never rests.
- **A tower built touching** sinks for a moment at the start: `world.rehearse()` after `init`
  lets the contacts learn the weight first.
- Bodies that stay calm for `sleepAfter` steps (45) sleep and cost nothing until woken.

## Joints (from 0.24.0)

- `world.add(new Joint({ type, a, b, ... }))` holds the body `b` to the body `a`, or to the world
  with no `a`. Places and directions (`at`, `axis`, `from`, `to`) are in the world, as the bodies
  stand when the joint enters: place the bodies where they belong first, it does not pull them
  together.
  - `'ball'`: `at`, with `cone` (radians), `twist: [low, high]`, `friction`, about an `axis`: chain
    links, shoulders.
  - `'distance'`: `from`, `to` (default the two centers; `from` is needed with no `a`). A rod;
    `limits: [0, 2]` is a rope of 2 m; with `spring`, a spring.
  - `'hinge'`: `at`, `axis`; `'slider'`: `axis`, `at`. `limits: [low, high]` in radians or meters from
    where it starts (0), and one of `motor: { speed, to?, maxForce? }`, `spring: { frequency (Hz),
    damping, to? }`, `friction`.
  - `'fixed'`: a weld. For what never parts use one body with a `compound`.
- `breakForce` (N), `breakTorque` (N·m), then `joint.broken`, true a few frames after: `world.remove` it.
- `joint.set({ motor, spring, friction, limits, cone, twist, breakForce, breakTorque })` while the
  world runs; `false` takes away a motor or a spring. `await joint.read()` gives `{ value, force,
  torque }`.
- **After `init`** joints can be added and removed at any time if the world started with one: with none
  at the start, `world.prepare` one (it need not ever enter). Bodies still need `prepare`.
- **A heavy load on a chain** of light links opens it: add a `'distance'` from the hook to the load
  with `limits: [0, length of the chain]`. Ropes tied to a body get it by themselves.
- Two joined bodies do not touch each other (`touch: true` for yes; a `'distance'` lets them). Two
  bodies joined to the same third do: leave room between them.
- To drag a body with the pointer: a `'distance'` with `spring: { frequency: 5, damping: 1, to: 0 }`
  from a tiny `kinematic` body that you `moveTo`.

## Walls and the ground

- A world has 6 walls at most, a level ground included. Walls never move. A `Wall` is written as a
  three.js `Plane`: `new Wall({ normal, constant, material })`, `normal · p + constant = 0`, the
  normal pointing to the side things stay on.
- `new Ground()` is a level floor at y = 0, given as `new World({ ground })`, not with `add`.
- **A ground with hills:** `new Ground({ heights, rows, columns, size: [x, z] })`, a height in
  meters for each point, laid out and cut into triangles as
  `new PlaneGeometry(size[0], size[1], columns - 1, rows - 1).rotateX(-Math.PI / 2)` (height k is
  the y of vertex k: draw that mesh). Everything meets it. Its squares must be at least a
  particle's radius wide, and things fall off its rim: add walls around it.
  `ground.heightAt(x, z)` gives its height, on the CPU.
- **A ground that changes**, three ways:
  - `ground.update({ heights, rows?, columns?, size? })`: other numbers, while the world runs. The
    same grid at other heights carries what lies on it, up and down, as a lift does; another grid
    or size is another ground.
  - `await ground.animate(wgsl)` for one that moves at every frame: a function
    `fn height(place: vec2f, base: f32, time: f32) -> f32` (place in meters, base the height from
    the numbers, `value(0..7)` reads `ground.values`), run on the GPU before each step. Then
    `await ground.read()` before using `ground.heights` or `heightAt` on the CPU.
  - `ground.compute((encoder, at) => ...)` for what a function cannot say (digging, reading the
    bodies): add compute passes in plain WebGPU that read `at.previous` and write `at.heights`
    (`texture_storage_2d<r32float, write>`); a texel not written keeps its height. Return `false`
    in a step that writes nothing: the ground stays and bodies can sleep.
- A level ground has no `update`, `animate` or `compute`: make it with heights, all 0.

## Particles, ropes, cloths, soft bodies

- `new Particles({ positions, velocities?, sizes?, material? })`: a set of loose particles.
- `new Rope({ particles or length, position, turn })` or `new Rope({ from, to })`, with `give`,
  `damping`, `mass`, `material`; `pin(k)`, `pinStart()`, `pinEnd()`.
- From 0.24.0, `rope.pinEnd(crate)`, `rope.pin(k, crate)`, `cloth.pinRow(0, pole)` and the others tie
  those particles to a rigid body, where they are on it at the start: each pulls the other. Lay the
  end on the surface of the body, not inside it. Add both before `init`; the body cannot be removed
  while the world runs. A rope holds any weight; a cloth stretches under a heavy one.
- `new Cloth({ columns, rows, position, turn, links: 4 | 8 | 12, give, bendGive, damping, mass,
  thickness, material })`, laid out as a three.js `PlaneGeometry`; `pin`, `pinRow`, `pinColumn`,
  `pinCorners`. With `thickness`, bodies and particles meet it as a surface; as thick as its
  particles so no corner slips between them.
- `new SoftBody({ positions, springs: [a, b, ...], give, damping, material })`;
  `spring(a, b, { rest, give, damping })`, `pin`.
- From 0.23.0, a soft body that holds its shape, a jelly or a toy:
  `new SoftBody({ shape: { box: [x, y, z] } | { ball: radius } | { surface: { positions, indices } }, cell, position, turn, density, mass, velocity, spin, stiffness, volume, firmness, damping, material })`.
  It is no particles: a world made without `particles` takes it. `cell`, in meters, is how wide the
  cubes that bend it are: a quarter of its thinnest side by default; wider is cheaper and stiffer
  to solve. It is touched on the surface it is drawn with, whatever `cell` is. No springs, no
  tie. From 0.23.2, `pin((x, y, z) => y < -0.25)` holds a part of it still, a foot in the ground: it
  is asked for each node of the lattice, `cell` apart, as the `shape` is given, before `init`; with a
  `Body` as second argument, `pin(fn, body)`, that part goes with the body, which feels its weight and
  pull (an antenna on a car, a crate hung from a jelly): place the two as they belong, add both to
  the world before `init`, and do not remove the body. `stiffness` is in kilopascals (30 a jelly,
  100 firm, 300 a gel, 2000 a soft rubber; default 100), solved up to a limit, 2600 with a `cell` of 0.1 as dense as water, 4 times
  more with cells twice as wide or `world.set({ softSteps: 6 })` (default 3). `firmness` 0 to 1
  pulls the whole body back to its shape, `volume` 0 to 1 bulges when pressed, `damping` 0 to 1 is
  how fast it stops wobbling, `density` 1000 by default. A `surface` must be closed. To draw a mesh
  on it: `body.skin(points)` after `init`, with the points as the `shape` is given (around the
  origin, not placed), gives `nodes` and `weights`, four each a point; the vertex shader reads
  `world.softBuffer`, four vec4 a node: point = Σ weight × softBuffer[4 × node].xyz, in the world
  already. For a soft part of an animated character (from 0.24.1): bones as `kinematic` bodies
  (`moveTo`, `turnTo`), the part as a closed `surface` pinned to its bone, drawn as the skinned mesh
  mixed with the soft place by a weight a vertex. A model is drawn with its parts hanging already, so
  as they are they hang twice: look for the shape at rest first (manual, `soft-characters`).
  A rigid body four times heavier than the soft one it lies on slides off it. A soft
  body goes one cell a substep at most (14.4 m/s with a `cell` of 0.12 and 2 substeps), and a
  rigid body that goes farther than its own thickness in a substep can end inside it:
  `world.set({ substeps: 4 })` for small things that go fast.
- `world.tie(one, i, other, j, { rest, give, damping })` joins two of them with a spring, before
  init.
- **Springs:** `give` 0 is a rod; `damping` is a ratio from 0 to 1 and does nothing to a spring
  that does not give. A spring rests at the distance its two particles have at the start, unless
  `rest` is given.
- **The hand:** `const grip = await world.grab(rayOrigin, rayDirection, { reach, pull })` takes
  hold of the rope, cloth or soft body the ray meets (e.g. from a three.js `Raycaster`);
  `grip.moveTo(point)`, `grip.release()`. One hand per world.

## Materials and gravity

- `new Material({ friction, restitution })`, given as `material` to a body, wall, ground, set of
  particles, rope, cloth or soft body; 32 in a world. `world.material` is what was given none, and
  `world.particles.material` is the one of particles given none. Of two that touch, friction is
  √(a × b) and the larger bounce counts, unless `new World({ mix })` or
  `world.pair(a, b, { friction, restitution })` says otherwise. Two particles never bounce off each
  other.
- `gravity`: a vector `[0, -9.81, 0]`, or up to 8 `new PointGravity({ position, strength, falloff:
  'none' | 'linear' | 'inverse-square', radius, range })` whose pulls add up; change it with
  `world.set({ gravity })`, or a source's fields while the world runs. `gravityScale` per body.

## Drawing

For three.js r187 (`WebGPURenderer`) see below. For another renderer the manual has a page each:
`render-webgpu.md` (no library), `render-babylonjs.md`, `render-vgpu.md`, `render-typegpu.md`,
`render-pixijs-3d.md` (which copies on the GPU). The world's buffers are labelled `force-gpu …`.

- `world.particles.buffer`: one vec4 per particle, the center in xyz, 1/mass in w;
  `world.particles.count` of them. The rows change order at every substep (particles are kept
  sorted by space).
- To find a given particle of a rope, cloth or soft body, use `world.particles.registerBuffer`:
  one u32 per name, the row that particle is in now; particle `i` of a thing has the name
  `thing.first + i` (set by init).
- `world.bodyBuffer`: `BODY_FLOATS` (24) floats per body, the first `world.bodyCount` rows (holes
  of bodies that left included, with half sizes of 0 and parked far away). Floats: position 0-2,
  mass 3, turn (quaternion) 4-7, velocity 8-10, spin 12-14, half sizes 16-18, asleep 19, shape 20,
  material row 21, kinematic 22, gravity scale 23. Shape: 0 box, 1 ball, 2 capsule, 3 or more a
  hull, below 0 a compound; `world.shapeOf(hull or compound)` is the number its rows hold. Pick
  the rows of one shape in the vertex shader with `1 - min(abs(shape - code), 1)`, never with
  `1 - shape`. A capsule's half sizes are `[r, length / 2 + r, r]`: stretch the straight part of a
  `CapsuleGeometry` and scale its ends by the radius, never scale it whole. In WGSL, `BODY_WGSL`
  is the row as `struct Body`. `world.bodyBuffer` throws before `init`.
- **Motion that stutters on a 120 Hz screen, or in slow motion** (from 0.23.1): `world.alpha`, 0 to
  1, is the share of a step not simulated yet. After `world.update`, set a uniform to
  `world.alpha * world.step`, in seconds, and in the vertex shader draw at `center + velocity ×
  ahead` (`world.particles.velocityBuffer`, same rows; floats 8-10 of a body, and its spin for the
  turn). Not for `world.softBuffer`, which has no speeds. It is not the `alpha` of
  `world.particles.set`, which is about masses.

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
| Particles go through each other at speed | `substeps` up in `new World` (default 2 with particles, 3 with a cloth, 3 for bodies alone) |
| Ropes or nets sag and stretch too much | `world.particles.set({ springRounds })` up (default 3, 4 with a cloth), more substeps, `give: 0` |
| A rope swings for ever | `world.particles.set({ drag })`, in 1/s (default 0) |
| A cloth passes through itself | 3 or more substeps (the default with a cloth) |
| Particles stop at a speed | the safe speed limit, one radius per substep: `world.particles.set({ maxSpeed })` in m/s |
| Bodies slide too much, or balls and capsules roll for ever | `world.set({ friction, rolling })`, or a `Material` with its own `friction` for those bodies |
| Bodies should bounce | `new Body({ material: new Material({ restitution }) })`, 0 to 1 (default 0, none); of two things that touch the larger counts, so the floor needs none. `restitution` in `new World` is for what has no material |
| Particles should bounce (marbles, hail) | `new Particles({ positions, material: new Material({ restitution }) })`: off walls, the ground and bodies; never off each other. Sand that should not bounce off a rubber body: `world.pair(sand, rubber, { restitution: 0 })` |
| A chain with a heavy load comes apart | a tether: a `'distance'` joint from its first point to the load, `limits: [0, length]` |
| Two joined parts fly apart at the start | two bodies joined to the same third overlap, or a body was `place`d far from what it is joined to |
| A large body floats above what it rests on | `neighbours` up in `new World`: it touches more bodies than it has places for |
| Particles go into a rigid body among many | more than 16 bodies share a 60 cm cell of the grid particles find bodies in: fewer, larger bodies |

## API at a glance

| Export | What |
|---|---|
| `World` | `add`, `prepare`, `remove`, `tie`, `init`, `update`, `run`, `rehearse`, `grab`, `set`, `pair`, `clear`, `destroy`; `bodyBuffer`, `bodyCount`, `bodyRoom`, `shapeOf`, `material`, `stepCount`, `time`, `alpha`; `particles.{set,material,buffer,count,registerBuffer,sizesBuffer,velocityBuffer}`. Options: `device`, `particles: { radius, sizes, friction }`, `gravity`, `ground`, `friction`, `restitution`, `mix`, `step`, `maxStepsPerFrame`, `sleepAfter`, `rolling`, `substeps`, `iterations`, `contactsPerBody`, `neighbours`, `colors` |
| `Body` | see Rigid bodies |
| `Joint` | see Joints: `set`, `read`, `broken` |
| `Hull`, `Compound` | shapes made once and shared by bodies |
| `Particles`, `Rope`, `Cloth`, `SoftBody` | see Particles, ropes, cloths, soft bodies |
| `Wall`, `Ground` | see Walls and the ground |
| `Mesh` | from 0.22.0: `new Mesh({ positions, indices, position, turn, scale, doubleSided, fold, thickness, material })`, a surface of triangles that does not move, from a three.js geometry's `position` and `index` arrays; `world.add(mesh)` before `init`; one a world, also beside a ground with hills; particles, ropes, cloths and soft bodies meet it, and rigid bodies: balls, capsules, boxes, hulls and compounds (a ball or capsule part of a compound only by the compound's 8 points); kinematic bodies do not; `thickness` in meters for a floor or terrain with nothing under it (things behind its faces are put back; never for a wall with things on both sides); triangles have one side, the one three.js draws; draw the same geometry |
| `Material`, `PointGravity` | see Materials and gravity |
| `requestGPUDevice`, `isWebGPUSupported`, `WebGPUUnavailableError` | getting a device |
| `BODY_FLOATS`, `BODY_WGSL`, `SHAPE_BOX`, `SHAPE_BALL`, `SHAPE_CAPSULE` | reading `world.bodyBuffer` |

The other exports (`makeParticlePasses`, `makeBodyPasses`, `SLOTS`…) are the engine's inside and
change without notice: do not use them in an app.

## More

The manual, one page per topic, in markdown:
https://raw.githubusercontent.com/rock-biter/force/main/docs/manual/ (index: https://rock-biter.github.io/force/llms.txt,
everything in one file: https://rock-biter.github.io/force/llms-full.txt). Every demo of
https://rock-biter.github.io/force/demos/ has a `</> code` button with its full source, written
with this API.
