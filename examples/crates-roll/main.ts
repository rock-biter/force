// A slope to roll down: a slab that never moves, 15° from level, and on its high end balls and
// crates at rest, in turn. A ball rolls where a crate of the same friction stays.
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

const BODIES = 20 // on the slab: rows of five
const SIZE = 0.25 // meters: the radius of a ball, and half the side of a crate
const DENSITY = 400 // kg/m³, about a light wood
const LEAN = Math.PI / 12 // the slope of the slab: 15°
const settings = {
  friction: 0.5,
  rolling: 0.03, // how much a ball resists rolling: about a ball on a carpet
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(), // a flat floor at y = 0: a world has none unless it is given
    friction: settings.friction,
    rolling: settings.rolling,
    // The slab touches every body on it, 20 of them, and the ball under the pointer: more than
    // the 20 neighbours a body has unless the world says otherwise (decision 118).
    neighbours: 32,
  })
  let hand: Hand | undefined

  /** The scene: the slab, and the bodies at rest on its high end, turned as the slab is. */
  const build = async () => {
    world.clear()
    // a turn of LEAN around z, as a quaternion
    const turn = [0, 0, Math.sin(LEAN / 2), Math.cos(LEAN / 2)] as const
    // No longer than this: a body is found by its neighbours from the cell of its center and the
    // cells around it, 2.2 m each, and has room for 20 of them.
    world.add(
      new Body({ type: 'fixed', shape: { box: [6.4, 0.2, 4.4] }, position: [0, 3, 0], turn }),
    )
    for (let i = 0; i < BODIES; i++) {
      // where it is on the slab: x along the slope, y above its surface
      const x = 2.6 - (Math.floor(i / 5) % 4) * 0.7
      const y = 0.1 + SIZE + 0.01
      world.add(
        new Body({
          shape: i % 2 === 0 ? { ball: SIZE } : { box: [SIZE * 2, SIZE * 2, SIZE * 2] },
          position: [
            x * Math.cos(LEAN) - y * Math.sin(LEAN),
            3 + x * Math.sin(LEAN) + y * Math.cos(LEAN),
            ((i % 5) - 2) * 0.8,
          ],
          turn,
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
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
  stage.look([-1, 1.5, 0], [3, 6, 11])

  const pane = new Pane({ title: 'A slope to roll down', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'rolling', { label: 'rolling', min: 0, max: 0.2, step: 0.005 })
    .on('change', () => world.set({ rolling: settings.rolling }))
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
