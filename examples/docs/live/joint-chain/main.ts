// A heavy ball at the end of a chain of twenty light links, let go from level. The links alone hear
// of the load late, one from the other, and come apart; one joint more, a tether from the hook to
// the ball, keeps them together (decision 136). The example of "Heavy loads on long chains", in the
// page "Joints" (docs/manual/joints.md).

import { Body, Ground, Joint, requestGPUDevice, type Vec3, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../../../debug/viewer.js'
import { bodiesView } from '../../../kit/bodies-view.js'
import { makeBox } from '../../../kit/box.js'
import { checked } from '../../../kit/check.js'
import { type Holding, holdWith } from '../../../kit/hold.js'
import { jointsView, type Mark, type Pose } from '../../../kit/joints-view.js'
import { oneAtATime } from '../../../kit/serial.js'
import { makeStage } from '../../../kit/stage.js'

const settings = {
  load: 1000, // kg, of the ball
  tether: false,
}
const LINKS = 20
const LINK = 0.1 // meters, from one joint to the next
const BALL = 0.2 // meters, the radius of the ball
const HOOK: Vec3 = [0, 3.2, 0]

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({ device, ground: new Ground() })
  let marks: Mark[] = []
  let chain: Body[] = []

  const build = async (holding?: Holding) => {
    world.clear()
    marks = []
    chain = []
    let before: Pose | undefined // nothing: the first link is joined to the world
    for (let k = 0; k <= LINKS; k++) {
      const last = k === LINKS
      const at: Vec3 = [HOOK[0] + k * LINK, HOOK[1], HOOK[2]]
      const position: Vec3 = [at[0] + (last ? BALL : LINK / 2), at[1], at[2]]
      const body = world.add(
        new Body({
          shape: last ? { ball: BALL } : { box: [LINK - 0.02, 0.03, 0.03] },
          position,
          mass: last ? settings.load : 1,
        }),
      )
      world.add(new Joint({ type: 'ball', a: before?.body, b: body, at }))
      // drawn from one body to the other: where the joint opens, it is a line
      const next: Pose = { body, position }
      marks.push({
        as: 'tube',
        from: { at, on: before },
        to: { at, on: next },
        radius: 0.012,
        color: 0xe4572e,
      })
      chain.push(body)
      before = next
    }
    if (settings.tether && before) {
      // never farther from the hook than the chain is long
      const limits = [0, LINKS * LINK + BALL] as const
      world.add(new Joint({ type: 'distance', b: before.body, from: HOOK, limits }))
    }
    holding?.join(world)
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(4, 0, { walls: false }).lines) // the floor, 8 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  let joints: ReturnType<typeof jointsView> | undefined
  const holding = holdWith(stage, world, () => chain)
  stage.look([0, 1.9, 0], [0.8, 2.4, 6])
  const restart = oneAtATime(async () => {
    await build(holding)
    bodies.again()
    if (joints) stage.view.remove(joints.group)
    joints = jointsView(stage.renderer, world, marks)
    stage.view.add(joints.group)
  }, showError)
  await restart() // again, with what the pointer moves

  const pane = new Pane({ title: 'A chain with a load', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'load', { label: 'load (kg)', min: 1, max: 1000, step: 1 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane.addBinding(settings, 'tether').on('change', () => restart())
  pane.addButton({ title: 'start again' }).on('click', () => restart())

  stage.start((seconds) => {
    if (world.isStarted) holding.move()
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
