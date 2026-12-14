// Balls and crates that bounce: rigid balls and crates fall one after the other and bounce, each
// by what it is made of. The balls are of one material and the crates of another (decision 100):
// a material says how much it bounces, its restitution (decision 095), and how much it grips,
// its friction. The floor is of the world's own material, which does not bounce: where two
// materials touch, the larger bounce counts (decision 098).
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it.
// What is not physics (the three.js scene, the ball under the pointer, the test with no screen)
// is in ../kit. With ?measure in the address the page draws nothing and measures the bounce
// instead: see measure.ts.

import { Body, Ground, Material, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'
import { measure } from './measure.js'

const MOST = 300 // bodies at most
const DENSITY = 400 // kg/m³, about a light wood
const settings = {
  count: 60,
  balls: 0.7, // how many of the bodies are balls, from 0, none, to 1, all
  every: 0.5, // seconds between two bodies
  // how much each bounces: the share of the speed of meeting that comes back
  ballBounce: 0.8,
  crateBounce: 0.3,
  ballFriction: 0.8,
  crateFriction: 0.4,
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  if (new URLSearchParams(location.search).has('measure')) {
    await measure(device)
    return
  }
  // What the balls and the crates are made of: one material for as many bodies as are made of it.
  const rubber = new Material({
    friction: settings.ballFriction,
    restitution: settings.ballBounce,
  })
  const wood = new Material({
    friction: settings.crateFriction,
    restitution: settings.crateBounce,
  })
  const world = new World({
    device,
    ground: new Ground(), // a flat floor at y = 0: a world has none unless it is given
  })
  let hand: Hand | undefined
  let drops: Body[] = [] // the bodies that will fall, prepared at the start
  let released = 0 // how many bodies were let go
  let sinceLast = Number.POSITIVE_INFINITY // seconds since the last one

  /** The bodies are prepared, and come one by one: each is let go 4 m up, thrown a little aside. */
  const build = async () => {
    world.clear()
    hand?.join(world)
    const random = seeded(11) // the same bodies at every start
    drops = Array.from({ length: settings.count }, () => {
      const half = [0, 1, 2].map(() => 0.12 + random() * 0.2)
      const turn = [0, 1, 2, 3].map(() => random() * 2 - 1) as [number, number, number, number]
      const ball = random() < settings.balls
      return new Body({
        shape: ball ? { ball: half[0] } : { box: [half[0] * 2, half[1] * 2, half[2] * 2] },
        position: [(random() - 0.5) * 3, 4, (random() - 0.5) * 3],
        turn,
        velocity: [(random() - 0.5) * 2, 0, (random() - 0.5) * 2],
        density: DENSITY,
        material: ball ? rubber : wood,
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
    title: 'Balls and crates that bounce',
    expanded: window.innerWidth >= 600,
  })
  const again = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  // A material changed while the world runs: every body made of it follows from the next step.
  const unit = { min: 0, max: 1, step: 0.05 }
  pane.addBinding(settings, 'ballBounce', { label: 'balls bounce', ...unit }).on('change', () => {
    rubber.restitution = settings.ballBounce
  })
  pane.addBinding(settings, 'crateBounce', { label: 'crates bounce', ...unit }).on('change', () => {
    wood.restitution = settings.crateBounce
  })
  pane.addBinding(settings, 'ballFriction', { label: 'balls µ', ...unit }).on('change', () => {
    rubber.friction = settings.ballFriction
  })
  pane.addBinding(settings, 'crateFriction', { label: 'crates µ', ...unit }).on('change', () => {
    wood.friction = settings.crateFriction
  })
  pane
    .addBinding(settings, 'count', { label: 'bodies', min: 1, max: MOST, step: 1 })
    .on('change', again)
  pane
    .addBinding(settings, 'balls', { label: 'balls', min: 0, max: 1, step: 0.1 })
    .on('change', again)
  pane.addButton({ title: 'restart' }).on('click', restart)

  stage.start((seconds) => {
    hand?.move(seconds)
    letGo(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
