// A table and an arm that the page turns: two kinematic bodies, with `turnTo` (decision 138). The
// table carries crates by friction alone, until it turns too fast to hold them: the farther from
// the middle, the sooner. Two weights hang from the ends of the arm, and swing out as it turns.
// The example of "Turning it", in the page "Rigid bodies" (docs/manual/rigid-bodies.md).

import { Body, Ground, Hull, Joint, requestGPUDevice, World } from 'force-gpu'
import { normalView, vec3 } from 'three/tsl'
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  Quaternion,
  Vector3,
} from 'three/webgpu'
import { Pane } from 'tweakpane'
import { shade } from '../../../debug/particles.js'
import { showError } from '../../../debug/viewer.js'
import { bodiesView } from '../../../kit/bodies-view.js'
import { makeBox } from '../../../kit/box.js'
import { checked } from '../../../kit/check.js'
import { oneAtATime } from '../../../kit/serial.js'
import { makeStage } from '../../../kit/stage.js'

const settings = {
  speed: 1.5, // radians a second: a turn in 4.2 s
  friction: 0.5, // of everything
}

const TABLE = { radius: 1.6, thick: 0.12, height: 0.5 } // meters
const ARM = { length: 1.8, thick: 0.08, height: 2.3 }
const CRATE = 0.22
const UP = new Vector3(0, 1, 0)

/** A body the page moves, as it is drawn: `bodiesView` leaves those out. */
function drawn(geometry: BufferGeometry, color: number, height: number): Mesh {
  const material = new MeshBasicNodeMaterial()
  const tint = new Color(color)
  material.colorNode = vec3(tint.r, tint.g, tint.b).mul(shade(normalView).diffuse)
  const mesh = new Mesh(geometry, material)
  mesh.position.y = height
  return mesh
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({ device, ground: new Ground() })

  const disc = new CylinderGeometry(TABLE.radius, TABLE.radius, TABLE.thick, 16)
  const round = new Hull(disc.getAttribute('position').array)
  const table = new Body({
    type: 'kinematic',
    shape: { hull: round },
    position: [0, TABLE.height, 0],
  })
  const arm = new Body({
    type: 'kinematic',
    shape: { box: [ARM.length, ARM.thick, ARM.thick] },
    position: [0, ARM.height, 0],
  })
  const tableMesh = drawn(disc, 0x9aa0a6, TABLE.height)
  const armMesh = drawn(new BoxGeometry(ARM.length, ARM.thick, ARM.thick), 0x9aa0a6, ARM.height)

  let angle = 0 // radians, of the table and of the arm
  let speed = 0 // radians a second: it goes to what the panel says little by little
  const turned = new Quaternion()

  const build = async () => {
    world.clear()
    world.set({ friction: settings.friction })
    angle = 0
    speed = 0
    turn(0)
    const top = TABLE.height + TABLE.thick / 2 + CRATE / 2
    for (const [radius, many] of [
      [0.4, 3],
      [0.85, 6],
      [1.3, 9],
    ]) {
      for (let k = 0; k < many; k++) {
        const a = (k / many) * 2 * Math.PI
        world.add(
          new Body({
            shape: { box: [CRATE, CRATE, CRATE] },
            position: [radius * Math.cos(a), top, radius * Math.sin(a)],
          }),
        )
      }
    }
    // each weight is a capsule 80 cm long, held at its top
    for (const side of [-1, 1]) {
      const x = (side * ARM.length) / 2
      const weight = world.add(
        new Body({ shape: { capsule: [0.06, 0.68] }, position: [x, ARM.height - 0.4, 0] }),
      )
      world.add(new Joint({ type: 'ball', a: arm, b: weight, at: [x, ARM.height, 0] }))
    }
    world.add(table)
    world.add(arm)
    await world.init()
  }

  /** Turns the table and the arm on, for a frame of so many seconds. */
  const turn = (seconds: number) => {
    const most = seconds * 1 // at most 1 radian a second more, or less, in a second
    speed += Math.max(-most, Math.min(most, settings.speed - speed))
    angle += speed * seconds
    const to = turned.setFromAxisAngle(UP, angle).toArray()
    table.turnTo(to)
    arm.turnTo(to)
  }

  await build()
  if (await checked(world, turn)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(4, 0, { walls: false }).lines) // the floor, 8 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group, tableMesh, armMesh)
  stage.look([0, 0.9, 0], [2.6, 3, 4.6])
  const restart = oneAtATime(async () => {
    await build()
    bodies.again()
  }, showError)

  const pane = new Pane({ title: 'A table that turns', expanded: window.innerWidth >= 600 })
  pane.addBinding(settings, 'speed', { label: 'speed (rad/s)', min: -5, max: 5, step: 0.1 })
  pane
    .addBinding(settings, 'friction', { min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ friction: settings.friction }))
  pane.addButton({ title: 'start again' }).on('click', restart)

  stage.start((seconds) => {
    turn(seconds)
    world.update(seconds)
    // The crates are drawn as the last step left them, a little before now: so are these two.
    turned.setFromAxisAngle(UP, angle - speed * world.alpha * world.step)
    tableMesh.quaternion.copy(turned)
    armMesh.quaternion.copy(turned)
    bodies.draw()
  })
}

start().catch(showError)
