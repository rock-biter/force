// Rigid capsules dropped in a box: a radius and the length of the straight part, as three.js's
// CapsuleGeometry takes them (decision 092), and how much they resist rolling about their length.
// A ball under the pointer pushes them. The example of the page "Capsules"
// (docs/manual/shape-capsule.md).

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
  capsules: 30,
  radius: 0.15, // meters
  length: 0.8, // meters: the straight part, between the two half balls
  rolling: 0.03, // how much a capsule resists rolling about its length
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  // A world with no particles: rigid bodies alone, on a ground, inside four walls.
  const world = new World({ device, ground: new Ground(), rolling: settings.rolling })
  const box = makeBox(3, 4)
  let hand: Hand | undefined

  const build = async () => {
    world.clear()
    world.add(...box.walls(false))
    const random = seeded(5) // the same turns at every start
    const { radius, length } = settings
    for (let i = 0; i < settings.capsules; i++) {
      world.add(
        new Body({
          shape: { capsule: [radius, length] },
          position: [(random() - 0.5) * 2, 1 + i * (2 * radius + 0.3), (random() - 0.5) * 2],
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

  const pane = new Pane({ title: 'Capsules', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  pane
    .addBinding(settings, 'capsules', { label: 'capsules', min: 1, max: 80, step: 1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'radius', { label: 'radius (m)', min: 0.05, max: 0.4, step: 0.01 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'length', { label: 'length (m)', min: 0, max: 2, step: 0.05 })
    .on('change', onLast)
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
