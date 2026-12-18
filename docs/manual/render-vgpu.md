---
title: vgpu
group: Rendering
order: 5
---

[vgpu](https://vgpu.sh) is a small WebGPU library by Vercel Labs: no scene and no materials, you
write the shaders in WGSL and it makes the pipelines, fills the uniforms by their names and runs
the frames. It can draw what FORCE simulates straight from the world's GPU buffers, and it needs no
trick for it: taking a device that exists and reading a buffer it did not make are both in its
public API. This page has the pieces, then a complete program to copy. The code is for vgpu 0.6.0:
it is a young library, and a later version may change its API.

[Drawn with vgpu](../../examples/docs/live/render-vgpu/ "live")

## The same device

Install vgpu next to FORCE, and give vgpu the world's device, so that both use the same GPU memory
([what a renderer reads](./drawing.md) says why). `@vgpu/wgsl` comes with vgpu, but the code below
imports from it, and pnpm asks that it is named for that:

```sh
npm install force-gpu vgpu @vgpu/wgsl
```

```ts
import { requestGPUDevice, World } from 'force-gpu'
import { initFromDevice } from 'vgpu'

const device = await requestGPUDevice()
const world = new World({ device /* , … */ })
const gpu = await initFromDevice(device)
```

`gpu` is what every function of vgpu takes first. vgpu never destroys a device it was given:
`gpu.dispose()` lets go of what vgpu made, and the device stays yours. The other way round works
too, `new World({ device: gpu.gpu })` with the device vgpu made in `init()`, since FORCE needs only
the default limits and no feature.

vgpu also runs in Node, and installs what that takes with it: `@vgpu/adapter-node` and `webgpu`, a
native build of WebGPU of about 70 MB, each with an install script. A page in a browser uses none
of it.

## Reading a buffer vgpu did not make

In a shader of vgpu, a buffer is a variable with a name, and `set` fills it by that name. Where the
shader says `var<storage, read> centers: array<vec4f>`, give `set` the world's `GPUBuffer` as it
is:

```ts
spheres.set({ centers: world.particles.buffer })
```

vgpu binds it, and neither copies nor destroys it: the draw reads what the buffer holds when the
GPU runs it.

## Shaders

vgpu takes no WGSL string: it wants a shader *prepared*, the WGSL with the list of what it binds.
`prepareShader` from `@vgpu/wgsl/prepare` makes one from a string, in the page. vgpu also has a
Vite plugin that prepares `.wgsl` files when the site is built, not tried here.

`register` is a word WGSL keeps for itself: call the register's buffer something else. When a
shader is wrong, `await thing.compile(screen)` throws an error whose `cause.message` is what the
browser said, with the line.

## Particles

One sphere, drawn once for each particle: an *instanced* draw, as a three.js `InstancedMesh`. Its
vertex shader moves each copy to the center of its particle, read from `world.particles.buffer` by
the number of the copy, `@builtin(instance_index)`: one `vec4f` per particle, the center in x, y
and z.

If sets of particles come and go while the world runs, nothing changes: the draw has no size of its
own, and takes the number of copies at every frame, `world.particles.count`.

## A complete program

A world with a ground and a block of 1000 particles of 1 kg, drawn as spheres: the scene of
[Getting started](./getting-started.md), about 140 lines.

```ts
import { prepareShader } from '@vgpu/wgsl/prepare'
import { Ground, Particles, requestGPUDevice, World } from 'force-gpu'
import { clock, draw, frameLoop, geometry, initFromDevice, surface } from 'vgpu'
import { orbitRig, perspective, plane, rigPose, sphere, viewMatrices } from 'vgpu/scene'

const RADIUS = 0.1 // meters, of a particle

// What both shaders start with: the camera, one matrix, filled by its name with `set`.
const CAMERA = /* wgsl */ `
struct Camera { viewProjection: mat4x4f }
@group(0) @binding(0) var<uniform> camera: Camera;
`

// A sphere for each particle: each copy is moved to the center of its particle.
const particlesShader = prepareShader(/* wgsl */ `${CAMERA}
@group(0) @binding(1) var<storage, read> centers: array<vec4f>; // world.particles.buffer

struct Out { @builtin(position) position: vec4f, @location(0) normal: vec3f }

@vertex fn vs_main(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @builtin(instance_index) i: u32, // the number of the copy: the row of its particle
) -> Out {
  var out: Out;
  out.position = camera.viewProjection * vec4f(position + centers[i].xyz, 1);
  out.normal = normal;
  return out;
}

@fragment fn fs_main(@location(0) normal: vec3f) -> @location(0) vec4f {
  let sun = max(dot(normalize(normal), normalize(vec3f(3, 10, 5))), 0);
  return vec4f(vec3f(0.31, 0.64, 1) * (0.3 + 0.7 * sun), 1);
}
`)

// The ground, drawn: a plane with squares of 1 m.
const groundShader = prepareShader(/* wgsl */ `${CAMERA}
struct Out { @builtin(position) position: vec4f, @location(0) at: vec2f }

@vertex fn vs_main(@location(0) position: vec3f) -> Out {
  var out: Out;
  out.position = camera.viewProjection * vec4f(position, 1);
  out.at = position.xz;
  return out;
}

@fragment fn fs_main(@location(0) at: vec2f) -> @location(0) vec4f {
  let square = floor(at.x) + floor(at.y);
  let odd = square - 2 * floor(square / 2);
  return vec4f(mix(vec3f(0.86), vec3f(0.8), odd), 1);
}
`)

async function start(): Promise<void> {
  // One device for the world and for vgpu.
  const device = await requestGPUDevice()

  // The world: a ground, and a block of 1000 particles of 1 kg.
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })
  world.add(new Particles({ positions: block(10, 2 * RADIUS + 0.01) }))
  await world.init()
  const particles = world.particles
  if (!particles?.buffer) throw new Error('start a world with particles before drawing them')

  // vgpu on the same device, and a canvas as large as the window to draw on, with a depth buffer
  // and smoothed edges.
  const gpu = await initFromDevice(device)
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'display: block; width: 100vw; height: 100vh'
  document.body.style.margin = '0'
  document.body.append(canvas)
  const screen = surface(gpu, canvas, {
    depth: true,
    msaa: true,
    dpr: [1, 2],
    clearColor: [0.91, 0.91, 0.91, 1],
  })

  // The spheres, drawn straight from the world's buffer, and the ground.
  const spheres = draw(gpu, {
    shader: particlesShader,
    geometry: geometry(gpu, sphere({ radius: RADIUS, widthSegments: 16, heightSegments: 8 })),
    cull: 'back',
    set: { centers: particles.buffer }, // the world's own GPUBuffer, bound as it is
  })
  const ground = draw(gpu, {
    shader: groundShader,
    geometry: geometry(gpu, plane({ width: 10, height: 10 })),
  })

  // The camera: 9 m from a point 1 m up, about at 5, 4, 7. Right-handed and y up, as three.js.
  const rig = orbitRig({ target: [0, 1, 0], yaw: 0.62, pitch: 0.34, distance: 9 })
  const pose = rigPose(rig, { position: new Float32Array(3), quaternion: new Float32Array(4) })
  const camera = { view: new Float32Array(16), viewProjection: new Float32Array(16) }
  // now, and whenever the canvas changes size
  screen.onResize(() => {
    const aspect = canvas.clientWidth / canvas.clientHeight
    const projection = perspective({ fov: 45, near: 0.1, far: 100 }, aspect, new Float32Array(16))
    viewMatrices(pose, projection, camera)
    for (const thing of [spheres, ground]) {
      thing.set({ camera: { viewProjection: camera.viewProjection } })
    }
  })

  // At every frame: the world moves on by the time of the frame, then vgpu draws.
  const time = clock(gpu)
  frameLoop(gpu, (frame) => {
    world.update(Math.min(time.deltaTime, 0.1)) // seconds, a tenth of a second at most
    frame.pass(screen, (pass) => {
      pass.draw(ground)
      pass.draw(spheres, { instances: particles.count })
    })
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

start().catch((error) => {
  document.body.textContent = String(error) // no WebGPU here, most often
})
```

## Rigid bodies

`world.bodyBuffer` holds a row of 24 numbers for each body: where it is, how it is turned, its half
sizes and its shape ([what a renderer reads](./drawing.md#rigid-bodies)). In WGSL a row is a
`struct`, and the buffer an array of them; from 0.21.1 the package gives the struct as text,
`BODY_WGSL`. Three draws read the one buffer, one of boxes, one of
balls and one of capsules: a mesh of half size 1 is scaled by the half sizes, turned by the
quaternion and moved to the center, and a body of another shape is scaled to nothing. Which shape a
draw is for is a constant written into its shader. WGSL has a kind of constant given when the
pipeline is made, `override`, and vgpu fills it with `constants`. Through vgpu, Safari 26.3
refused the pipeline when only the vertex shader used it ("Fragment library could not be created"),
so it is not used here. Safari is not against such a constant itself: the
[WebGPU page](./render-webgpu.md#rigid-bodies) gives one to its vertex shader alone, and runs there.
Why it fails through vgpu we did not find.

```ts
import { prepareShader } from '@vgpu/wgsl/prepare'
import { BODY_WGSL, SHAPE_BALL, SHAPE_BOX, SHAPE_CAPSULE, type World } from 'force-gpu'
import { type Draw, draw, type Gpu, geometry } from 'vgpu'
import { box, capsule, type SceneGeometry, sphere } from 'vgpu/scene'

/** The shader of the bodies of one shape: 0 a box, 1 a ball, 2 a capsule. */
const bodiesShader = (shape: number) =>
  prepareShader(/* wgsl */ `
const SHAPE: f32 = ${shape}; // the shape this draw is for

struct Camera { viewProjection: mat4x4f }
// a row of world.bodyBuffer, 96 bytes: the struct the package gives as text
${BODY_WGSL}
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;

struct Out { @builtin(position) position: vec4f, @location(0) normal: vec3f }

// v turned by the quaternion q: v + 2 q × (q × v + w v)
fn turned(q: vec4f, v: vec3f) -> vec3f {
  return v + 2 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

@vertex fn vs_main(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @builtin(instance_index) i: u32,
) -> Out {
  let body = bodies[i];
  // a mesh of half size 1, made the size of the body
  var v = position * body.half;
  if (SHAPE == 2) {
    // a capsule is not scaled whole: its straight part, from y = -1 to 1, is stretched to the
    // body's, and each end is scaled by the radius
    let radius = body.half.x;
    let straight = clamp(position.y, -1, 1);
    let along = straight * (body.half.y - radius) + (position.y - straight) * radius;
    v = vec3f(position.x * radius, along, position.z * radius);
  }
  if (body.shape != SHAPE) { v = vec3f(0); }
  var out: Out;
  out.position = camera.viewProjection * vec4f(turned(body.turn, v) + body.position, 1);
  out.normal = turned(body.turn, normal);
  return out;
}

@fragment fn fs_main(@location(0) normal: vec3f) -> @location(0) vec4f {
  let sun = max(dot(normalize(normal), normalize(vec3f(3, 10, 5))), 0);
  return vec4f(vec3f(0.78, 0.58, 0.35) * (0.3 + 0.7 * sun), 1);
}
`)

/**
 * The boxes, the balls and the capsules of the world: three draws from the one buffer of the
 * bodies. Draw `world.bodyCount` copies of each at every frame.
 */
function bodyDraws(gpu: Gpu, world: World): Draw[] {
  const ofShape = (shape: number, mesh: SceneGeometry) =>
    draw(gpu, {
      shader: bodiesShader(shape),
      geometry: geometry(gpu, mesh),
      cull: 'back',
      set: { bodies: world.bodyBuffer }, // the world's own GPUBuffer, bound as it is
    })
  return [
    ofShape(SHAPE_BOX, box({ size: 2 })),
    ofShape(SHAPE_BALL, sphere({ radius: 1 })),
    ofShape(SHAPE_CAPSULE, capsule({ radius: 1, height: 2 })), // height: its straight part
  ]
}
```

Give each of them the camera as the spheres have it, and in the frame:

```ts
for (const body of bodies) pass.draw(body, { instances: world.bodyCount })
```

The normals are turned with the body, and none needs more: the half sizes stretch a box along its
own faces, and a capsule along its straight part. A [convex hull](./shape-hull.md#drawing) or a
[body of several parts](./shape-compound.md#drawing) is one more draw with its own mesh, not tried
here.

## Ropes and cloths

**A cloth as a surface.** A cloth is laid out as a grid: particle `i` of a cloth of `columns` ×
`rows` is in column `i % columns` of row `i / columns` (see [Cloth](./api-cloth.md)). This draw has
no mesh at all: with no `geometry`, vgpu only counts the vertices, six for each square of the
cloth, and the shader works out from the number of the vertex which particle it is, then finds
where it is through the register:

```ts
import { prepareShader } from '@vgpu/wgsl/prepare'
import type { Cloth, World } from 'force-gpu'
import { type Draw, draw, type Gpu } from 'vgpu'

const clothShader = prepareShader(/* wgsl */ `
struct Camera { viewProjection: mat4x4f }
struct Sheet { first: u32, columns: u32 }
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> sheet: Sheet;
@group(0) @binding(2) var<storage, read> centers: array<vec4f>; // world.particles.buffer
@group(0) @binding(3) var<storage, read> rows: array<u32>; // world.particles.registerBuffer

struct Out { @builtin(position) position: vec4f, @location(0) at: vec3f }

@vertex fn vs_main(@builtin(vertex_index) v: u32) -> Out {
  // six vertices a square of the cloth, two triangles: which corner of the square each is
  var corners = array<vec2u, 6>(
    vec2u(0, 0), vec2u(0, 1), vec2u(1, 0), vec2u(1, 0), vec2u(0, 1), vec2u(1, 1));
  let across = sheet.columns - 1; // squares in a row
  let square = v / 6;
  let corner = vec2u(square % across, square / across) + corners[v % 6];
  let name = sheet.first + corner.y * sheet.columns + corner.x;
  let at = centers[rows[name]].xyz; // its name, then its row now
  var out: Out;
  out.position = camera.viewProjection * vec4f(at, 1);
  out.at = at;
  return out;
}

@fragment fn fs_main(@location(0) at: vec3f) -> @location(0) vec4f {
  // the normal of the triangle, from how the place changes across the screen; lit on both sides
  let normal = normalize(cross(dpdx(at), dpdy(at)));
  let sun = abs(dot(normal, normalize(vec3f(3, 10, 5))));
  return vec4f(vec3f(0.82, 0.29, 0.36) * (0.3 + 0.7 * sun), 1);
}
`)

/** A cloth of the world as a surface. Give it the camera, and draw it in the frame. */
function clothDraw(gpu: Gpu, world: World, cloth: Cloth): Draw {
  const particles = world.particles
  if (!particles?.buffer || !particles.registerBuffer) throw new Error('start the world first')
  return draw(gpu, {
    shader: clothShader,
    vertices: (cloth.columns - 1) * (cloth.rows - 1) * 6, // no mesh: only a number of vertices
    set: {
      sheet: { first: cloth.first, columns: cloth.columns },
      centers: particles.buffer,
      rows: particles.registerBuffer,
    },
  })
}
```

**A rope** as a line or a tube is the same idea, its names from `rope.first` to
`rope.first + rope.count − 1`: not tried with vgpu.

## When the world starts again

- Between `world.clear()` and the end of `await world.init()` the particles have no buffer, and
  the one the draws were given is destroyed: draw nothing that reads them meanwhile.
- After `await world.init()`, tell the draws which buffers to read now,
  `spheres.set({ centers: world.particles.buffer })`, and those of the bodies if `world.bodyBuffer`
  is not the one they read ([when a buffer is replaced](./drawing.md#when-a-buffer-is-replaced)).
  The draws themselves stay.
- `world.update` sends its steps to the GPU at once, and vgpu sends its frame when the function
  given to `frameLoop` returns. One device has one queue, and the GPU runs what it is sent in that
  order: call `world.update` inside that function, and the draws read what the steps wrote. There
  is nothing to wait for.
