// A ground that waves: its heights are written by a shader before every step, on the GPU, and
// it carries the sand and the rigid bodies that lie on it.
//
// `ground.animate` takes a piece of WGSL with a function that says how high a point is, given
// where it is, the height it has from the numbers the ground was made with, and the time. Here
// three of them in one: a swell that travels, rings that leave the middle, a dome that breathes.
// `ground.values` are eight numbers the function reads with `value(k)`: how high, how fast,
// which of the three. They change with the panel, and no shader is compiled again.
//
// The heights are then on the GPU alone. `ground.read` brings them back, a frame or two late,
// to draw the ground and to keep the ball under the pointer on it.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it. What is
// not physics (the three.js scene, the ball under the pointer, the test with no screen) is in
// ../kit.

import { Body, type BodyShape, Ground, Particles, requestGPUDevice, Wall, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { drawGround } from '../kit/ground-view.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const SIZE = 32 // meters: how wide the ground is, along x and along z
const POINTS = 65 // heights along each side: a square of the grid is 50 cm wide
const DENSITY = 400 // kg/m³, of the rigid bodies: about a light wood
const SHAPES = { swell: 0, rings: 1, dome: 2 } as const
const settings = {
  particles: 12000,
  bodies: 45, // rigid crates, balls and capsules
  shape: 'swell' as keyof typeof SHAPES,
  height: 0.3, // meters: how high the ground goes over where it rests, and under
  pace: 0.8, // how fast
}

/**
 * How the ground moves, as the engine takes it: WGSL with a function that says how high a point
 * is. `place` is its x and z, in meters; `base`, the height it has from the numbers the ground
 * was made with; `time`, the seconds simulated so far. `value(0)`, `value(1)` and `value(2)`
 * are the first three of `ground.values`: how high, how fast, and which shape.
 */
const MOVING = /* wgsl */ `
fn height(place: vec2f, base: f32, time: f32) -> f32 {
  let pace = time * value(1);
  var wave = 0.0;
  if (value(2) < 0.5) {
    // a swell that travels across the ground
    wave = sin(place.x * 0.45 + pace) * cos(place.y * 0.35 + pace * 0.7);
  } else if (value(2) < 1.5) {
    // rings that leave the middle, lower the farther they go
    let far = length(place);
    wave = sin(far * 1.1 - pace * 2.0) / (1.0 + far * 0.2);
  } else {
    // a dome in the middle that breathes
    wave = 3.0 * exp(-dot(place, place) / 30.0) * sin(pace);
  }
  return base + value(0) * wave;
}
`

/**
 * The ground at rest: almost level, with a rim all around so that the sand stays on it.
 * `rows × columns` heights, row after row, the first row the one farthest along −z.
 */
function rest(): Float32Array {
  const heights = new Float32Array(POINTS * POINTS)
  for (let row = 0; row < POINTS; row++) {
    for (let column = 0; column < POINTS; column++) {
      const x = -SIZE / 2 + (column * SIZE) / (POINTS - 1)
      const z = -SIZE / 2 + (row * SIZE) / (POINTS - 1)
      const edge = Math.max(Math.abs(x), Math.abs(z)) / (SIZE / 2)
      heights[column + row * POINTS] = 1 + 8 * Math.max(edge - 0.85, 0)
    }
  }
  return heights
}

/** The particles at the start: a block of layers over the middle, its lowest layer `low` up. */
function block(count: number, low: number): Float32Array {
  const random = seeded(1)
  const side = Math.max(Math.ceil(Math.cbrt(count)), Math.ceil(Math.sqrt(count / 4)))
  const spacing = 2 * RADIUS + 0.01
  const corner = (-(side - 1) * spacing) / 2
  const jitter = () => (random() - 0.5) * 0.01 // so that no particle is exactly over another
  const positions = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    positions.set(
      [
        corner + (i % side) * spacing + jitter(),
        low + Math.floor(i / (side * side)) * spacing + jitter(),
        corner + (Math.floor(i / side) % side) * spacing + jitter(),
        1,
      ],
      i * 4,
    )
  }
  return positions
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  let hand: Hand | undefined
  const ground = new Ground({ heights: rest(), rows: POINTS, columns: POINTS, size: [SIZE, SIZE] })
  // the shader is the ground's from before the world starts: `init` compiles it
  await ground.animate(MOVING)
  const world = new World({ device, ground, particles: { radius: RADIUS } })
  /** What the function of the ground reads: how high, how fast, which shape. */
  const tell = () => ground.values.set([settings.height, settings.pace, SHAPES[settings.shape]])
  tell()

  /** The scene: four walls at the rim of the ground, a block of sand, and bodies around it. */
  const build = async () => {
    world.clear()
    const half = SIZE / 2
    world.add(
      new Wall({ normal: [1, 0, 0], constant: half }),
      new Wall({ normal: [-1, 0, 0], constant: half }),
      new Wall({ normal: [0, 0, 1], constant: half }),
      new Wall({ normal: [0, 0, -1], constant: half }),
    )
    world.add(new Particles({ positions: block(settings.particles, 2.2) }))
    const random = seeded(2)
    for (let k = 0; k < settings.bodies; k++) {
      const turn = (k / settings.bodies) * Math.PI * 2
      const far = 4 + random() * 7
      const shape: BodyShape =
        k % 3 === 0
          ? { capsule: [0.18 + random() * 0.1, 0.4 + random() * 0.6] }
          : k % 3 === 1
            ? { ball: 0.2 + random() * 0.2 }
            : { box: [0.4 + random() * 0.4, 0.3 + random() * 0.3, 0.4 + random() * 0.4] }
      world.add(
        new Body({
          shape,
          position: [Math.cos(turn) * far, 2.5 + random() * 2, Math.sin(turn) * far],
          turn: [random() - 0.5, random() - 0.5, random() - 0.5, 1],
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
  // the ball under the pointer keeps its center on the ground, wherever the ground is
  const ball = makeHand(stage, 1.5, undefined, { on: (x, z) => ground.heightAt(x, z) })
  hand = ball
  stage.look([0, 1.5, 0], [15, 11, 20])
  const drawn = drawGround(stage, ground)
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  const redraw = drawParticles(stage, world, RADIUS)
  /** A new scene, and what draws it. */
  const again = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)
  await again()

  const pane = new Pane({ title: 'A ground that waves', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'shape', {
      label: 'shape',
      options: { 'a swell': 'swell', rings: 'rings', 'a dome': 'dome' },
    })
    .on('change', tell)
  pane
    .addBinding(settings, 'height', { label: 'height (m)', min: 0, max: 1, step: 0.05 })
    .on('change', tell)
  pane.addBinding(settings, 'pace', { label: 'pace', min: 0, max: 3, step: 0.1 }).on('change', tell)
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 1000, max: 100000, step: 1000 })
    .on('change', (event) => {
      if (event.last) again()
    })
  pane
    .addBinding(settings, 'bodies', { label: 'rigid bodies', min: 0, max: 300, step: 15 })
    .on('change', (event) => {
      if (event.last) again()
    })
  pane.addButton({ title: 'restart' }).on('click', again)

  let reading = false
  stage.start((seconds) => {
    ball.move(seconds)
    // the heights the shader wrote, brought back from the GPU: one reading at a time, a frame
    // or two late, for the drawing and for the hand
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
