// Crates and balls: rigid crates and balls, half of each, fall on a floor and on each other.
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
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const MOST = 4000 // bodies at most
const DENSITY = 400 // kg/m³, about a light wood
const settings = {
  count: 300,
  balls: 0.5, // how many of the bodies are balls, from 0, none, to 1, all
  friction: 0.5,
  bounce: 0.2, // of the world's own material: the share of the speed of a hit that comes back
  rolling: 0.03, // how much a ball resists rolling: about a ball on a carpet
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(), // a flat floor at y = 0: a world has none unless it is given
    friction: settings.friction,
    restitution: settings.bounce,
    rolling: settings.rolling,
  })
  let hand: Hand | undefined

  /** The scene: bodies in layers over a small floor, one above the other, so that they land on each other. */
  const build = async () => {
    world.clear()
    const random = seeded(7) // the same scene at every start
    const wide = Math.ceil(Math.ceil(Math.sqrt(settings.count)) / 3)
    for (let i = 0; i < settings.count; i++) {
      // any size from 30 to 90 cm a side, any turn, and a spin of up to 2 radians a second
      const half = [0, 1, 2].map(() => 0.15 + random() * 0.3)
      const turn = [0, 1, 2, 3].map(() => random() * 2 - 1) as [number, number, number, number]
      const spin = [0, 1, 2].map(() => (random() * 2 - 1) * 2) as [number, number, number]
      const ball = random() < settings.balls
      const layer = Math.floor(i / (wide * wide))
      world.add(
        new Body({
          shape: ball ? { ball: half[0] } : { box: [half[0] * 2, half[1] * 2, half[2] * 2] },
          position: [
            ((i % wide) - (wide - 1) / 2) * 1.2 + (random() - 0.5) * 0.3,
            1.5 + layer * 1.4,
            ((Math.floor(i / wide) % wide) - (wide - 1) / 2) * 1.2 + (random() - 0.5) * 0.3,
          ],
          turn,
          spin,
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
  /** The camera where the whole pile is in view. */
  const frame = () => {
    const wide = Math.ceil(Math.sqrt(settings.count)) * 0.7
    stage.look([0, 1, 0], [wide * 0.6, wide * 0.5 + 2, wide * 0.9 + 3])
  }
  frame()

  const pane = new Pane({ title: 'Crates and balls', expanded: window.innerWidth >= 600 })
  const again = (event: { last?: boolean }) => {
    if (!event.last) return
    restart()
    frame()
  }
  pane
    .addBinding(settings, 'count', { label: 'bodies', min: 1, max: MOST, step: 1 })
    .on('change', again)
  pane
    .addBinding(settings, 'balls', { label: 'balls', min: 0, max: 1, step: 0.1 })
    .on('change', again)
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'bounce', { label: 'bounce', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ restitution: settings.bounce }))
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
