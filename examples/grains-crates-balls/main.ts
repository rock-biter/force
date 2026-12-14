// Particles, crates and balls: rigid crates and balls fall into a heap of particles: the three push each other.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, gives it the particles, starts it and calls `update` at every frame. What is not
// physics (the three.js scene, the ball under the pointer, the test with no screen) is in ../kit.

import { Body, Ground, Particles, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const HEAVIEST = 100 // kg: the lightest particle is 1 kg
const MOST = 200 // rigid bodies, at most
const DENSITY = 400 // kg/m³, about a light wood
const settings = {
  particles: 6000,
  bodies: 60,
  balls: 0.5, // how many of the bodies are balls, from 0, none, to 1, all
  friction: 0.3, // between particles, and between a particle and a body
  bodyFriction: 0.5, // between two bodies, and between a body and the ground
  bounce: 0.2, // of the world's own material: the share of the speed of a hit that comes back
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
  // A flat ground with no walls, and particles all of one size.
  const world = new World({
    device,
    ground: new Ground(),
    friction: settings.bodyFriction,
    restitution: settings.bounce,
    particles: { radius: RADIUS, friction: settings.friction },
  })
  world.particles?.set({ levels: settings.levels })
  let hand: Hand | undefined

  /** The scene: a block of particles on the ground, and bodies in layers over it, that fall in. */
  const build = async () => {
    world.clear()
    const random = seeded(7) // the same scene at every start
    const wide = Math.ceil(Math.ceil(Math.sqrt(settings.bodies)) / 3)
    for (let i = 0; i < settings.bodies; i++) {
      // any size from 30 to 90 cm a side, any turn, and a spin of up to 2 radians a second
      const half = [0, 1, 2].map(() => 0.15 + random() * 0.3)
      const turn = [0, 1, 2, 3].map(() => random() * 2 - 1) as [number, number, number, number]
      const spin = [0, 1, 2].map(() => (random() * 2 - 1) * 2) as [number, number, number]
      const ball = random() < settings.balls
      world.add(
        new Body({
          shape: ball ? { ball: half[0] } : { box: [half[0] * 2, half[1] * 2, half[2] * 2] },
          position: [
            ((i % wide) - (wide - 1) / 2) * 1.2 + (random() - 0.5) * 0.3,
            3 + Math.floor(i / (wide * wide)) * 1.4,
            ((Math.floor(i / wide) % wide) - (wide - 1) / 2) * 1.2 + (random() - 0.5) * 0.3,
          ],
          turn,
          spin,
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
    world.add(new Particles({ positions: block(settings.particles, RADIUS + 0.01) }))
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(12, 0, { walls: false }).lines) // the floor, 24 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  const redraw = drawParticles(stage, world, RADIUS, { massRange: [1, HEAVIEST] })
  hand = makeHand(stage)
  stage.look([0, 0.5, 0], [17, 14, 23])
  const again = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)
  await again() // again, with the hand

  const pane = new Pane({
    title: 'Particles, crates and balls',
    expanded: window.innerWidth >= 600,
  })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 1000, max: 50000, step: 1000 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'bodies', { label: 'bodies', min: 1, max: MOST, step: 1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'balls', { label: 'balls', min: 0, max: 1, step: 0.1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'bodyFriction', { label: 'bodies µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ friction: settings.bodyFriction }))
  pane
    .addBinding(settings, 'bounce', { label: 'bounce', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ restitution: settings.bounce }))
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
  pane.addBinding(hand, 'radius', { label: 'ball (m)', min: 0.3, max: 2, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', again)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    hand?.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
