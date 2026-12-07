// Rigid crates and balls dropped in a box: how much they hold each other when they slide
// (friction), and how much a ball resists rolling. A ball under the pointer pushes them. The
// example of the page "Rigid bodies" (docs/manual/rigid-bodies.md).

import { Body, Ground, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../../../debug/viewer.js'
import { bodiesView } from '../../../kit/bodies-view.js'
import { makeBox } from '../../../kit/box.js'
import { checked } from '../../../kit/check.js'
import { type Hand, makeHand } from '../../../kit/hand.js'
import { seeded } from '../../../kit/random.js'
import { oneAtATime } from '../../../kit/serial.js'
import { makeStage } from '../../../kit/stage.js'

const DENSITY = 400 // kg/m³, about a light wood
const settings = {
  bodies: 40,
  friction: 0.5,
  rolling: 0.03, // how much a ball resists rolling: about a ball on a carpet
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  // A world with no particles: rigid bodies alone, on a ground, inside four walls.
  const world = new World({
    device,
    ground: new Ground(),
    friction: settings.friction,
    rolling: settings.rolling,
  })
  const box = makeBox(3, 4)
  let hand: Hand | undefined

  const build = async () => {
    world.clear()
    world.add(...box.walls(false))
    const random = seeded(5) // the same bodies at every start
    for (let i = 0; i < settings.bodies; i++) {
      const size = 0.2 + random() * 0.25 // half a side, or a radius, in meters
      const ball = i % 2 === 1
      world.add(
        new Body({
          shape: ball ? { ball: size } : { box: [2 * size, 2 * size, 2 * size] },
          position: [(random() - 0.5) * 2, 1 + i * 0.6, (random() - 0.5) * 2],
          turn: [random() - 0.5, random() - 0.5, random() - 0.5, 1],
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // the ball under the pointer: a kinematic body, after the others
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(box.lines)
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  hand = makeHand(stage, 0.6)
  stage.look([0, 1, 0], [6, 5, 8])
  const restart = oneAtATime(build, showError)
  await restart() // again, with the hand

  const pane = new Pane({ title: 'Crates and balls', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'bodies', { label: 'bodies', min: 2, max: 120, step: 2 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'rolling', { label: 'rolling', min: 0, max: 0.3, step: 0.01 })
    .on('change', () => world.set({ rolling: settings.rolling }))
  pane.addButton({ title: 'drop again' }).on('click', restart)

  stage.start((seconds) => {
    hand?.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
