// Particles of many sizes: a heap where the largest sphere is so many times as wide as the
// smallest, each as heavy as its volume. The small ones run between the large.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, gives it the particles, starts it and calls `update` at every frame. What is not
// physics (the three.js scene, the ball under the pointer, the test with no screen) is in ../kit.
//
// A world has particles of one size unless it is made with `sizes: true`: then a scene gives a
// radius for each (decision 075).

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

const RADIUS = 0.1 // meters, of the largest particle
const MOST = 200000
const HALF = 6 // meters from the middle of the box to each wall
const settings = {
  particles: 20000,
  sizes: 2, // the largest radius over the smallest
  friction: 0.15,
  substeps: 2, // equal parts a step is cut into
  rounds: 3, // rounds of pushes in each
  levels: 0.5, // how much harder a particle with others above it pushes
  rest: true, // a particle that friction would hold stays where it is
}

/**
 * The particles at the start: a block of layers, a hair apart, its lowest layer `low` meters up.
 * Four numbers for each: where it is, and 1 / its mass.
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
        1,
      ],
      i * 4,
    )
  }
  return positions
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const box = makeBox(HALF, 9)
  const world = new World({
    device,
    ground: new Ground(),
    particles: {
      radius: RADIUS,
      sizes: true,
      friction: settings.friction,
    },
  })
  world.particles?.set({ levels: settings.levels })
  let hand: Hand | undefined

  /** The scene: the block, with a radius by chance for each particle and a mass by its volume. */
  const build = async () => {
    world.clear()
    const positions = block(settings.particles, RADIUS + 0.01)
    const random = seeded(2)
    const sizes = Float32Array.from(
      { length: settings.particles },
      () => RADIUS / (1 + (settings.sizes - 1) * random()),
    )
    // the largest sphere weighs 1 kg; 1 / mass is the fourth number of a particle
    for (let i = 0; i < settings.particles; i++) positions[i * 4 + 3] = (RADIUS / sizes[i]) ** 3
    // the ground is the world's: the box gives its four walls
    world.add(...box.walls(false))
    world.add(new Particles({ positions, sizes }))
    hand?.join(world)
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  // colored by mass, from the smallest, light blue, to the largest, red
  const colors = () => ({ massRange: [1 / settings.sizes ** 3, 1] as const })
  const redraw = drawParticles(stage, world, RADIUS, colors())
  stage.view.add(box.lines)
  const ball = makeHand(stage, 1.5)
  hand = ball
  stage.look([0, 0.5, 0], [12, 9.9, 16.3])
  /** A new scene: with another ratio of sizes the lightest particle is another, and so the colors. */
  const again = oneAtATime(async () => {
    await build()
    redraw(colors())
  }, showError)
  await again() // again, with the hand

  const pane = new Pane({ title: 'Particles of many sizes', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 1000, max: MOST, step: 1000 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'sizes', { label: 'largest / smallest', min: 1, max: 4, step: 0.1 })
    .on('change', onLast)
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
