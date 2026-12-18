// What FORCE simulates, drawn with TypeGPU: a block of particles, and boxes, balls, capsules and
// cones fall on a ground, and TypeGPU's render pipelines, on the world's own device, draw them
// straight from the world's buffers. The shaders are TypeScript, marked 'use gpu'. The example of
// the page "TypeGPU" (docs/manual/render-typegpu.md), whose code this is, with a ground, a camera
// that turns and a canvas that changes size. A click drops everything again.

import {
  Body,
  Ground,
  Hull,
  Particles,
  requestGPUDevice,
  SHAPE_BALL,
  SHAPE_BOX,
  SHAPE_CAPSULE,
  World,
} from 'force-gpu'
import { d, std, type TgpuRoot, tgpu } from 'typegpu'

const RADIUS = 0.1 // meters, of a particle

// A row of world.bodyBuffer as a schema of TypeGPU: the fields of BODY_WGSL, in its order.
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

// What the shaders read, by name. Each list has no length: the world's buffers are as long as
// the world needs.
const scene = tgpu.bindGroupLayout({ camera: { uniform: d.mat4x4f } })
const ofParticles = tgpu.bindGroupLayout({ centers: { storage: d.arrayOf(d.vec4f) } })
const ofBodies = tgpu.bindGroupLayout({ bodies: { storage: d.arrayOf(BodyRow) } })

// A corner of a mesh: where it is and its normal. TypeGPU works out how they lie in the buffer.
const Corner = d.struct({ position: d.vec3f, normal: d.vec3f })
const corners = tgpu.vertexLayout(d.arrayOf(Corner))

const DEPTH = { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' } as const

/** The color of a pixel: a sun, and more light from above than from below. */
const lit = (normal: d.v3f, color: d.v3f) => {
  'use gpu'
  const n = std.normalize(normal)
  const sun = std.max(std.dot(n, std.normalize(d.vec3f(3, 10, 5))), 0)
  const sky = 0.5 + 0.5 * n.y
  return d.vec4f(color.mul(0.3 + 0.25 * sky + 0.55 * sun), 1)
}

/** v turned by the quaternion q: v + 2 q × (q × v + w v). */
const turned = (v: d.v3f, q: d.v4f) => {
  'use gpu'
  return v.add(std.cross(q.xyz, std.cross(q.xyz, v).add(v.mul(q.w))).mul(2))
}

/** A sphere for each particle: copy i is moved to the center in row i of the world's buffer. */
function particlesPipeline(root: TgpuRoot) {
  return root.createRenderPipeline({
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
}

/**
 * The bodies of one shape: a copy of its mesh for each row of the world's buffer. `shape` is a
 * number of JavaScript, written into the shader when TypeGPU makes it: each shape has a pipeline
 * of its own, with only the lines that shape needs.
 */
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
      // a shade of wood for each body, from its row
      const shade = 0.65 + 0.35 * std.fract(d.f32($instanceIndex) * 0.618)
      const wood = d.vec3f(0.8, 0.56, 0.3).mul(shade)
      return {
        $position: scene.$.camera.mul(d.vec4f(place, 1)),
        normal: turned(normal, body.turn),
        color: wood,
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

/** The ground: a square of 10 m with a line at every meter, with no mesh at all. */
function groundPipeline(root: TgpuRoot) {
  return root.createRenderPipeline({
    vertex: ({ $vertexIndex }) => {
      'use gpu'
      const square = [
        d.vec2f(-5, -5),
        d.vec2f(5, -5),
        d.vec2f(5, 5),
        d.vec2f(-5, -5),
        d.vec2f(5, 5),
        d.vec2f(-5, 5),
      ]
      const place = square[$vertexIndex]
      return { $position: scene.$.camera.mul(d.vec4f(place.x, 0, place.y, 1)), place }
    },
    fragment: ({ place }) => {
      'use gpu'
      // how far this pixel is from the nearest line, in pixels
      const away = std.abs(std.fract(place.add(0.5)).sub(0.5)).div(std.fwidth(place))
      const line = 1 - std.min(std.min(away.x, away.y), 1)
      return d.vec4f(std.mix(d.vec3f(0.86), d.vec3f(0.55), line), 1)
    },
    depthStencil: DEPTH,
  })
}

async function start(): Promise<void> {
  // One device for the world and for TypeGPU: a root is TypeGPU's wrapper of a device.
  const device = await requestGPUDevice()
  // WebGPU says what is wrong with a shader or a pipeline in an event of the device, not with an
  // exception: without this, a mistake is a blank canvas.
  device.addEventListener('uncapturederror', (event) => showError(event.error.message))
  const root = tgpu.initFromDevice({ device })

  // The world: a ground, a block of 1000 particles of 1 kg, and 16 bodies of four shapes.
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })
  // a cone of 12 sides, 30 cm of radius and 60 cm tall: the hull of its tip and its base
  const cone = new Hull([
    [0, 0.6, 0],
    ...Array.from({ length: 12 }, (_, i): V3 => {
      const angle = (i / 12) * 2 * Math.PI
      return [0.3 * Math.cos(angle), 0, 0.3 * Math.sin(angle)]
    }),
  ])
  const build = async () => {
    world.clear()
    world.add(new Particles({ positions: block(10, 2 * RADIUS + 0.01) }))
    for (let i = 0; i < 16; i++) {
      const shape = [
        { box: [0.5, 0.3, 0.7] as V3 },
        { ball: 0.3 },
        { capsule: [0.15, 0.5] as [number, number] },
        { hull: cone },
      ][i % 4]
      world.add(
        new Body({
          shape,
          position: [Math.sin(i * 2.4) * 1.5, 3.5 + i * 0.6, Math.cos(i * 2.4) * 1.5],
          turn: [Math.sin(i), Math.cos(i * 1.7), Math.sin(i * 2.3), 1],
          density: 400, // kg/m³, about a light wood
        }),
      )
    }
    await world.init()
  }
  await build()

  // The canvas draws with the same device.
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'width:100vw;height:100vh'
  document.body.append(canvas)
  const context = root.configureContext({ canvas })

  // The camera: one matrix in a small buffer of TypeGPU, and the bind group that names it.
  const camera = root.createBuffer(d.mat4x4f).$usage('uniform')
  const sceneGroup = root.createBindGroup(scene, { camera })

  /** A mesh on the GPU, from its corners, three for each triangle. */
  const mesh = (data: CornerData[]) => ({
    buffer: root.createBuffer(d.arrayOf(Corner, data.length), data).$usage('vertex'),
    corners: data.length,
  })

  // A pipeline, made once, with its mesh and the camera: what never changes.
  const ground = groundPipeline(root).with(sceneGroup)
  const sphere = mesh(round(0, 16, 8))
  const spheres = particlesPipeline(root).with(corners, sphere.buffer).with(sceneGroup)
  // a hull is drawn as it collides, where a row says the number the world gave it
  const coneShape = world.shapeOf(cone)
  const shapes = [
    { shape: SHAPE_BOX, mesh: mesh(box()) },
    { shape: SHAPE_BALL, mesh: mesh(round()) },
    { shape: SHAPE_CAPSULE, mesh: mesh(round(2)) },
    ...(coneShape === undefined
      ? []
      : [{ shape: coneShape, mesh: mesh(flat(cone.positions, cone.indices)) }]),
  ].map(({ shape, mesh }) => ({
    count: mesh.corners,
    pipeline: bodiesPipeline(root, shape).with(corners, mesh.buffer).with(sceneGroup),
  }))

  // The bind groups that name the world's buffers, as they are: made again when the world has
  // others, after an init.
  let centers = world.particles?.buffer
  if (!centers) throw new Error('start a world with particles before drawing them')
  let bodies = world.bodyBuffer
  let particlesGroup = root.createBindGroup(ofParticles, { centers })
  let bodiesGroup = root.createBindGroup(ofBodies, { bodies })

  // A click drops everything again: while the world starts, it is not stepped and nothing is
  // drawn, since `clear` destroys the buffers of the particles.
  let ready = true
  canvas.addEventListener('click', () => {
    if (!ready) return
    ready = false
    build()
      .then(() => {
        ready = true
      })
      .catch(showError)
  })

  // A depth texture as large as the canvas, made again when the canvas changes size.
  const depthOf = (width: number, height: number) =>
    root.createTexture({ size: [width, height], format: DEPTH.format }).$usage('render')
  let depth = depthOf(1, 1)
  let last: number | undefined
  const frame = (now: number) => {
    const particles = world.particles
    if (!ready || !particles?.buffer) return
    // seconds since the last frame, a tenth of a second at most
    const seconds = last === undefined ? 0 : Math.min((now - last) / 1000, 0.1)
    last = now
    world.update(seconds)

    // The canvas as large as it is shown, in pixels.
    const scale = Math.min(window.devicePixelRatio, 2)
    const width = Math.max(1, Math.round(canvas.clientWidth * scale))
    const height = Math.max(1, Math.round(canvas.clientHeight * scale))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
      depth.destroy()
      depth = depthOf(width, height)
    }

    // The camera goes slowly around the scene.
    const angle = now / 8000
    const eye: V3 = [9 * Math.sin(angle), 5, 9 * Math.cos(angle)]
    camera.write(viewProjection(eye, [0, 1, 0], Math.PI / 4, width / height))

    if (particles.buffer !== centers) {
      centers = particles.buffer
      particlesGroup = root.createBindGroup(ofParticles, { centers })
    }
    if (world.bodyBuffer !== bodies) {
      bodies = world.bodyBuffer
      bodiesGroup = root.createBindGroup(ofBodies, { bodies })
    }

    // One render pass: clear the canvas and the depth, then a draw for each kind of thing.
    const encoder = root.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: { view: context, clearValue: [0.91, 0.91, 0.91, 1] },
      depthStencilAttachment: { view: depth },
    })
    ground.with(pass).draw(6) // two triangles
    // every corner of the sphere, for each particle
    spheres.with(particlesGroup).with(pass).draw(sphere.corners, particles.count)
    for (const { pipeline, count } of shapes) {
      pipeline.with(bodiesGroup).with(pass).draw(count, world.bodyCount) // a copy for each row
    }
    pass.end()
    encoder.submit()
  }
  const loop = (now: number) => {
    try {
      frame(now)
      requestAnimationFrame(loop)
    } catch (error) {
      showError(error) // a shader TypeGPU could not make says so at its first draw
    }
  }
  requestAnimationFrame(loop)
}

type V3 = [number, number, number]
/** A corner as TypeGPU takes it: plain arrays, laid out in the buffer by the schema. */
type CornerData = { position: V3; normal: V3 }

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
 * A mesh with flat faces, from triangles, counterclockwise seen from outside: each corner takes
 * the normal of its triangle. `indices` are three numbers of points for each triangle; without
 * them, the points three by three.
 */
function flat(points: ArrayLike<number>, indices?: ArrayLike<number>): CornerData[] {
  const count = indices ? indices.length : points.length / 3
  const point = (k: number): V3 => {
    const at = (indices ? indices[k] : k) * 3
    return [points[at], points[at + 1], points[at + 2]]
  }
  const data: CornerData[] = []
  for (let k = 0; k < count; k += 3) {
    const [a, b, c] = [point(k), point(k + 1), point(k + 2)]
    const [u, v] = [b.map((value, i) => value - a[i]), c.map((value, i) => value - a[i])]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...n)
    const normal: V3 = [n[0] / length, n[1] / length, n[2] / length]
    for (const position of [a, b, c]) data.push({ position, normal })
  }
  return data
}

/** A box of side 2, as a three.js BoxGeometry(2, 2, 2). */
function box(): CornerData[] {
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
  return flat(points)
}

/**
 * A ball of radius 1, as a three.js SphereGeometry(1); with `straight`, a capsule of radius 1
 * along y whose straight part is that long, as a CapsuleGeometry(1, straight).
 */
function round(straight = 0, around = 24, rings = 12): CornerData[] {
  // A row of corners at each ring from the top; the ring in the middle is there twice, once for
  // each half, and the straight part is between the two.
  const corner = (row: number, i: number): CornerData => {
    const upper = row <= rings / 2
    const polar = ((upper ? row : row - 1) / rings) * Math.PI
    const angle = (i / around) * 2 * Math.PI
    const n: V3 = [
      Math.sin(polar) * Math.cos(angle),
      Math.cos(polar),
      Math.sin(polar) * Math.sin(angle),
    ]
    return { position: [n[0], n[1] + (upper ? straight / 2 : -straight / 2), n[2]], normal: n }
  }
  const data: CornerData[] = []
  for (let row = 0; row <= rings; row++) {
    for (let i = 0; i < around; i++) {
      const [a, b] = [corner(row, i), corner(row + 1, i)]
      const [c, e] = [corner(row + 1, i + 1), corner(row, i + 1)]
      data.push(a, c, b, a, e, c)
    }
  }
  return data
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

/** Writes an error on the page, where it cannot be missed. */
function showError(error: unknown): void {
  const output = document.createElement('pre')
  output.textContent = `FAILED: ${error}`
  output.style.cssText = 'position:fixed;top:24px;left:0;margin:16px;color:#b00020'
  document.body.append(output)
}

start().catch(showError)
