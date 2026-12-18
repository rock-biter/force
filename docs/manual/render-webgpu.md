---
title: WebGPU, no library
group: Rendering
order: 3
---

The world already keeps everything in GPU buffers, so drawing it needs no library: a vertex shader
of your own reads those buffers where the world wrote them. This page has the pieces, then a
complete program to copy, with nothing to install but FORCE. It was run in Chrome 160 and in
Safari 26.3.

[Drawn with WebGPU](../../examples/docs/live/render-webgpu/ "live")

## What three.js did for you

With no library you do by hand what a three.js renderer does at every `render`. The same things,
with their WebGPU names:

| three.js | WebGPU | What it is |
| --- | --- | --- |
| `renderer.domElement` | a canvas and its *context* | the canvas is told which device draws on it |
| the depth buffer | a *depth texture* | made by you, as large as the canvas |
| a material and the layout of a geometry | a *render pipeline* | the two shaders, how a vertex is laid out in its buffer, what is drawn on; made once |
| the attributes of a geometry | a *vertex buffer* | the numbers of each vertex |
| uniforms | a *bind group* | the buffers a shader reads, each with a number |
| `renderer.render` | a *render pass* | clear, then a draw for each kind of thing |

## The same device

The world and the canvas use one device, so that the shaders can read the world's buffers
([what a renderer reads](./drawing.md) says why):

```ts
const device = await requestGPUDevice()
const world = new World({ device /* , … */ })
const context = canvas.getContext('webgpu')
context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat() })
```

WebGPU does not throw when a shader or a pipeline is wrong: it draws nothing, and says why in an
event of the device. Listen to it from the first line you write:

```ts
device.addEventListener('uncapturederror', (event) => console.error(event.error.message))
```

## Particles

One sphere, drawn once for each particle: `pass.draw(corners, world.particles.count)`. The world's
buffer goes in the bind group as it is, and the vertex shader reads it as an array, one `vec4f` a
particle, the center in x, y and z. In GLSL you would need a texture for this; in WGSL a shader
reads a buffer directly, a *storage buffer*:

```wgsl
@group(0) @binding(1) var<storage, read> centers: array<vec4f>; // world.particles.buffer
// in the vertex shader: the sphere, moved to the center of the particle of this copy
let place = centers[particle].xyz + position * RADIUS;
```

If sets of particles come and go while the world runs, nothing changes: the buffer has every row
there is room for, and the draw takes `world.particles.count` at every frame.

## A complete program

A world with a ground and a block of 1000 particles of 1 kg, drawn as spheres: the scene of
[Getting started](./getting-started.md). It is longer than [with three.js](./render-threejs.md),
since the camera's matrix and the sphere are made here.

```ts
import { Ground, Particles, requestGPUDevice, World } from 'force-gpu'

const RADIUS = 0.1 // meters, of a particle

// What every shader of this page shares: the camera, what a vertex gives its pixels, the light.
const SHARED = /* wgsl */ `
struct Camera { viewProjection: mat4x4f }
@group(0) @binding(0) var<uniform> camera: Camera;

struct Drawn {
  @builtin(position) position: vec4f, // as gl_Position
  @location(0) normal: vec3f,         // a varying
  @location(1) color: vec3f,
}

@fragment
fn fragmentMain(drawn: Drawn) -> @location(0) vec4f {
  let n = normalize(drawn.normal);
  let sun = max(dot(n, normalize(vec3f(3, 10, 5))), 0);
  let sky = 0.5 + 0.5 * n.y; // more light from above than from below
  return vec4f(drawn.color * (0.3 + 0.25 * sky + 0.55 * sun), 1);
}
`

// A sphere for each particle: copy i is moved to the center in row i of the world's buffer.
const PARTICLES = /* wgsl */ `
@group(0) @binding(1) var<storage, read> centers: array<vec4f>; // world.particles.buffer

@vertex
fn vertexMain(
  @location(0) position: vec3f,           // an attribute of the mesh
  @location(1) normal: vec3f,
  @builtin(instance_index) particle: u32, // as gl_InstanceID
) -> Drawn {
  let place = centers[particle].xyz + position * ${RADIUS};
  return Drawn(camera.viewProjection * vec4f(place, 1), normal, vec3f(0.31, 0.64, 1));
}
`

/** How a corner of a mesh is laid out in its buffer: six numbers, where it is and its normal. */
const CORNERS: GPUVertexBufferLayout = {
  arrayStride: 24, // bytes a corner
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' }, // position
    { shaderLocation: 1, offset: 12, format: 'float32x3' }, // normal
  ],
}
const DEPTH: GPUDepthStencilState = {
  format: 'depth24plus',
  depthWriteEnabled: true,
  depthCompare: 'less',
}

async function start(): Promise<void> {
  // One device for the world and for the drawing.
  const device = await requestGPUDevice()
  device.addEventListener('uncapturederror', (event) => console.error(event.error.message))

  // The world: a ground, and a block of 1000 particles of 1 kg.
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })
  world.add(new Particles({ positions: block(10, 2 * RADIUS + 0.01) }))
  await world.init()
  const particles = world.particles
  if (!particles?.buffer) throw new Error('start a world with particles before drawing them')

  // The canvas draws with the same device, on textures of the format the screen likes best.
  const canvas = document.createElement('canvas')
  const scale = Math.min(window.devicePixelRatio, 2)
  canvas.width = window.innerWidth * scale
  canvas.height = window.innerHeight * scale
  canvas.style.cssText = 'display:block;width:100vw;height:100vh'
  document.body.append(canvas)
  const context = canvas.getContext('webgpu')
  if (!context) throw new Error('this canvas gives no WebGPU context')
  const format = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format })
  // The depth of every pixel drawn so far: three.js makes this texture for you.
  const depth = device.createTexture({
    size: [canvas.width, canvas.height],
    format: DEPTH.format,
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  })

  // The camera: one matrix in a small buffer every shader reads, a uniform.
  const cameraBuffer = device.createBuffer({
    size: 64, // a mat4x4f: 16 numbers of 4 bytes
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const matrix = viewProjection([5, 4, 7], [0, 1, 0], Math.PI / 4, canvas.width / canvas.height)
  device.queue.writeBuffer(cameraBuffer, 0, matrix)

  // The pipeline: the two shaders, how a mesh is laid out, what is drawn on.
  const module = device.createShaderModule({ code: SHARED + PARTICLES })
  const pipeline = device.createRenderPipeline({
    layout: 'auto', // what the shaders read is worked out from their code
    vertex: { module, entryPoint: 'vertexMain', buffers: [CORNERS] },
    fragment: { module, entryPoint: 'fragmentMain', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'back' },
    depthStencil: DEPTH,
  })
  // The buffers the shaders read: the camera's, and the world's own buffer of particles.
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: cameraBuffer } },
      { binding: 1, resource: { buffer: particles.buffer } },
    ],
  })
  const sphere = round(device, 0, 16, 8)

  // At every frame: the world moves on by the time of the frame, then one render pass draws.
  let last: number | undefined
  const frame = (now: number) => {
    // seconds since the last frame, a tenth of a second at most
    const seconds = last === undefined ? 0 : Math.min((now - last) / 1000, 0.1)
    last = now
    world.update(seconds)

    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: context.getCurrentTexture().createView(), // the canvas, at this frame
          clearValue: [0.91, 0.91, 0.91, 1],
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
      depthStencilAttachment: {
        view: depth.createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.setVertexBuffer(0, sphere.buffer)
    pass.draw(sphere.corners, particles.count) // every corner of the sphere, for each particle
    pass.end()
    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

type V3 = [number, number, number]

/**
 * The camera as one matrix, from a point of the world to the canvas: a three.js PerspectiveCamera
 * at `eye` after lookAt(target), its projectionMatrix × matrixWorldInverse. `fov` in radians, top
 * to bottom. In WebGPU the depth goes from 0, near, to 1, far.
 */
function viewProjection(eye: V3, target: V3, fov: number, aspect: number, near = 0.1, far = 100) {
  const unit = (v: V3): V3 => {
    const length = Math.hypot(...v)
    return [v[0] / length, v[1] / length, v[2] / length]
  }
  const cross = (a: V3, b: V3): V3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  // the camera's own axes: z from the target back to the eye, x to its right, y up
  const z = unit([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]])
  const x = unit(cross([0, 1, 0], z))
  const y = cross(z, x)
  const f = 1 / Math.tan(fov / 2)
  const a = far / (near - far)
  const matrix = new Float32Array(16) // column after column, as a mat4x4f is kept
  for (let c = 0; c < 4; c++) {
    // what the camera's axes see of the world's axis c; for c = 3, of where the world's origin is
    const along = c < 3 ? [x[c], y[c], z[c]] : [-dot(x, eye), -dot(y, eye), -dot(z, eye)]
    const column = [(f / aspect) * along[0], f * along[1], a * along[2], -along[2]]
    if (c === 3) column[2] += near * a
    matrix.set(column, c * 4)
  }
  return matrix
}

/**
 * A mesh on the GPU, with no indices: three corners for each triangle, counterclockwise seen from
 * outside, and six numbers for each corner, where it is and its normal.
 */
interface Mesh {
  buffer: GPUBuffer
  corners: number
}

function mesh(device: GPUDevice, data: number[]): Mesh {
  const buffer = device.createBuffer({
    size: data.length * 4,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, // read by a vertex shader, written here
  })
  device.queue.writeBuffer(buffer, 0, new Float32Array(data))
  return { buffer, corners: data.length / 6 }
}

/**
 * A ball of radius 1, as a three.js SphereGeometry(1); with `straight`, a capsule of radius 1
 * along y whose straight part is that long, as a CapsuleGeometry(1, straight).
 */
function round(device: GPUDevice, straight = 0, around = 24, rings = 12): Mesh {
  // A row of corners at each ring from the top; the ring in the middle is there twice, once for
  // each half, and the straight part is between the two.
  const corner = (row: number, i: number) => {
    const upper = row <= rings / 2
    const polar = ((upper ? row : row - 1) / rings) * Math.PI
    const angle = (i / around) * 2 * Math.PI
    const n = [
      Math.sin(polar) * Math.cos(angle),
      Math.cos(polar),
      Math.sin(polar) * Math.sin(angle),
    ]
    return [n[0], n[1] + (upper ? straight / 2 : -straight / 2), n[2], ...n]
  }
  const data: number[] = []
  for (let row = 0; row <= rings; row++) {
    for (let i = 0; i < around; i++) {
      const [a, b] = [corner(row, i), corner(row + 1, i)]
      const [c, d] = [corner(row + 1, i + 1), corner(row, i + 1)]
      data.push(...a, ...c, ...b, ...a, ...d, ...c)
    }
  }
  return mesh(device, data)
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

The program keeps the canvas the size it had at the start. When the canvas changes size, set its
`width` and `height` again, make a depth texture of that size, and write the camera's matrix with
the new `aspect`: the live example above does it at every frame, draws a ground, and turns its
camera.

## Rigid bodies

`world.bodyBuffer` holds a row of 24 numbers for each body: where it is, how it is turned, its
half sizes and its shape ([what a renderer reads](./drawing.md#rigid-bodies)). In WGSL a row is a
`struct` of six `vec4f`, and the buffer an array of them: no counting of offsets.

Each shape has a mesh and a pipeline, all with the same shader: a box of side 2, a ball of radius
1, a capsule of radius 1 and straight part 2. Every pipeline draws every row, `world.bodyCount`
copies of its mesh; the shader scales the mesh by the body's half sizes, turns it by the
quaternion and moves it to the center, and shrinks to nothing a body of another shape. The shape a
pipeline draws is a constant the pipeline is made with, an `override` in WGSL. The functions
`round` and `mesh`, and `SHARED`, `CORNERS` and `DEPTH`, are those of the program above:

```ts
import { type Hull, SHAPE_BALL, SHAPE_BOX, SHAPE_CAPSULE, type World } from 'force-gpu'

const BODIES = /* wgsl */ `
// A row of world.bodyBuffer: six vec4f, 96 bytes.
struct Body {
  center: vec4f,   // xyz where it is, in meters; w its mass
  turn: vec4f,     // a quaternion, x y z w
  velocity: vec4f,
  spin: vec4f,
  sizes: vec4f,    // xyz half its sizes, in meters
  shape: vec4f,    // x its shape: 0 a box, 1 a ball, 2 a capsule, 3 or more a hull
}
@group(0) @binding(1) var<storage, read> bodies: array<Body>;

// The shape this pipeline draws: a constant given when the pipeline is made.
override SHAPE: f32;

/** v turned by the quaternion q: v + 2 q × (q × v + w v). */
fn turned(v: vec3f, q: vec4f) -> vec3f {
  return v + 2 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

@vertex
fn vertexMain(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @builtin(instance_index) row: u32,
) -> Drawn {
  let body = bodies[row];
  let sizes = body.sizes.xyz;
  var v = position * sizes; // a box of side 2, a ball of radius 1: made the size of the body
  if (SHAPE == 2) {
    // a capsule of radius 1 and straight part 2: its straight part, from y = -1 to 1, is
    // stretched to the body's, and each end is scaled by the radius
    let radius = sizes.x;
    let straight = clamp(position.y, -1, 1);
    let along = straight * (sizes.y - radius) + (position.y - straight) * radius;
    v = vec3f(position.x * radius, along, position.z * radius);
  }
  if (SHAPE >= 3) { v = position; } // a hull's mesh is as large as the hull
  if (body.shape.x != SHAPE) { v = vec3f(0); } // a body of another shape, or a hole: nothing
  let place = body.center.xyz + turned(v, body.turn);
  // a shade of wood for each body, from its row
  let wood = vec3f(0.8, 0.56, 0.3) * (0.65 + 0.35 * fract(f32(row) * 0.618));
  return Drawn(camera.viewProjection * vec4f(place, 1), turned(normal, body.turn), wood);
}
`

/**
 * A mesh with flat faces, from triangles: each corner takes the normal of its triangle. `indices`
 * are three numbers of points for each triangle; without them, the points three by three.
 */
function flat(device: GPUDevice, points: ArrayLike<number>, indices?: ArrayLike<number>): Mesh {
  const count = indices ? indices.length : points.length / 3
  const point = (k: number): V3 => {
    const at = (indices ? indices[k] : k) * 3
    return [points[at], points[at + 1], points[at + 2]]
  }
  const data: number[] = []
  for (let k = 0; k < count; k += 3) {
    const [a, b, c] = [point(k), point(k + 1), point(k + 2)]
    const [u, v] = [b.map((value, i) => value - a[i]), c.map((value, i) => value - a[i])]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...n)
    for (const p of [a, b, c]) data.push(...p, n[0] / length, n[1] / length, n[2] / length)
  }
  return mesh(device, data)
}

/** A box of side 2, as a three.js BoxGeometry(2, 2, 2). */
function box(device: GPUDevice): Mesh {
  const points: number[] = []
  for (let axis = 0; axis < 3; axis++) {
    for (const side of [-1, 1]) {
      // the four corners of the face on this side of this axis, and its two triangles
      const face = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([u, v]) => {
        const p = [0, 0, 0]
        p[axis] = side
        p[(axis + 1) % 3] = u
        p[(axis + 2) % 3] = v
        return p
      })
      const order = side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
      for (const k of order) points.push(...face[k])
    }
  }
  return flat(device, points)
}

/**
 * The bodies of a world: what it gives back draws them in a render pass, at every frame. With
 * `hulls`, the bodies that have one of those convex hulls too.
 */
function bodiesDrawer(
  device: GPUDevice,
  world: World,
  cameraBuffer: GPUBuffer,
  format: GPUTextureFormat,
  hulls: Hull[] = [],
): (pass: GPURenderPassEncoder) => void {
  const module = device.createShaderModule({ code: SHARED + BODIES })
  // A mesh and a pipeline for each shape: the same shader, with another SHAPE.
  const shapes = [
    { shape: SHAPE_BOX, mesh: box(device) },
    { shape: SHAPE_BALL, mesh: round(device) },
    { shape: SHAPE_CAPSULE, mesh: round(device, 2) },
    // a hull is drawn as it collides, where a row says the number the world gave it
    ...hulls.map((hull) => ({
      shape: world.shapeOf(hull) ?? Number.NaN, // no body of the world has it: nothing is drawn
      mesh: flat(device, hull.positions, hull.indices),
    })),
  ].map(({ shape, mesh }) => ({
    mesh,
    pipeline: device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vertexMain', constants: { SHAPE: shape }, buffers: [CORNERS] },
      fragment: { module, entryPoint: 'fragmentMain', targets: [{ format }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: DEPTH,
    }),
  }))
  // The bind groups name the world's buffer, so they are made again when the world has another.
  let bound: GPUBuffer | undefined
  let groups: GPUBindGroup[] = []
  return (pass) => {
    if (world.bodyBuffer !== bound) {
      bound = world.bodyBuffer
      groups = shapes.map(({ pipeline }) =>
        device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: cameraBuffer } },
            { binding: 1, resource: { buffer: world.bodyBuffer } },
          ],
        }),
      )
    }
    shapes.forEach(({ mesh, pipeline }, k) => {
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, groups[k])
      pass.setVertexBuffer(0, mesh.buffer)
      pass.draw(mesh.corners, world.bodyCount) // a copy for each row
    })
  }
}
```

In the program, `const drawBodies = bodiesDrawer(device, world, cameraBuffer, format)` after
`world.init()`, and `drawBodies(pass)` before `pass.end()`.

The normals are turned by the quaternion alone. That is right here because a box's normals lie
along its axes, and a ball and the ends of a capsule are scaled the same in every direction.

### Hulls and bodies of several parts

A [convex hull](./shape-hull.md#drawing) gives its own triangles, `hull.positions` and
`hull.indices`, already as large as it is: `flat` makes the mesh, and `bodiesDrawer` takes the
hulls as its last argument, after a body with each was added to the world. The live example draws
its cones so.

A [body of several parts](./shape-compound.md#drawing) would be one mesh with all its parts: for
each of `compound.parts`, the triangles of its shape, as large as the part, turned by `part.turn`
and moved to `part.position`. Its number is below 0, so the shader's `SHAPE >= 3` would become
`SHAPE >= 3 || SHAPE < 0`. This page did not run it.

## Ropes and cloths

These are recipes, not part of the package: copy them, and change them.

**A cloth as a surface.** A cloth needs no vertex buffer at all. Vertex `i` of a grid of
`columns − 1` × `rows − 1` squares is particle `i` of the cloth ([Cloth](./api-cloth.md)), so the
vertex shader takes the number of the vertex, as `gl_VertexID`, and finds where that particle is
through the register. Only the triangles are given, as an index buffer:

```ts
import type { Cloth, World } from 'force-gpu'

/** A cloth of the world as a surface: what it gives back draws it in a render pass. */
function clothDrawer(
  device: GPUDevice,
  world: World,
  cloth: Cloth,
  cameraBuffer: GPUBuffer,
  format: GPUTextureFormat,
): (pass: GPURenderPassEncoder) => void {
  const particles = world.particles
  if (!particles?.buffer || !particles.registerBuffer) throw new Error('start the world first')
  const module = device.createShaderModule({
    code: /* wgsl */ `
struct Camera { viewProjection: mat4x4f }
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage, read> centers: array<vec4f>; // world.particles.buffer
@group(0) @binding(2) var<storage, read> rows: array<u32>;      // world.particles.registerBuffer

struct Drawn { @builtin(position) position: vec4f, @location(0) place: vec3f }

@vertex
fn vertexMain(@builtin(vertex_index) i: u32) -> Drawn { // as gl_VertexID: no mesh is read
  let row = rows[${cloth.first} + i]; // its name, then its row now
  let place = centers[row].xyz;
  return Drawn(camera.viewProjection * vec4f(place, 1), place);
}

@fragment
fn fragmentMain(drawn: Drawn) -> @location(0) vec4f {
  // flat shading: the normal of the triangle, from how the place changes from a pixel to the next
  let n = normalize(cross(dpdx(drawn.place), dpdy(drawn.place)));
  let sun = abs(dot(n, normalize(vec3f(3, 10, 5)))); // both sides take the light
  return vec4f(vec3f(0.31, 0.64, 1) * (0.45 + 0.55 * sun), 1);
}
`,
  })
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertexMain' }, // no vertex buffer
    fragment: { module, entryPoint: 'fragmentMain', targets: [{ format }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' }, // seen from both sides
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
  })
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: cameraBuffer } },
      { binding: 1, resource: { buffer: particles.buffer } },
      { binding: 2, resource: { buffer: particles.registerBuffer } },
    ],
  })
  // The triangles of the grid, as a three.js PlaneGeometry has them: two for each square.
  const { columns, rows } = cloth
  const triangles: number[] = []
  for (let b = 0; b < rows - 1; b++) {
    for (let a = 0; a < columns - 1; a++) {
      const i = a + b * columns
      triangles.push(i, i + columns, i + 1, i + columns, i + columns + 1, i + 1)
    }
  }
  const indices = device.createBuffer({
    size: triangles.length * 4,
    usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
  })
  device.queue.writeBuffer(indices, 0, new Uint32Array(triangles))
  return (pass) => {
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.setIndexBuffer(indices, 'uint32')
    pass.drawIndexed(triangles.length)
  }
}
```

`register` is a word WGSL keeps for itself, so the register is named `rows` here.

**A rope as a line.** The same, with three changes: `rope.first` in place of `cloth.first`,
`topology: 'line-strip'`, and no index buffer, `pass.draw(rope.count)`. Vertex `i` is name
`rope.first + i`. Its fragment shader gives one color, since a line has no normal. A line is one
pixel wide in WebGPU, whatever the device: for a rope with a thickness, a tube, the way the demos
draw it is in [the three.js page](./render-threejs.md#ropes-and-cloths).

## When the world starts again

A bind group names a buffer, not the world: when the world makes new buffers
([when a buffer is replaced](./drawing.md#when-a-buffer-is-replaced)), the bind groups that name
the old ones are made again. The pipelines and the meshes stay.

- Before `world.clear()` or `world.destroy()`, stop drawing with the bind groups that name the
  particles' buffers: `clear` destroys them, and a frame that uses a destroyed buffer is refused
  whole. The canvas turns black, and the device says `Buffer used in submit while destroyed`.
- After `await world.init()`, make those bind groups again, and the bodies' if `world.bodyBuffer`
  is not the buffer they name, as `bodiesDrawer` checks at every frame.
- One device has one queue, and the GPU runs what it is sent in that order: the steps that
  `world.update` sends run before the render pass that follows reads the buffers. There is nothing
  to wait for.
