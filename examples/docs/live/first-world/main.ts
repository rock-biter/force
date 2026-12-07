// A first world: a block of particles falls into a box and piles up on its floor. The scene of the
// page "Getting started" (docs/manual/getting-started.md), with two settings to try: how many
// particles, and their friction.

import { Ground, Particles, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../../../debug/viewer.js'
import { makeBox } from '../../../kit/box.js'
import { checked } from '../../../kit/check.js'
import { drawParticles } from '../../../kit/particles-view.js'
import { seeded } from '../../../kit/random.js'
import { oneAtATime } from '../../../kit/serial.js'
import { makeStage } from '../../../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const settings = { particles: 2000, friction: 0.5 }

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

async function start(): Promise<void> {
  // One GPU device for the world and for the renderer: the renderer draws from the world's buffers.
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(),
    particles: { radius: RADIUS, friction: settings.friction },
  })
  const box = makeBox(3, 4) // four walls 3 m from the middle, and their lines to draw

  const build = async () => {
    world.clear()
    world.add(...box.walls(false)) // the floor is the world's ground
    world.add(new Particles({ positions: block(settings.particles) }))
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(box.lines)
  const redraw = drawParticles(stage, world, RADIUS, { massRange: [1, 1] }) // all of 1 kg: light blue
  stage.look([0, 1, 0], [6, 5, 8])
  const restart = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)

  const pane = new Pane({ title: 'A first world', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 100, max: 20000, step: 100 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.friction }))
  pane.addButton({ title: 'drop again' }).on('click', restart)

  // At every frame the world spends the time that passed in fixed steps of 1/60 s.
  stage.start((seconds) => world.update(seconds))
}

start().catch(showError)
