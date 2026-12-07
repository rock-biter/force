// Particles poured on the ground, from a narrow column: with no friction they spread flat, as a
// liquid; with friction they stand in a pile, steeper the more there is. The rounds of pushes in a
// substep and the levels (a particle with others above it pushes harder) change how the bottom of
// the pile holds its weight. The example of the page "Contacts" (docs/manual/contacts.md).

import { Ground, Particles, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../../../debug/viewer.js'
import { makeBox } from '../../../kit/box.js'
import { checked } from '../../../kit/check.js'
import { drawParticles } from '../../../kit/particles-view.js'
import { seeded } from '../../../kit/random.js'
import { oneAtATime } from '../../../kit/serial.js'
import { makeStage } from '../../../kit/stage.js'

const RADIUS = 0.05 // meters, of a particle
const settings = {
  particles: 8000,
  friction: 0.5,
  rounds: 3, // rounds of pushes in each substep
  levels: 0.5, // how much harder a particle with others above it pushes: 0 is not at all
}

/** A column 6 particles wide, a little jittered so that none stands balanced on another. */
function column(count: number): Float32Array {
  const random = seeded(2)
  const side = 6
  const gap = 2 * RADIUS + 0.005
  const positions = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    positions.set(
      [
        ((i % side) - (side - 1) / 2) * gap + (random() - 0.5) * 0.01,
        RADIUS + 0.01 + Math.floor(i / (side * side)) * gap,
        ((Math.floor(i / side) % side) - (side - 1) / 2) * gap + (random() - 0.5) * 0.01,
        1,
      ],
      i * 4,
    )
  }
  return positions
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(),
    particles: { radius: RADIUS, friction: settings.friction },
  })
  world.particles?.set({ rounds: settings.rounds, levels: settings.levels })
  const box = makeBox(4, 6)

  const build = async () => {
    world.clear()
    world.add(...box.walls(false))
    world.add(new Particles({ positions: column(settings.particles) }))
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(box.lines)
  const redraw = drawParticles(stage, world, RADIUS, { massRange: [1, 1] }) // all of 1 kg: light blue
  stage.look([0, 0.5, 0], [5, 4, 7])
  const restart = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)

  // Friction, rounds and levels are the world's: they change at once, on the pile as it is.
  const pane = new Pane({ title: 'Friction in a pile', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 1000, max: 30000, step: 1000 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'rounds', { label: 'rounds', min: 1, max: 8, step: 1 })
    .on('change', () => world.particles?.set({ rounds: settings.rounds }))
  pane
    .addBinding(settings, 'levels', { label: 'levels', min: 0, max: 3, step: 0.1 })
    .on('change', () => world.particles?.set({ levels: settings.levels }))
  pane.addButton({ title: 'pour again' }).on('click', restart)

  stage.start((seconds) => world.update(seconds))
}

start().catch(showError)
