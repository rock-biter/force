// One hinge, and what it can do with the turn it leaves free (decision 136): nothing, resist, turn by
// itself, or come back to a place, with two ends to how far it goes. All of it changes while the
// world runs, with `joint.set`. The example of "Limits, motors, springs, friction", in the page
// "Joints" (docs/manual/joints.md).

import { Body, Ground, Joint, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../../../debug/viewer.js'
import { bodiesView } from '../../../kit/bodies-view.js'
import { makeBox } from '../../../kit/box.js'
import { checked } from '../../../kit/check.js'
import { type Holding, holdWith } from '../../../kit/hold.js'
import { jointsView } from '../../../kit/joints-view.js'
import { oneAtATime } from '../../../kit/serial.js'
import { makeStage } from '../../../kit/stage.js'

type Drive = 'nothing' | 'friction' | 'motor' | 'motor to a place' | 'spring'
const settings = {
  drive: 'spring' as Drive,
  friction: 5, // newton meters
  speed: 1.5, // of the motor, in radians a second
  frequency: 0.5, // of the spring, in swings a second
  damping: 0.2,
  ends: true, // whether it stops at 100° each way
  angle: 0, // degrees, read from the GPU
}
const HINGES = [-0.45, 1.1, 0] as const
const OPEN = (100 * Math.PI) / 180

/** What drives the door, as `Joint.set` takes it: one of the three takes the place of another. */
function driveOf() {
  switch (settings.drive) {
    case 'friction':
      return { friction: settings.friction, motor: false, spring: false } as const
    case 'motor':
      return { motor: { speed: settings.speed, maxForce: 60 } }
    case 'motor to a place':
      return { motor: { speed: settings.speed, to: 1, maxForce: 60 } } // 57°
    case 'spring':
      return { spring: { frequency: settings.frequency, damping: settings.damping, to: 0 } }
    default:
      return { friction: 0, motor: false, spring: false } as const
  }
}
const endsOf = () => (settings.ends ? ([-OPEN, OPEN] as const) : undefined)

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({ device, ground: new Ground() })
  let door: Body
  let hinge: Joint

  const build = async (holding?: Holding) => {
    world.clear()
    // the post is only to be looked at: the hinge holds the door to the world
    world.add(
      new Body({ type: 'fixed', shape: { box: [0.1, 2.3, 0.1] }, position: [-0.53, 1.15, 0] }),
    )
    door = world.add(
      new Body({
        shape: { box: [0.9, 2, 0.05] },
        position: [0, 1.1, 0],
        mass: 20,
        spin: [0, 2, 0],
        velocity: [0, 0, -0.9], // its middle turns about the hinges, 45 cm away
      }),
    )
    hinge = world.add(
      new Joint({ type: 'hinge', b: door, at: HINGES, axis: [0, 1, 0], limits: endsOf() }),
    )
    hinge.set(driveOf())
    holding?.join(world)
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(3, 0, { walls: false }).lines) // the floor, 6 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  let pin: ReturnType<typeof jointsView> | undefined
  const holding = holdWith(stage, world, () => [door])
  stage.look([0, 1, 0], [1.6, 2.2, 3.6])
  const restart = oneAtATime(async () => {
    await build(holding)
    bodies.again()
    if (pin) stage.view.remove(pin.group)
    pin = jointsView(stage.renderer, world, [
      {
        as: 'tube',
        from: { at: [HINGES[0], 0.05, 0] },
        to: { at: [HINGES[0], 2.15, 0] },
        radius: 0.035,
        color: 0xe4572e,
      },
    ])
    stage.view.add(pin.group)
  }, showError)
  await restart() // again, with what the pointer moves

  const pane = new Pane({ title: 'A door', expanded: window.innerWidth >= 600 })
  const drives: Drive[] = ['nothing', 'friction', 'motor', 'motor to a place', 'spring']
  const drive = pane.addBinding(settings, 'drive', {
    options: Object.fromEntries(drives.map((each) => [each, each])),
  })
  const numbers = {
    friction: pane.addBinding(settings, 'friction', { label: 'friction (N·m)', min: 0, max: 40 }),
    speed: pane.addBinding(settings, 'speed', { label: 'speed (rad/s)', min: -5, max: 5 }),
    frequency: pane.addBinding(settings, 'frequency', {
      label: 'frequency (Hz)',
      min: 0.1,
      max: 5,
    }),
    damping: pane.addBinding(settings, 'damping', { min: 0, max: 1 }),
  }
  /** Only the numbers of the drive that is chosen. */
  const show = () => {
    const { drive } = settings
    numbers.friction.hidden = drive !== 'friction'
    numbers.speed.hidden = !drive.startsWith('motor')
    numbers.frequency.hidden = drive !== 'spring'
    numbers.damping.hidden = drive !== 'spring'
  }
  show()
  for (const each of [drive, ...Object.values(numbers)]) {
    each.on('change', () => {
      show()
      hinge.set(driveOf())
    })
  }
  pane
    .addBinding(settings, 'ends', { label: 'stops at 100°' })
    .on('change', () => hinge.set({ limits: endsOf() }))
  const angle = pane.addBinding(settings, 'angle', {
    readonly: true,
    label: 'angle (°)',
    format: (value) => value.toFixed(0),
  })
  pane.addButton({ title: 'start again' }).on('click', restart)

  let reading = false
  stage.start((seconds) => {
    if (world.isStarted) holding.move()
    world.update(seconds)
    bodies.draw()
    if (reading) return
    reading = true
    hinge.read().then((now) => {
      if (now) settings.angle = (now.value * 180) / Math.PI
      angle.refresh()
      reading = false
    }, showError)
  })
}

start().catch(showError)
