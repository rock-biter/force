// A ground that gives way: soft as snow, it sinks under what presses it and comes back slowly.
// Rigid balls, crates and capsules roll down a slope and leave their tracks, and the ball under
// the pointer digs.
//
// The engine knows nothing of soft grounds. The ground is written, before every step, by a
// compute shader of this page: `ground.compute` calls us with an encoder and the textures of
// the ground, and we add our pass. It reads three things: the heights of one step ago
// (`previous`), the heights the ground was made with (`base`), and the buffer where the world
// keeps its rigid bodies, `world.bodyBuffer`. And it writes the heights. Plain WebGPU, on the
// device of the world: a pipeline, a uniform, a bind group.
//
// For each point of the ground, the shader asks of each body: is it over this point, and does its
// underside reach the ground here? Then the ground goes down a little, more under the middle of
// the body than at its rim, and never deeper than so far under where it rests. And everywhere it
// comes back toward where it rests, a share at each step.
//
// What is under a body that the ground lowers is carried down with it, as on a lift: the engine
// reads how far the ground went from `previous` to the heights (decision 110).
//
// Made with the engine's `World`, as someone who installs force-gpu would write it. What is not
// physics (the three.js scene, the ball under the pointer, the test with no screen) is in ../kit.

import {
  Body,
  type BodyShape,
  Ground,
  type GroundStep,
  requestGPUDevice,
  Wall,
  World,
} from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { drawGround } from '../kit/ground-view.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const SIZE = 24 // meters: how wide the ground is, along x and along z
const POINTS = 129 // heights along each side: a square of the grid is under 19 cm wide
const SLOPE = 0.2 // how much the ground falls for each meter along x: 11 degrees
const DENSITY = 500 // kg/m³, of the rigid bodies
const settings = {
  bodies: 24, // rigid balls, crates and capsules
  press: 0.3, // meters a second: how fast the ground gives way under the middle of a body
  depth: 0.25, // meters: how far under where it rests the ground can go
  heal: 0.05, // the share of the way back the ground covers in a second
}

/**
 * The pass that writes the ground. The struct Body is the row of a rigid body as the engine
 * keeps it: 96 bytes, as the manual says (Reading on the CPU). A point of the ground is lowered
 * under each body whose underside reaches it; a ball is a sphere, a capsule a sphere that slides
 * along its core, a box is taken for the cylinder around it, with a flat underside.
 */
const SOFT = /* wgsl */ `
struct Body {
  position: vec3f, mass: f32,
  turn: vec4f,
  velocity: vec3f, fall: f32,
  spin: vec3f, moved: f32,
  half: vec3f, asleep: f32,
  shape: f32, row: f32, kinematic: f32, gravityScale: f32,
}
struct Soft {
  origin: vec2f, // x and z of the first height, in meters
  cell: vec2f,   // meters between two heights
  count: u32,    // how many bodies the buffer holds
  step: f32,     // seconds a step lasts
  press: f32,
  depth: f32,
  heal: f32,
}
@group(0) @binding(0) var<uniform> soft: Soft;
@group(0) @binding(1) var before: texture_2d<f32>;
@group(0) @binding(2) var rest: texture_2d<f32>;
@group(0) @binding(3) var written: texture_storage_2d<r32float, write>;
@group(0) @binding(4) var<storage, read> bodies: array<Body>;

/** The vector v turned by the quaternion q. */
fn turned(q: vec4f, v: vec3f) -> vec3f {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

// How high the underside of a body is over a place, and how near its middle the place is, from 1
// at the middle to 0 at its rim: (height of the underside, nearness). A nearness of 0: not over it.
fn underside(body: Body, place: vec2f) -> vec2f {
  var middle = body.position;
  var radius = length(body.half.xz);
  var low = body.half.y;
  var round = false;
  if (body.shape == 1.0) {
    radius = body.half.x;
    round = true;
  } else if (body.shape == 2.0) {
    // a capsule: the point of its core nearest to the place, and a radius around it
    radius = body.half.x;
    let axis = turned(body.turn, vec3f(0.0, body.half.y - radius, 0.0));
    let flat = dot(axis.xz, axis.xz);
    var along = 0.0;
    if (flat > 0.000001) {
      along = clamp(dot(place - body.position.xz, axis.xz) / flat, -1.0, 1.0);
    }
    middle = body.position + axis * along;
    round = true;
  } else {
    // a box: as tall as it stands now, however it is turned
    let x = turned(body.turn, vec3f(1.0, 0.0, 0.0));
    let y = turned(body.turn, vec3f(0.0, 1.0, 0.0));
    let z = turned(body.turn, vec3f(0.0, 0.0, 1.0));
    low = abs(x.y) * body.half.x + abs(y.y) * body.half.y + abs(z.y) * body.half.z;
  }
  let far = distance(place, middle.xz);
  if (far >= radius) {
    return vec2f(0.0);
  }
  if (round) {
    // the lower half of a sphere: lowest under its middle, and up to its middle at its rim
    low = sqrt(radius * radius - far * far);
  }
  return vec2f(middle.y - low, 1.0 - far / radius);
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(before);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  let at = vec2i(id.xy);
  let place = soft.origin + vec2f(id.xy) * soft.cell;
  let resting = textureLoad(rest, at, 0).r;
  var high = textureLoad(before, at, 0).r;
  for (var k = 0u; k < soft.count; k++) {
    let under = underside(bodies[k], place);
    // a body whose underside is at the ground here, or in it, presses it
    if (under.y > 0.0 && under.x < high + 0.03) {
      high -= soft.press * soft.step * under.y;
    }
  }
  // no deeper than so far under where it rests, and a little of the way back to there
  high = max(high, resting - soft.depth);
  high += (resting - high) * min(soft.heal * soft.step, 1.0);
  textureStore(written, at, vec4f(high, 0.0, 0.0, 0.0));
}
`

/** The ground at rest: a slope that falls along x, and a rim all around. */
function slope(): Float32Array {
  const heights = new Float32Array(POINTS * POINTS)
  for (let row = 0; row < POINTS; row++) {
    for (let column = 0; column < POINTS; column++) {
      const x = -SIZE / 2 + (column * SIZE) / (POINTS - 1)
      const z = -SIZE / 2 + (row * SIZE) / (POINTS - 1)
      const edge = Math.max(Math.abs(x), Math.abs(z)) / (SIZE / 2)
      heights[column + row * POINTS] = 2.5 - x * SLOPE + 6 * Math.max(edge - 0.9, 0)
    }
  }
  return heights
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  let hand: Hand | undefined
  const resting = slope()
  const ground = new Ground({ heights: resting, rows: POINTS, columns: POINTS, size: [SIZE, SIZE] })
  const world = new World({ device, ground, rolling: 0.01 })

  // Our pass: its pipeline, its uniform, and a bind group made again whenever the ground gives
  // us other textures, or the world another buffer of bodies.
  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code: SOFT }) },
  })
  const uniform = device.createBuffer({
    size: 48,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  let group: GPUBindGroup | undefined
  let boundTo: { heights: GPUTexture; bodies: GPUBuffer } | undefined
  ground.compute((encoder: GPUCommandEncoder, at: GroundStep) => {
    const values = new ArrayBuffer(48)
    new Float32Array(values, 0, 4).set([...at.origin, ...at.cell])
    new Uint32Array(values, 16, 1).set([world.bodyCount])
    new Float32Array(values, 20, 4).set([at.step, settings.press, settings.depth, settings.heal])
    device.queue.writeBuffer(uniform, 0, values)
    const bodies = world.bodyBuffer
    if (boundTo?.heights !== at.heights || boundTo.bodies !== bodies) {
      boundTo = { heights: at.heights, bodies }
      group = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uniform } },
          { binding: 1, resource: at.previous.createView() },
          { binding: 2, resource: at.base.createView() },
          { binding: 3, resource: at.heights.createView() },
          { binding: 4, resource: { buffer: bodies } },
        ],
      })
    }
    const pass = encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, group as GPUBindGroup)
    pass.dispatchWorkgroups(Math.ceil(at.columns / 8), Math.ceil(at.rows / 8))
    pass.end()
  })

  /** The scene: four walls at the rim, and bodies in rows at the top of the slope. */
  const build = async () => {
    world.clear()
    // the ground as it rests: what was pressed before is smooth again
    ground.update({ heights: resting })
    const half = SIZE / 2
    world.add(
      new Wall({ normal: [1, 0, 0], constant: half }),
      new Wall({ normal: [-1, 0, 0], constant: half }),
      new Wall({ normal: [0, 0, 1], constant: half }),
      new Wall({ normal: [0, 0, -1], constant: half }),
    )
    const random = seeded(3)
    const across = 8 // bodies in a row, across the slope
    for (let k = 0; k < settings.bodies; k++) {
      const x = -9 + Math.floor(k / across) * 1.6
      const z = ((k % across) - (across - 1) / 2) * 2.4 + (random() - 0.5) * 0.6
      const shape: BodyShape =
        k % 3 === 0
          ? { ball: 0.3 + random() * 0.25 }
          : k % 3 === 1
            ? { capsule: [0.25 + random() * 0.1, 0.5 + random() * 0.5] }
            : { box: [0.6 + random() * 0.4, 0.5 + random() * 0.3, 0.6 + random() * 0.4] }
      world.add(
        new Body({
          shape,
          position: [x, (ground.heightAt(x, z) ?? 3) + 1.2 + random(), z],
          // a capsule lying across the slope rolls down it
          turn: k % 3 === 1 ? [Math.SQRT1_2, 0, 0, Math.SQRT1_2] : [0, 0, 0, 1],
          velocity: [1.5, 0, 0],
          density: DENSITY,
        }),
      )
    }
    hand?.join(world)
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  // the ball under the pointer keeps its center on the ground, so half of it is in it: it digs
  const ball = makeHand(stage, 0.8, undefined, { on: (x, z) => ground.heightAt(x, z) })
  hand = ball
  stage.look([0, 2, 0], [-13, 12, 16])
  const drawn = drawGround(stage, ground, { rest: resting, deep: 0.12 })
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  const again = oneAtATime(build, showError)
  await again() // again, with the hand

  const pane = new Pane({ title: 'A ground that gives way', expanded: window.innerWidth >= 600 })
  pane.addBinding(settings, 'press', { label: 'gives way (m/s)', min: 0, max: 2, step: 0.05 })
  pane.addBinding(settings, 'depth', { label: 'depth (m)', min: 0, max: 0.8, step: 0.05 })
  pane.addBinding(settings, 'heal', { label: 'comes back', min: 0, max: 1, step: 0.01 })
  pane
    .addBinding(settings, 'bodies', { label: 'rigid bodies', min: 0, max: 96, step: 8 })
    .on('change', (event) => {
      if (event.last) again()
    })
  pane.addButton({ title: 'restart' }).on('click', again)

  let reading = false
  stage.start((seconds) => {
    ball.move(seconds)
    // the heights our pass wrote, brought back from the GPU: for the drawing and for the hand
    if (!reading) {
      reading = true
      ground
        .read()
        .then(() => drawn.lift())
        .catch(showError)
        .finally(() => {
          reading = false
        })
    }
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
