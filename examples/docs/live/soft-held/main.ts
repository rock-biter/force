// Soft bodies held by rigid ones (decision 135): a post of jelly on a plate that the page slides to
// and fro, a post on the back of a crate that can be pushed about, and a crate that hangs from a
// jelly. The jelly follows the body that holds it, weighs on it and pulls it back. The example of
// "Holding it by a rigid body", in the page "Soft body and ties" (docs/manual/api-soft-body.md).

import { Body, Ground, requestGPUDevice, SoftBody, World } from 'force-gpu'
import { normalView, vec3 } from 'three/tsl'
import { BoxGeometry, Color, Mesh, MeshBasicNodeMaterial } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { shade } from '../../../debug/particles.js'
import { showError } from '../../../debug/viewer.js'
import { bodiesView } from '../../../kit/bodies-view.js'
import { makeBox } from '../../../kit/box.js'
import { checked } from '../../../kit/check.js'
import { type Hand, makeHand } from '../../../kit/hand.js'
import { oneAtATime } from '../../../kit/serial.js'
import { type SoftSkin, softView } from '../../../kit/soft-view.js'
import { makeStage } from '../../../kit/stage.js'

const settings = {
  stiffness: 150, // of the jellies, in kilopascals
  firmness: 0, // how much each is pulled back as a whole, 0 to 1
  crate: 60, // kg, of each crate
  slide: 0.8, // meters, how far the plate goes to each side
}

/** The plate as it is drawn: `bodiesView` leaves out the bodies that the page moves. */
function drawnPlate(): Mesh {
  const material = new MeshBasicNodeMaterial()
  const tint = new Color(0x9aa0a6)
  // as the ball under the pointer is colored: ../../../kit/hand.ts
  material.colorNode = vec3(tint.r, tint.g, tint.b).mul(shade(normalView).diffuse)
  return new Mesh(new BoxGeometry(0.8, 0.1, 0.8), material)
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({ device, ground: new Ground() })
  let hand: Hand | undefined
  let skins: SoftSkin[] = []
  let plate: Body
  const drawn = drawnPlate()
  let time = 0 // seconds, of the plate's way

  /** A post of jelly 24 cm wide, its middle at a place. */
  const post = (position: [number, number, number], tall: number, color: number) => {
    const body = new SoftBody({
      shape: { box: [0.24, tall, 0.24] },
      cell: 0.08,
      position,
      stiffness: settings.stiffness,
      firmness: settings.firmness,
    })
    skins.push({ body, geometry: new BoxGeometry(0.24, tall, 0.24, 6, 20, 6), color })
    return world.add(body)
  }

  const build = async () => {
    world.clear()
    skins = []
    time = 0
    // a plate that only the page moves, and the lowest 5 cm of a post on it
    plate = world.add(
      new Body({ type: 'kinematic', shape: { box: [0.8, 0.1, 0.8] }, position: [-1.6, 0.2, 0] }),
    )
    post([-1.6, 0.6, 0], 0.7, 0xf25c54).pin((_x, y) => y < -0.3, plate)
    // a crate, and a post on its back: together they weigh the two masses
    const crate = world.add(
      new Body({ shape: { box: [0.6, 0.3, 0.6] }, position: [0, 0.15, 0], mass: settings.crate }),
    )
    post([0, 0.65, 0], 0.7, 0xf7b267).pin((_x, y) => y < -0.3, crate)
    // a post held in the air by its top, and a crate held by its foot
    const load = world.add(
      new Body({ shape: { box: [0.4, 0.4, 0.4] }, position: [1.6, 0.7, 0], mass: settings.crate }),
    )
    post([1.6, 1.3, 0], 0.8, 0x4d9de0)
      .pin((_x, y) => y > 0.35)
      .pin((_x, y) => y < -0.35, load)
    hand?.join(world) // the ball under the pointer: after the others, see ../../../kit/hand.ts
    await world.init()
  }
  /** The plate, to and fro once every two seconds. */
  const slide = (seconds: number) => {
    time += seconds
    const z = settings.slide * Math.sin(Math.PI * time)
    plate.moveTo([-1.6, 0.2, z])
    drawn.position.set(-1.6, 0.2, z)
  }
  await build()
  if (await checked(world, slide)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(4, 0, { walls: false }).lines) // the floor, 8 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group, drawn)
  let jellies = softView(stage.renderer, world, skins)
  stage.view.add(jellies)
  hand = makeHand(stage, 0.3)
  stage.look([0, 0.7, 0], [2.5, 2.6, 5])
  const restart = oneAtATime(async () => {
    await build()
    bodies.again()
    stage.view.remove(jellies)
    jellies = softView(stage.renderer, world, skins)
    stage.view.add(jellies)
  }, showError)
  await restart() // again, with the hand

  const pane = new Pane({ title: 'Jellies held by bodies', expanded: window.innerWidth >= 600 })
  const again = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  pane
    .addBinding(settings, 'stiffness', { label: 'stiffness (kPa)', min: 50, max: 1000, step: 10 })
    .on('change', again)
  pane
    .addBinding(settings, 'firmness', { label: 'firmness', min: 0, max: 1, step: 0.05 })
    .on('change', again)
  pane
    .addBinding(settings, 'crate', { label: 'crates (kg)', min: 5, max: 200, step: 5 })
    .on('change', again)
  pane.addBinding(settings, 'slide', { label: 'slide (m)', min: 0, max: 1.5, step: 0.05 })
  pane.addButton({ title: 'start again' }).on('click', restart)

  stage.start((seconds) => {
    hand?.move(seconds)
    slide(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
