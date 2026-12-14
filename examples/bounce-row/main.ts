// A row of balls that bounce: eight balls of eight materials are let go together from one
// height. A material says how much it bounces, its restitution (decisions 095 and 100): the share
// of the speed a thing meets the floor with that it leaves it with. So a ball comes back to
// that number squared, times the height it fell from: with 0.5, to a quarter. The floor does not
// bounce: of two materials that touch, the larger bounce counts (decision 098).
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it.
// What is not physics (the three.js scene, the ball under the pointer, the test with no screen)
// is in ../kit.

import { Body, Ground, Material, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.3 // meters
const APART = 1 // meters between two balls
const settings = {
  height: 4, // meters, from the floor to the bottom of a ball
  again: 6, // seconds after which the balls are let go again; 0, never
  // how much each ball's material bounces, from not at all to nearly all: the numbers are for
  // the eye, not from a table of real materials
  balls: {
    clay: 0,
    lead: 0.2,
    wood: 0.4,
    leather: 0.5,
    plastic: 0.6,
    steel: 0.7,
    glass: 0.8,
    rubber: 0.95,
  },
}
const NAMES = Object.keys(settings.balls) as (keyof typeof settings.balls)[]
// The world's own material in grey, then a color for each ball: from blue, no bounce, to red.
const GREY = [0.55, 0.57, 0.6] as const
const COLORS = NAMES.map((_, k) => {
  const t = k / (NAMES.length - 1)
  return [0.2 + 0.75 * t, 0.55 - 0.3 * Math.abs(t - 0.4), 0.95 - 0.8 * t] as const
})

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({ device, ground: new Ground() })
  const materials = NAMES.map((name) => new Material({ restitution: settings.balls[name] }))
  let hand: Hand | undefined

  /** The balls in a row, all at one height, at rest. */
  const build = async () => {
    world.clear()
    hand?.join(world)
    materials.forEach((material, k) => {
      world.add(
        new Body({
          shape: { ball: RADIUS },
          position: [(k - (materials.length - 1) / 2) * APART, settings.height + RADIUS, 0],
          density: 400,
          material,
        }),
      )
    })
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device)
  const bodies = bodiesView(stage.renderer, world, { hand: false, palette: [GREY, ...COLORS] })
  stage.view.add(bodies.group)
  hand = makeHand(stage)
  stage.look([0, 2, 0], [0, 3, 11])
  const restart = oneAtATime(build, showError)
  await restart() // again, with the hand

  const pane = new Pane({ title: 'A row of balls that bounce', expanded: window.innerWidth >= 600 })
  const again = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  pane
    .addBinding(settings, 'height', { label: 'height m', min: 0.5, max: 6, step: 0.1 })
    .on('change', again)
  // A material changed while the world runs: the ball made of it follows from the next step.
  const folder = pane.addFolder({ title: 'balls bounce' })
  NAMES.forEach((name, k) => {
    folder
      .addBinding(settings.balls, name, { label: name, min: 0, max: 1, step: 0.05 })
      .on('change', () => {
        materials[k].restitution = settings.balls[name]
      })
  })
  pane.addBinding(settings, 'again', { label: 'again every (s)', min: 0, max: 20, step: 1 })
  pane.addButton({ title: 'drop again' }).on('click', restart)

  let since = 0 // seconds since the balls were let go
  stage.start((seconds) => {
    since += seconds
    if (settings.again > 0 && since > settings.again) {
      since = 0
      restart()
    }
    hand?.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
