// Soft bodies that hold their shape: jelly cubes and rubber balls, with crates, balls, capsules and
// loose sand. Each is a `SoftBody` given as a shape (decision 132): a piece of a rubber-like
// material, with a stiffness in kilopascals, that comes back to its shape and keeps its volume.
// Things meet it on the surface it is drawn with, grains of sand too, however few cubes the
// engine bends it with: `cell` is how wide they are.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it. What is
// not physics (the three.js scene, the ball under the pointer, the test with no screen) is in
// ../kit.

import {
  Body,
  type BodyShape,
  Ground,
  Particles,
  requestGPUDevice,
  SoftBody,
  World,
} from 'force-gpu'
import { BoxGeometry, SphereGeometry } from 'three'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { type SoftSkin, softView } from '../kit/soft-view.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.02 // meters, of a grain of sand
const COLORS = [0xf25c54, 0xf7b267, 0x4d9de0, 0x7bc950, 0xb388eb, 0xf49cbb]
const settings = {
  soft: 18, // soft bodies
  rigid: 8, // crates, balls and capsules
  sand: 3000, // grains
  stiffness: 100, // of the material, in kilopascals: 30 is a jelly, 300 a firm gel
  volume: 1, // how much it keeps its volume, 0 to 1
  firmness: 0, // how much the body is pulled back as a whole, 0 to 1
  damping: 0.5, // how fast its wobble dies, 0 to 1
  cell: 0.12, // meters, how wide the cubes of a lattice are: how finely a body bends
  steps: 3, // small steps of the soft bodies in a substep
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })
  let hand: Hand | undefined
  let skins: SoftSkin[] = []

  /** The scene: soft bodies in layers over the floor, and rigid ones above them. */
  const build = async () => {
    world.clear()
    skins = []
    const random = seeded(11) // the same scene at every start
    const wide = Math.max(Math.ceil(Math.sqrt(settings.soft / 2)), 2)
    const place = (i: number, up: number): [number, number, number] => [
      ((i % wide) - (wide - 1) / 2) * 1.1 + (random() - 0.5) * 0.3,
      up + Math.floor(i / (wide * wide)) * 1.2,
      ((Math.floor(i / wide) % wide) - (wide - 1) / 2) * 1.1 + (random() - 0.5) * 0.3,
    ]
    for (let i = 0; i < settings.soft; i++) {
      const size = 0.48 + Math.floor(random() * 3) * 0.16
      const ball = i % 3 === 2
      const body = world.add(
        new SoftBody({
          shape: ball ? { ball: size / 2 + 0.08 } : { box: [size, size, size] },
          cell: settings.cell,
          position: place(i, 0.8),
          turn: [random() - 0.5, random() - 0.5, random() - 0.5, 1],
          stiffness: settings.stiffness,
          volume: settings.volume,
          firmness: settings.firmness,
          damping: settings.damping,
        }),
      )
      // the mesh drawn on it, around the origin as the shape is given: ../kit/soft-view.ts
      const geometry = ball
        ? new SphereGeometry(size / 2 + 0.08, 48, 32)
        : new BoxGeometry(size, size, size, 12, 12, 12)
      skins.push({ body, geometry, color: COLORS[i % COLORS.length] })
    }
    const layers = Math.ceil(settings.soft / (wide * wide))
    for (let i = 0; i < settings.rigid; i++) {
      const kind = i % 3
      const shape: BodyShape =
        kind === 0 ? { box: [0.5, 0.5, 0.5] } : kind === 1 ? { ball: 0.3 } : { capsule: [0.2, 0.5] }
      world.add(
        new Body({
          shape,
          position: place(i, 1 + layers * 1.2),
          turn: [random() - 0.5, random() - 0.5, random() - 0.5, 1],
          density: 300,
        }),
      )
    }
    // the sand, a column of it over the middle: four numbers a grain, the last 1 / its mass
    if (settings.sand > 0) {
      const positions = new Float32Array(settings.sand * 4)
      const side = 16
      const gap = 2.1 * RADIUS
      for (let k = 0; k < settings.sand; k++) {
        positions.set(
          [
            ((k % side) - side / 2) * gap,
            1.6 + layers * 1.2 + Math.floor(k / side ** 2) * gap,
            ((Math.floor(k / side) % side) - side / 2) * gap,
            1 / (1500 * (4 / 3) * Math.PI * RADIUS ** 3),
          ],
          k * 4,
        )
      }
      world.add(new Particles({ positions }))
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
    world.set({ softSteps: settings.steps })
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(12, 0, { walls: false }).lines) // the floor, 24 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  const redraw = drawParticles(stage, world, RADIUS)
  let jellies = softView(stage.renderer, world, skins)
  stage.view.add(jellies)
  hand = makeHand(stage)
  stage.look([0, 0.8, 0], [4, 3.5, 6])
  const again = oneAtATime(async () => {
    await build()
    bodies.again()
    redraw()
    stage.view.remove(jellies)
    jellies = softView(stage.renderer, world, skins)
    stage.view.add(jellies)
  }, showError)
  await again() // again, with the hand

  const pane = new Pane({ title: 'Soft bodies', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  pane
    .addBinding(settings, 'soft', { label: 'soft bodies', min: 1, max: 60, step: 1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'rigid', { label: 'rigid bodies', min: 0, max: 40, step: 1 })
    .on('change', onLast)
  pane.addBinding(settings, 'sand', { min: 0, max: 20000, step: 500 }).on('change', onLast)
  pane
    .addBinding(settings, 'stiffness', { label: 'stiffness (kPa)', min: 10, max: 1000, step: 10 })
    .on('change', onLast)
  pane.addBinding(settings, 'volume', { min: 0, max: 1, step: 0.1 }).on('change', onLast)
  pane.addBinding(settings, 'firmness', { min: 0, max: 1, step: 0.1 }).on('change', onLast)
  pane.addBinding(settings, 'damping', { min: 0, max: 1, step: 0.05 }).on('change', onLast)
  pane
    .addBinding(settings, 'cell', { label: 'cell (m)', min: 0.06, max: 0.24, step: 0.02 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'steps', { label: 'small steps', min: 1, max: 8, step: 1 })
    .on('change', onLast)
  pane.addBinding(hand, 'radius', { label: 'ball (m)', min: 0.2, max: 1.5, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', again)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    hand?.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
