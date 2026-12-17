// All together: every rigid body the engine has, and loose particles, in one world. Crates,
// balls, capsules and convex hulls fall on a heap of particles, and each meets all the others:
// every shape against every shape, and every shape against the particles.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it. What is
// not physics (the three.js scene, the ball under the pointer, the test with no screen) is in
// ../kit.

import { Body, type BodyShape, Ground, Hull, Particles, requestGPUDevice, World } from 'force-gpu'
import { type BufferGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry } from 'three'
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

const RADIUS = 0.05 // meters, of a particle
const DENSITY = 400 // kg/m³, of the rigid bodies: about a light wood
const settings = {
  bodies: 48, // rigid bodies, a quarter of each shape
  particles: 6000, // loose particles
  friction: 0.5, // between two bodies, and between a body and the ground
  grip: 0.3, // between particles, and between a particle and a body
}

/** The hull of a three.js geometry: the film around its vertices. */
const hullOf = (geometry: BufferGeometry) => new Hull(geometry.getAttribute('position').array)

// The hulls, each made once and shared by the bodies that have it.
const HULLS = [
  hullOf(new CylinderGeometry(0.3, 0.3, 0.8, 12)),
  hullOf(new ConeGeometry(0.4, 0.9, 12)),
  hullOf(new DodecahedronGeometry(0.4)),
]

/** Loose particles at the start: a low block on the floor, a hair apart. */
function block(count: number): Float32Array {
  const random = seeded(1)
  const spacing = 2 * RADIUS + 0.01
  const side = Math.max(Math.ceil(Math.sqrt(count / 5)), 1) // about five layers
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
    friction: settings.friction,
    particles: { radius: RADIUS, friction: settings.grip },
  })
  let hand: Hand | undefined

  /** The scene: a block of particles on the floor, and rigid bodies in layers that fall on it. */
  const build = async () => {
    world.clear()
    const random = seeded(7) // the same scene at every start
    // rigid bodies, in layers over the heap: a crate, a ball, a capsule, a hull, in turn
    for (let i = 0; i < settings.bodies; i++) {
      const kind = i % 4
      const shape: BodyShape =
        kind === 0
          ? { box: [0, 1, 2].map(() => 0.4 + random() * 0.3) as [number, number, number] }
          : kind === 1
            ? { ball: 0.2 + random() * 0.15 }
            : kind === 2
              ? { capsule: [0.15 + random() * 0.1, 0.3 + random() * 0.5] }
              : { hull: HULLS[Math.floor(random() * HULLS.length)] }
      world.add(
        new Body({
          shape,
          position: [
            ((i % 4) - 1.5) * 1.1 + (random() - 0.5) * 0.3,
            2 + Math.floor(i / 16) * 1.5 + random() * 0.3,
            ((Math.floor(i / 4) % 4) - 1.5) * 1.1 + (random() - 0.5) * 0.3,
          ],
          turn: [0, 1, 2, 3].map(() => random() * 2 - 1) as [number, number, number, number],
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
    // loose particles: a block on the floor
    if (settings.particles > 0) world.add(new Particles({ positions: block(settings.particles) }))
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(12, 0, { walls: false }).lines) // the floor, 24 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, { hand: false, hulls: HULLS })
  stage.view.add(bodies.group)
  const redraw = drawParticles(stage, world, RADIUS)
  hand = makeHand(stage)
  stage.look([0, 1, 0], [7, 6, 9])
  const again = oneAtATime(async () => {
    await build()
    bodies.again()
    redraw()
  }, showError)
  await again() // again, with the hand

  const pane = new Pane({ title: 'All together', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  pane
    .addBinding(settings, 'bodies', { label: 'rigid bodies', min: 0, max: 160, step: 4 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 0, max: 30000, step: 1000 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'friction', { label: 'bodies µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'grip', { label: 'particles µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.grip }))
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
