// A box that tilts: particles in a box whose floor and walls turn together, by two sliders. The
// heap slides to the low side, and friction says how steep it can stand.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, gives it the particles, starts it and calls `update` at every frame. What is not
// physics (the three.js scene, the ball under the pointer, the test with no screen) is in ../kit.
//
// The world has no ground here: the floor is one of the planes of the box, and turns with them.

import { Particles, requestGPUDevice, World } from 'force-gpu'
import { MathUtils } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const HEAVIEST = 100 // kg: the lightest particle is 1 kg
const MOST = 200000
const HALF = 12 // meters from the middle of the box to each wall
const TILT_SPEED = 10 // degrees a second: the box follows the sliders, and does not jump
const settings = {
  particles: 20000,
  tiltX: 0, // degrees around the x axis
  tiltZ: 10, // and around the z axis
  friction: 0.3,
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
  // No ground: what nothing holds falls for ever, and the box is what holds.
  const world = new World({
    device,
    particles: { radius: RADIUS, friction: settings.friction },
  })
  world.particles?.set({ levels: settings.levels })
  const box = makeBox(HALF, 9)
  const tilt = { x: 0, z: 0 } // the box as it is turned now, in degrees

  /** Turns the box toward what the sliders say, for a frame of so many seconds, and tells the world. */
  const turn = (seconds: number) => {
    if (tilt.x === settings.tiltX && tilt.z === settings.tiltZ) return
    const most = TILT_SPEED * seconds
    tilt.x += MathUtils.clamp(settings.tiltX - tilt.x, -most, most)
    tilt.z += MathUtils.clamp(settings.tiltZ - tilt.z, -most, most)
    box.lines.rotation.set(MathUtils.degToRad(tilt.x), 0, MathUtils.degToRad(tilt.z))
    box.lines.updateMatrixWorld()
    // the floor and the walls, as they are turned now: the world reads them before its next step
    box.follow()
  }
  /** The scene: the block of particles on the floor of the box, level at the start. */
  const build = async () => {
    world.clear()
    tilt.x = tilt.z = 0
    box.lines.rotation.set(0, 0, 0)
    box.lines.updateMatrixWorld()
    box.follow()
    world.add(...box.walls())
    world.add(new Particles({ positions: block(settings.particles, RADIUS + 0.01) }))
    await world.init()
  }
  await build()
  if (await checked(world, turn)) return

  const stage = await makeStage(device, { particles: true })
  const redraw = drawParticles(stage, world, RADIUS, { massRange: [1, HEAVIEST] })
  stage.view.add(box.lines)
  stage.look([0, 0.5, 0], [17, 14, 23])
  const again = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)

  const pane = new Pane({ title: 'A box that tilts', expanded: window.innerWidth >= 600 })
  pane.addBinding(settings, 'tiltX', { label: 'tilt x (°)', min: -30, max: 30, step: 1 })
  pane.addBinding(settings, 'tiltZ', { label: 'tilt z (°)', min: -30, max: 30, step: 1 })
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
  pane.addButton({ title: 'restart' }).on('click', again)

  // The box is turned a little, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    turn(seconds)
    world.update(seconds)
  })
}

start().catch(showError)
