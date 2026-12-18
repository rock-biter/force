// Drawn with vgpu: a block of particles and a few crates, balls and capsules fall on a ground, and
// vgpu 0.6.0 draws them straight from the world's GPU buffers, on the world's device. The example of
// the page "vgpu" (docs/manual/render-vgpu.md). No three.js here.

import { prepareShader } from '@vgpu/wgsl/prepare'
import {
  Body,
  Ground,
  Particles,
  requestGPUDevice,
  SHAPE_BALL,
  SHAPE_BOX,
  SHAPE_CAPSULE,
  World,
} from 'force-gpu'
import { Pane } from 'tweakpane'
import {
  clock,
  type Draw,
  draw,
  frameLoop,
  type Gpu,
  geometry,
  initFromDevice,
  surface,
} from 'vgpu'
import {
  box,
  capsule,
  dolly,
  orbit,
  orbitRig,
  perspective,
  plane,
  rigPose,
  type SceneGeometry,
  sphere,
  viewMatrices,
} from 'vgpu/scene'
import { seeded } from '../../../kit/random.js'
import { oneAtATime } from '../../../kit/serial.js'

const RADIUS = 0.1 // meters, of a particle
const DENSITY = 400 // kg/m³, about a light wood
const settings = { particles: 1000, bodies: 12 }

// What every shader here starts with: the camera, one matrix, filled by its name with `set`.
const CAMERA = /* wgsl */ `
struct Camera { viewProjection: mat4x4f }
@group(0) @binding(0) var<uniform> camera: Camera;
`

// The light of every shader here: a sun, and some light from everywhere.
const LIGHT = /* wgsl */ `
fn lit(color: vec3f, normal: vec3f) -> vec4f {
  let sun = max(dot(normalize(normal), normalize(vec3f(3, 10, 5))), 0);
  return vec4f(color * (0.3 + 0.7 * sun), 1);
}
`

// A sphere for each particle: each copy is moved to the center of its particle, read from the
// world's buffer by the number of the copy.
const particlesShader = prepareShader(/* wgsl */ `${CAMERA}${LIGHT}
@group(0) @binding(1) var<storage, read> centers: array<vec4f>; // world.particles.buffer

struct Out { @builtin(position) position: vec4f, @location(0) normal: vec3f }

@vertex fn vs_main(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @builtin(instance_index) i: u32,
) -> Out {
  var out: Out;
  out.position = camera.viewProjection * vec4f(position + centers[i].xyz, 1);
  out.normal = normal;
  return out;
}

@fragment fn fs_main(@location(0) normal: vec3f) -> @location(0) vec4f {
  return lit(vec3f(0.31, 0.64, 1), normal);
}
`)

/**
 * The shader of the bodies of one shape, 0 a box, 1 a ball, 2 a capsule: the shape is a constant
 * written into it, and a body of another shape is scaled to nothing.
 */
const bodiesShader = (shape: number) =>
  prepareShader(/* wgsl */ `${CAMERA}${LIGHT}
const SHAPE: f32 = ${shape}; // the shape this draw is for

struct Body { // a row of world.bodyBuffer: 24 numbers, 96 bytes
  center: vec3f, mass: f32,
  turn: vec4f, // a quaternion, x y z w
  velocity: vec4f,
  spin: vec4f,
  half: vec3f, asleep: f32,
  shape: f32, unused: f32, kinematic: f32, gravityScale: f32,
}
@group(0) @binding(1) var<storage, read> bodies: array<Body>;

struct Out { @builtin(position) position: vec4f, @location(0) normal: vec3f, @location(1) shade: f32 }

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
  out.position = camera.viewProjection * vec4f(turned(body.turn, v) + body.center, 1);
  out.normal = turned(body.turn, normal);
  out.shade = 0.85 + 0.15 * fract(f32(i) * 0.618); // a shade of wood for each body
  return out;
}

@fragment fn fs_main(@location(0) normal: vec3f, @location(1) shade: f32) -> @location(0) vec4f {
  return lit(vec3f(0.78, 0.58, 0.35) * shade, normal);
}
`)

// The ground: a plane with squares of 1 m.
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

/**
 * A block of particles 2 m up, a hair apart: x, y, z and 1 / mass for each, all of 1 kg. Each is
 * moved by up to 5 mm, so that the columns do not stand balanced on each other.
 */
function block(count: number): Float32Array {
  const random = seeded(1) // the same block at every start
  const jitter = () => (random() - 0.5) * 0.01
  const side = Math.ceil(Math.cbrt(count))
  const gap = 2 * RADIUS + 0.01
  const positions = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const x = ((i % side) - (side - 1) / 2) * gap + jitter()
    const y = 2 + Math.floor(i / (side * side)) * gap
    const z = ((Math.floor(i / side) % side) - (side - 1) / 2) * gap + jitter()
    positions.set([x, y, z, 1], i * 4)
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

async function start(): Promise<void> {
  // One GPU device for the world and for vgpu: vgpu draws from the world's buffers.
  const device = await requestGPUDevice()
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })

  const build = async () => {
    world.clear()
    world.add(new Particles({ positions: block(settings.particles) }))
    const random = seeded(5) // the same bodies at every start
    for (let i = 0; i < settings.bodies; i++) {
      const size = 0.15 + random() * 0.15 // half a side, or a radius, in meters
      world.add(
        new Body({
          shape:
            i % 3 === 0
              ? { box: [2 * size, 2 * size, 3 * size] }
              : i % 3 === 1
                ? { ball: size }
                : { capsule: [size, 3 * size] },
          position: [(random() - 0.5) * 2, 5 + i * 0.7, (random() - 0.5) * 2],
          turn: [random() - 0.5, random() - 0.5, random() - 0.5, 1],
          density: DENSITY,
        }),
      )
    }
    await world.init()
  }
  await build()

  // vgpu, on the device it is given: it never destroys a device it did not make.
  const gpu = await initFromDevice(device)
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'width: 100vw; height: 100vh; touch-action: none'
  document.body.append(canvas)
  // the canvas as a place to draw, with a depth buffer and smoothed edges
  const screen = surface(gpu, canvas, {
    depth: true,
    msaa: true,
    dpr: [1, 2],
    clearColor: [0.91, 0.91, 0.91, 1],
  })

  const spheres = draw(gpu, {
    shader: particlesShader,
    geometry: geometry(gpu, sphere({ radius: RADIUS, widthSegments: 16, heightSegments: 8 })),
    cull: 'back',
  })
  const bodies = bodyDraws(gpu, world)
  const ground = draw(gpu, {
    shader: groundShader,
    geometry: geometry(gpu, plane({ width: 20, height: 20 })),
  })

  // What reads the world's buffers is told which they are now: at the start, and after every init.
  let drawing = false
  const read = () => {
    spheres.set({ centers: world.particles?.buffer })
    for (const body of bodies) body.set({ bodies: world.bodyBuffer })
    drawing = true
  }
  read()

  // The camera: it turns around a point 1 m up, 10 m away. Drag to turn it, the wheel to come near.
  const rig = orbitRig({ target: [0, 1, 0], yaw: 0.6, pitch: 0.4, distance: 10 })
  const pose = { position: new Float32Array(3), quaternion: new Float32Array(4) }
  const camera = { view: new Float32Array(16), viewProjection: new Float32Array(16) }
  const projection = new Float32Array(16)
  const look = () => {
    const aspect = canvas.clientWidth / canvas.clientHeight
    perspective({ fov: 45, near: 0.1, far: 100 }, aspect, projection) // fov in degrees
    viewMatrices(rigPose(rig, pose), projection, camera)
    for (const thing of [spheres, ground, ...bodies]) {
      thing.set({ camera: { viewProjection: camera.viewProjection } }) // copied now: set again after a change
    }
  }
  screen.onResize(look) // now, and whenever the canvas changes size
  canvas.addEventListener('pointermove', (event) => {
    if (event.buttons === 0) return
    orbit(rig, -event.movementX * 0.005, event.movementY * 0.005, { minPitch: 0.05 })
    look()
  })
  canvas.addEventListener(
    'wheel',
    (event) => {
      dolly(rig, Math.exp(event.deltaY * 0.001), { minDistance: 2, maxDistance: 40 })
      look()
    },
    { passive: true },
  )

  // Between clear and the end of init the particles have no buffer: nothing is drawn meanwhile.
  const restart = oneAtATime(async () => {
    drawing = false
    await build()
    read()
  }, showError)

  const pane = new Pane({ title: 'Drawn with vgpu', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 100, max: 20000, step: 100 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane
    .addBinding(settings, 'bodies', { label: 'bodies', min: 3, max: 60, step: 3 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane.addButton({ title: 'drop again' }).on('click', restart)

  // At every frame: the world moves on by the time of the frame, then vgpu draws. The steps of
  // the world are sent to the GPU inside `update`, the frame of vgpu when this function returns:
  // the draws read what the steps wrote.
  const time = clock(gpu)
  frameLoop(gpu, (frame) => {
    if (!drawing) return
    world.update(Math.min(time.deltaTime, 0.1)) // seconds, a tenth of a second at most
    frame.pass(screen, (pass) => {
      pass.draw(ground)
      pass.draw(spheres, { instances: world.particles?.count })
      for (const body of bodies) pass.draw(body, { instances: world.bodyCount })
    })
  })
}

start().catch(showError)
