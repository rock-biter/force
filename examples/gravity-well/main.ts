// Gravity toward a point: no ground, and nothing falls down. Crates, balls and particles are
// pulled toward a point in the air, and gather around it. A ball under the pointer pushes them
// from any side.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, gives it the particles, starts it and calls `update` at every frame. What is not
// physics (the three.js scene, the ball under the pointer, the test with no screen) is in ../kit.

import { Body, Particles, PointGravity, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const HEAVIEST = 100 // kg: the lightest particle is 1 kg
const MOST = 200 // crates, and as many balls, at most
const DENSITY = 400 // kg/m³, about a light wood
const CENTER = [0, 6, 0] as const // the point everything falls toward, in meters
const settings = {
  gravity: 9.81, // how strong the pull is, in m/s², at every distance
  particles: 6000,
  boxes: 100,
  balls: 100,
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
  // The one gravity of this world. No ground: a world has none unless it is given one.
  const pull = new PointGravity({ position: CENTER, strength: settings.gravity })
  const world = new World({
    device,
    gravity: [pull],
    particles: { radius: RADIUS, friction: settings.friction },
  })
  world.particles?.set({ levels: settings.levels })
  let hand: Hand | undefined

  /** The scene: the bodies 3 to 7 m from the point, any way, and the particles in a block around it. */
  const build = async () => {
    world.clear()
    const random = seeded(7) // the same scene at every start
    for (let i = 0; i < settings.boxes + settings.balls; i++) {
      const half = [0, 1, 2].map(() => 0.15 + random() * 0.3)
      const turn = [0, 1, 2, 3].map(() => random() * 2 - 1) as [number, number, number, number]
      const way = [0, 1, 2].map(() => random() * 2 - 1)
      const far = (3 + random() * 4) / (Math.hypot(...way) || 1)
      world.add(
        new Body({
          shape:
            i < settings.balls
              ? { ball: half[0] }
              : { box: [half[0] * 2, half[1] * 2, half[2] * 2] },
          position: [CENTER[0] + way[0] * far, CENTER[1] + way[1] * far, CENTER[2] + way[2] * far],
          turn,
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
    // the block, with the point in its middle
    const positions = block(settings.particles, 0)
    let top = 0
    for (let i = 0; i < settings.particles; i++) top = Math.max(top, positions[i * 4 + 1])
    for (let i = 0; i < settings.particles; i++) positions[i * 4 + 1] += CENTER[1] - top / 2
    world.add(new Particles({ positions }))
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  const redraw = drawParticles(stage, world, RADIUS, { massRange: [1, HEAVIEST] })
  // with no floor, the ball follows the pointer on the plane that faces the camera through the point
  // the cloud is seen from 24 m: a ball that keeps up with the pointer goes faster than on a floor
  hand = makeHand(stage, 1.5, CENTER, { follow: 0.5, speed: 30 })
  stage.look(CENTER, [0, CENTER[1] + 4, 24])
  const again = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)
  await again() // again, with the hand

  const pane = new Pane({ title: 'Gravity toward a point', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  // The world reads the source before every step: changing its strength is enough.
  pane
    .addBinding(settings, 'gravity', { label: 'gravity (m/s²)', min: 0, max: 40 })
    .on('change', () => {
      pull.strength = settings.gravity
    })
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 1000, max: 50000, step: 1000 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'boxes', { label: 'crates', min: 0, max: MOST, step: 1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'balls', { label: 'balls', min: 0, max: MOST, step: 1 })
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
  pane.addBinding(hand, 'radius', { label: 'ball (m)', min: 0.5, max: 4, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', again)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    hand?.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
