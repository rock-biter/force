// Capsules: rigid capsules fall with crates and balls into a heap of particles, and all of them
// push each other. A capsule is given as three.js's CapsuleGeometry takes it: a radius, and the
// length of its straight part, along its own y axis (decision 092).
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, gives it bodies and particles, starts it and calls `update` at every frame.
// What is not physics (the three.js scene, the ball under the pointer, the test with no screen)
// is in ../kit.

import { Body, type BodyShape, Ground, Particles, requestGPUDevice, World } from 'force-gpu'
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

const RADIUS = 0.08 // meters, of a particle
const MOST = 400 // rigid bodies, at most
const DENSITY = 400 // kg/m³, about a light wood
const settings = {
  particles: 6000,
  bodies: 120,
  capsules: 0.6, // how many of the bodies are capsules, from 0, none, to 1, all
  balls: 0.5, // of the others, how many are balls; the rest are crates
  bodyFriction: 0.5, // between two bodies, and between a body and the ground
  bounce: 0.2, // of the world's own material: the share of the speed of a hit that comes back
  friction: 0.3, // between particles, and between a particle and a body
  rolling: 0.03, // how much a ball or a capsule resists rolling
}

/** The particles at the start: a low block of layers on the ground, a hair apart. */
function block(count: number): Float32Array {
  const random = seeded(1)
  const spacing = 2 * RADIUS + 0.01
  const side = Math.max(Math.ceil(Math.sqrt(count / 6)), 1) // about six layers
  const corner = (-(side - 1) * spacing) / 2
  const positions = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const jitter = () => (random() - 0.5) * 0.01 // so that no particle is exactly over another
    positions.set(
      [
        corner + (i % side) * spacing + jitter(),
        RADIUS + 0.01 + Math.floor(i / (side * side)) * spacing + jitter(),
        corner + (Math.floor(i / side) % side) * spacing + jitter(),
        1, // 1 kg each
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
    friction: settings.bodyFriction,
    restitution: settings.bounce,
    rolling: settings.rolling,
    particles: { radius: RADIUS, friction: settings.friction },
  })
  let hand: Hand | undefined

  /** The scene: bodies in layers over the heap, that fall in, and on each other. */
  const build = async () => {
    world.clear()
    const random = seeded(7) // the same scene at every start
    const wide = Math.ceil(Math.ceil(Math.sqrt(settings.bodies)) / 2)
    for (let i = 0; i < settings.bodies; i++) {
      const turn = [0, 1, 2, 3].map(() => random() * 2 - 1) as [number, number, number, number]
      const spin = [0, 1, 2].map(() => (random() * 2 - 1) * 2) as [number, number, number]
      // A capsule from 12 to 30 cm of radius and up to 1.2 m of straight part; a ball or a
      // crate from 30 to 80 cm across.
      let shape: BodyShape
      if (random() < settings.capsules) {
        shape = { capsule: [0.12 + random() * 0.18, 0.3 + random() * 0.9] }
      } else if (random() < settings.balls) {
        shape = { ball: 0.15 + random() * 0.25 }
      } else {
        shape = { box: [0, 1, 2].map(() => 0.3 + random() * 0.5) as [number, number, number] }
      }
      world.add(
        new Body({
          shape,
          position: [
            ((i % wide) - (wide - 1) / 2) * 1.6 + (random() - 0.5) * 0.3,
            2.5 + Math.floor(i / (wide * wide)) * 1.6,
            ((Math.floor(i / wide) % wide) - (wide - 1) / 2) * 1.6 + (random() - 0.5) * 0.3,
          ],
          turn,
          spin,
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
    if (settings.particles > 0) world.add(new Particles({ positions: block(settings.particles) }))
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(12, 0, { walls: false }).lines) // the floor, 24 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  const redraw = drawParticles(stage, world, RADIUS)
  hand = makeHand(stage)
  stage.look([0, 0.5, 0], [11, 9, 15])
  const again = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)
  await again() // again, with the hand

  const pane = new Pane({ title: 'Capsules', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  pane
    .addBinding(settings, 'bodies', { label: 'bodies', min: 1, max: MOST, step: 1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'capsules', { label: 'capsules', min: 0, max: 1, step: 0.1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'balls', { label: 'balls / crates', min: 0, max: 1, step: 0.1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 0, max: 30000, step: 1000 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'bodyFriction', { label: 'bodies µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ friction: settings.bodyFriction }))
  pane
    .addBinding(settings, 'bounce', { label: 'bounce', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ restitution: settings.bounce }))
  pane
    .addBinding(settings, 'friction', { label: 'particles µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'rolling', { label: 'rolling', min: 0, max: 0.2, step: 0.005 })
    .on('change', () => world.set({ rolling: settings.rolling }))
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
