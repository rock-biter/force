// Crates and balls, one by one: rigid crates and balls fall one after the other onto the same place.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, prepares the bodies, starts it, lets a body in when its turn comes and calls
// `update` at every frame.
// What is not physics (the three.js scene, the ball under the pointer, the test with no screen)
// is in ../kit.

import { Body, Ground, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const MOST = 400 // bodies at most
const DENSITY = 400 // kg/m³, about a light wood
const settings = {
  count: 80,
  balls: 0.5, // how many of the bodies are balls, from 0, none, to 1, all
  every: 0.4, // seconds between two bodies
  friction: 0.5,
  bounce: 0.4, // of the world's own material: the share of the speed of a hit that comes back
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
  let drops: Body[] = [] // the bodies that will fall, prepared at the start
  let released = 0 // how many bodies were let go
  let sinceLast = Number.POSITIVE_INFINITY // seconds since the last one

  /**
   * The scene starts with only the hand in the world: the bodies are prepared, and come one by
   * one. Each will be let go 6 m up, already falling at 1 m/s.
   */
  const build = async () => {
    world.clear()
    hand?.join(world)
    const random = seeded(7) // the same bodies at every start
    drops = Array.from({ length: settings.count }, () => {
      // any size from 30 to 90 cm a side, and any turn
      const half = [0, 1, 2].map(() => 0.15 + random() * 0.3)
      const turn = [0, 1, 2, 3].map(() => random() * 2 - 1) as [number, number, number, number]
      const ball = random() < settings.balls
      return new Body({
        shape: ball ? { ball: half[0] } : { box: [half[0] * 2, half[1] * 2, half[2] * 2] },
        position: [(random() - 0.5) * 0.8, 6, (random() - 0.5) * 0.8],
        turn,
        velocity: [0, -1, 0],
        density: DENSITY,
      })
    })
    world.prepare(...drops)
    released = 0
    sinceLast = Number.POSITIVE_INFINITY
    await world.init()
  }
  /** As time goes by, lets one more body in. */
  const letGo = (seconds: number) => {
    sinceLast += seconds
    if (!world.isStarted || released >= drops.length || sinceLast < settings.every) return
    world.add(drops[released])
    released++
    sinceLast = 0
  }
  await build()
  if (await checked(world, letGo)) return

  const stage = await makeStage(device)
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  hand = makeHand(stage)
  stage.look([0, 1.5, 0], [5, 4.5, 8])
  const restart = oneAtATime(build, showError)
  await restart() // again, with the hand

  const pane = new Pane({
    title: 'Crates and balls, one by one',
    expanded: window.innerWidth >= 600,
  })
  const again = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  pane
    .addBinding(settings, 'count', { label: 'bodies', min: 1, max: MOST, step: 1 })
    .on('change', again)
  pane
    .addBinding(settings, 'balls', { label: 'balls', min: 0, max: 1, step: 0.1 })
    .on('change', again)
  pane.addBinding(settings, 'every', { label: 'one every (s)', min: 0.1, max: 2, step: 0.1 })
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

  // The hand is told where to be and a body is let go, then the world spends the time of the
  // frame in whole steps.
  stage.start((seconds) => {
    hand?.move(seconds)
    letGo(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
