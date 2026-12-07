// A heap of particles: up to a million small spheres fall in a box, push each other apart and
// pile up. A ball under the pointer pushes them away.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, gives it the particles, starts it and calls `update` at every frame. What is not
// physics (the three.js scene, the ball under the pointer, the test with no screen) is in ../kit.

import { Ground, Particles, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const HEAVIEST = 100 // kg: the lightest particle is 1 kg
const MOST = 1000000
const HALF = 12 // meters from the middle of the box to each wall
const settings = {
  particles: 20000,
  friction: 0,
  substeps: 2, // equal parts a step is cut into
  rounds: 3, // rounds of pushes in each
  levels: 0.5, // how much harder a particle with others above it pushes
  rest: true, // a particle that friction would hold stays where it is
}

/**
 * The particles at the start: a block of layers, a hair apart, its lowest layer `low` meters up.
 * Four numbers for each: where it is, and 1 / its mass. The masses go from 1 to 100 kg, by
 * chance, as many light as heavy on a scale of ratios: the colors say which is which.
 */
function block(count: number, low: number): Float32Array {
  const random = seeded(1)
  // as wide as deep, and no taller than 28 layers
  const side = Math.max(Math.ceil(Math.cbrt(count)), Math.ceil(Math.sqrt(count / 28)))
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
        1 / HEAVIEST ** random(),
      ],
      i * 4,
    )
  }
  return positions
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  // A flat ground, and particles all of one size.
  const world = new World({
    device,
    ground: new Ground(),
    particles: { radius: RADIUS, friction: settings.friction },
  })
  world.particles?.set({ levels: settings.levels })
  let hand: Hand | undefined

  // The box: wider when the particles need it, so that the block they start in has room around.
  let box = makeBox(HALF, 9)
  /** The scene: the block of particles on the ground, inside the walls of the box, and the hand. */
  const build = async () => {
    world.clear()
    const positions = block(settings.particles, RADIUS + 0.01)
    const side = Math.max(
      Math.ceil(Math.cbrt(settings.particles)),
      Math.ceil(Math.sqrt(settings.particles / 28)),
    )
    box = makeBox(Math.max(HALF, Math.ceil(side * (2 * RADIUS + 0.01) * 0.625)), 9)
    // the ground is the world's: the box gives its four walls
    world.particles?.setWalls(box.planes(false))
    world.add(new Particles({ positions }))
    hand?.join(world)
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  let lines = box.lines
  stage.view.add(lines)
  const ball = makeHand(stage, 2)
  hand = ball
  stage.look([0, 0.5, 0], [17, 14, 23])
  /** A new scene, and what draws it. */
  const again = oneAtATime(async () => {
    await build()
    redraw()
    stage.view.remove(lines)
    lines = box.lines
    stage.view.add(lines)
  }, showError)
  // the scene again, now with the hand in it
  const redraw = drawParticles(stage, world, RADIUS, { massRange: [1, HEAVIEST] })
  await again()

  const pane = new Pane({ title: 'A heap of particles', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 1000, max: MOST, step: 1000 })
    .on('change', (event) => {
      if (event.last) again()
    })
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'substeps', { label: 'substeps', min: 1, max: 8, step: 1 })
    .on('change', () => world.set({ substeps: settings.substeps }))
  pane
    .addBinding(settings, 'rounds', { label: 'rounds', min: 1, max: 8, step: 1 })
    .on('change', () => world.particles?.set({ rounds: settings.rounds }))
  pane
    .addBinding(settings, 'levels', { label: 'levels c', min: 0, max: 3, step: 0.1 })
    .on('change', () => world.particles?.set({ levels: settings.levels }))
  pane
    .addBinding(settings, 'rest', { label: 'rest' })
    .on('change', () => world.particles?.set({ rest: settings.rest }))
  pane.addBinding(ball, 'radius', { label: 'ball (m)', min: 0.5, max: 4, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', again)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    ball.move(seconds)
    world.update(seconds)
  })
}

start().catch(showError)
