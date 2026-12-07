// A tower of crates: equal crates, straight, one on the other. It stands, until the ball under the
// pointer knocks it down.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, adds bodies to it, starts it and calls `update` at every frame. What is not physics
// (the three.js scene, the ball under the pointer, the test with no screen) is in ../kit.

import { Body, Ground, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const MOST = 40 // crates at most
const SIDE = 0.5 // meters: the side of a crate
const DENSITY = 400 // kg/m³, about a light wood
const settings = {
  count: 12,
  gap: 0, // meters between a crate and the next, at the start
  friction: 0.5,
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(), // a flat floor at y = 0: a world has none unless it is given
    friction: settings.friction,
  })
  let hand: Hand | undefined

  /** The scene: the crates one over the other, the first on the floor. */
  const build = async () => {
    world.clear()
    for (let i = 0; i < settings.count; i++) {
      world.add(
        new Body({
          shape: { box: [SIDE, SIDE, SIDE] },
          position: [0, SIDE / 2 + settings.gap + i * (SIDE + settings.gap), 0],
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // after the crates: see ../kit/hand.ts
    // The contacts learn the weight they must hold before the scene starts: without this a tower
    // built with its crates touching sinks for a moment.
    await world.init()
    world.rehearse()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device)
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  hand = makeHand(stage)
  const restart = oneAtATime(build, showError)
  await restart() // again, with the hand
  /** The camera where the whole tower is in view. */
  const frame = () => {
    const tall = settings.count * (SIDE + settings.gap)
    stage.look([0, tall / 2, 0], [tall * 0.5 + 3, tall * 0.6 + 1, tall * 0.9 + 4])
  }
  frame()

  const pane = new Pane({ title: 'A tower of crates', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'count', { label: 'crates', min: 1, max: MOST, step: 1 })
    .on('change', (event) => {
      if (!event.last) return
      restart()
      frame()
    })
  pane
    .addBinding(settings, 'gap', { label: 'gap (m)', min: 0, max: 0.05, step: 0.005 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ friction: settings.friction }))
  pane.addBinding(hand, 'radius', { label: 'ball (m)', min: 0.3, max: 2, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', restart)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    hand?.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
