// Soft toys: doughnuts, balls and blocks made with three.js, each drawn as a smooth mesh that
// bends. The physics is a `SoftBody` given the surface of the mesh as its `shape`: the engine
// covers it with a lattice of cubes, each a piece of a rubber-like material (decision 132), and
// things meet it on the surface itself. The mesh is tied to the body with `body.skin`, and drawn
// where the nodes of the lattice are: ../kit/soft-view.ts. No particle in this world.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it. What is
// not physics (the three.js scene, the ball under the pointer, the test with no screen) is in
// ../kit.

import { Ground, requestGPUDevice, SoftBody, World } from 'force-gpu'
import { BoxGeometry, type BufferGeometry, Quaternion, SphereGeometry, TorusGeometry } from 'three'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { type SoftSkin, softView } from '../kit/soft-view.js'
import { makeStage } from '../kit/stage.js'

const COLORS = [0xf25c54, 0xf7b267, 0x4d9de0, 0x7bc950, 0xb388eb, 0xf49cbb]
const settings = {
  toys: 24,
  stiffness: 150, // of the material, in kilopascals: 30 is a jelly, 300 a firm gel
  volume: 1, // how much it keeps its volume, 0 to 1
  firmness: 0, // how much the body is pulled back as a whole, 0 to 1
  damping: 0.5, // how fast its wobble dies, 0 to 1
}

/** The shapes: each a closed surface. */
const SHAPES: (() => BufferGeometry)[] = [
  () => new TorusGeometry(0.34, 0.17, 16, 40),
  () => new SphereGeometry(0.36, 32, 20),
  () => new BoxGeometry(0.64, 0.4, 0.48, 8, 5, 6),
]

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({ device, ground: new Ground() })
  let hand: Hand | undefined
  let skins: SoftSkin[] = []

  /** The scene: toys in layers over the floor, each turned its own way. */
  const build = async () => {
    world.clear()
    skins = []
    const random = seeded(5) // the same scene at every start
    const wide = Math.max(Math.ceil(Math.sqrt(settings.toys / 3)), 2)
    for (let i = 0; i < settings.toys; i++) {
      const position: [number, number, number] = [
        ((i % wide) - (wide - 1) / 2) * 1.1 + (random() - 0.5) * 0.2,
        0.6 + Math.floor(i / (wide * wide)) * 0.9,
        ((Math.floor(i / wide) % wide) - (wide - 1) / 2) * 1.1 + (random() - 0.5) * 0.2,
      ]
      const turn = new Quaternion(random() - 0.5, random() - 0.5, random() - 0.5, 1).normalize()
      const geometry = SHAPES[i % SHAPES.length]()
      const body = world.add(
        new SoftBody({
          // the surface as three.js made it, around the origin: the body puts it in its place, and
          // the mesh is drawn on the body from the same points
          shape: {
            surface: {
              positions: geometry.getAttribute('position').array,
              indices: geometry.index?.array,
            },
          },
          position,
          turn: [turn.x, turn.y, turn.z, turn.w],
          stiffness: settings.stiffness,
          volume: settings.volume,
          firmness: settings.firmness,
          damping: settings.damping,
        }),
      )
      skins.push({ body, geometry, color: COLORS[i % COLORS.length] })
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(12, 0, { walls: false }).lines) // the floor, 24 m wide, with no walls
  let toys = softView(stage.renderer, world, skins)
  stage.view.add(toys)
  hand = makeHand(stage)
  stage.look([0, 0.6, 0], [3.5, 3, 5])
  const again = oneAtATime(async () => {
    await build()
    stage.view.remove(toys)
    toys = softView(stage.renderer, world, skins)
    stage.view.add(toys)
  }, showError)
  await again() // again, with the hand

  const pane = new Pane({ title: 'Soft toys', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  pane.addBinding(settings, 'toys', { min: 1, max: 80, step: 1 }).on('change', onLast)
  pane
    .addBinding(settings, 'stiffness', { label: 'stiffness (kPa)', min: 10, max: 1000, step: 10 })
    .on('change', onLast)
  pane.addBinding(settings, 'volume', { min: 0, max: 1, step: 0.1 }).on('change', onLast)
  pane.addBinding(settings, 'firmness', { min: 0, max: 1, step: 0.1 }).on('change', onLast)
  pane.addBinding(settings, 'damping', { min: 0, max: 1, step: 0.05 }).on('change', onLast)
  pane.addBinding(hand, 'radius', { label: 'ball (m)', min: 0.2, max: 1.5, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', again)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    hand?.move(seconds)
    world.update(seconds)
  })
}

start().catch(showError)
