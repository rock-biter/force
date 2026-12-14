// Materials on a slope: eight cubes of eight materials are let go side by side on a board that
// leans. A material says how much it grips, its friction (decision 100), and the friction of two
// things that touch is that of the pair: by default the root of the product of the two
// (decision 098). A cube slides where that number is less than the tangent of the lean, faster
// the less it grips, and stays where it is more.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it.
// What is not physics (the three.js scene, the ball under the pointer, the test with no screen)
// is in ../kit.

import { Body, Ground, Material, requestGPUDevice, Wall, World } from 'force-gpu'
import { BoxGeometry, GridHelper, Mesh, MeshBasicMaterial } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const SIDE = 0.6 // meters, of a cube
const APART = 1.1 // meters from a cube to the next
const LONG = 11 // meters, the board as it is drawn, from its foot to its top
const START = 9 // meters up the board, where the cubes are let go
const FOOT = 5 // meters along x, where the board meets the floor
const STOP = 12 // meters along x: a wall there stops the cubes that slide on over the floor
const settings = {
  lean: 25, // degrees
  board: 0.5, // µ of the board's material
  // µ of each cube's material, from one that hardly grips to one that grips a lot: the numbers
  // are for the eye, not from a table of real materials
  cubes: {
    ice: 0.02,
    teflon: 0.05,
    steel: 0.1,
    plastic: 0.2,
    wood: 0.3,
    leather: 0.5,
    concrete: 0.8,
    rubber: 1.2,
  },
}
const NAMES = Object.keys(settings.cubes) as (keyof typeof settings.cubes)[]
// The board in grey, then a color for each cube: from the blue of ice to the red of rubber.
const GREY = [0.55, 0.57, 0.6] as const
const COLORS = NAMES.map((_, k) => {
  const t = k / (NAMES.length - 1)
  return [0.2 + 0.75 * t, 0.55 - 0.3 * Math.abs(t - 0.4), 0.95 - 0.8 * t] as const
})

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  // The board and the floor are of the world's own material; each cube of one of its own.
  const world = new World({ device, ground: new Ground(), friction: settings.board })
  const materials = NAMES.map((name) => new Material({ friction: settings.cubes[name] }))
  let hand: Hand | undefined
  // What is drawn of the board, which for the world is a plane with no end: a thin slab, its top
  // on the plane, with lines a meter apart.
  const wide = NAMES.length * APART + 1
  const board = new Mesh(
    new BoxGeometry(LONG, 0.04, LONG).translate(0, -0.03, 0),
    new MeshBasicMaterial({ color: 0xc2c4c8 }),
  )
  board.add(new GridHelper(LONG, LONG, 0x888888, 0x9a9a9a))
  // and of the wall that stops the cubes, a low curb
  const curb = new Mesh(new BoxGeometry(0.1, 0.5, wide), new MeshBasicMaterial({ color: 0xa8aaae }))
  curb.position.set(STOP + 0.05, 0.25, 0)

  /** The board, leaning down toward +x, and the cubes in a row near its top. */
  const build = async () => {
    world.clear()
    hand?.join(world)
    const lean = (settings.lean * Math.PI) / 180
    // The way up the board and the way out of it. The board is a wall: a plane with no end, said
    // as three.js says a Plane, a normal and a constant. It meets the floor at x = FOOT.
    const up = [-Math.cos(lean), Math.sin(lean)]
    const out = [Math.sin(lean), Math.cos(lean)]
    world.add(new Wall({ normal: [out[0], out[1], 0], constant: -out[0] * FOOT }))
    world.add(new Wall({ normal: [-1, 0, 0], constant: STOP }))
    // each cube lies on the board, turned as the board leans: about the z axis, as a quaternion
    const turn: [number, number, number, number] = [0, 0, Math.sin(-lean / 2), Math.cos(-lean / 2)]
    const above = SIDE / 2 + 0.002
    materials.forEach((material, k) => {
      world.add(
        new Body({
          shape: { box: [SIDE, SIDE, SIDE] },
          position: [
            FOOT + up[0] * START + out[0] * above,
            up[1] * START + out[1] * above,
            (k - (materials.length - 1) / 2) * APART,
          ],
          turn,
          density: 400,
          material,
        }),
      )
    })
    await world.init()
    // the board as it is drawn: its foot on the floor, its top up the slope
    board.rotation.z = -lean
    board.position.set(FOOT + (up[0] * LONG) / 2, (up[1] * LONG) / 2, 0)
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device)
  const bodies = bodiesView(stage.renderer, world, { hand: false, palette: [GREY, ...COLORS] })
  stage.view.add(bodies.group, board, curb)
  hand = makeHand(stage)
  stage.look([4, 1.5, 0], [13, 7, 14])
  const restart = oneAtATime(build, showError)
  await restart() // again, with the hand

  const pane = new Pane({ title: 'Materials on a slope', expanded: window.innerWidth >= 600 })
  const again = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  pane
    .addBinding(settings, 'lean', { label: 'lean °', min: 0, max: 45, step: 1 })
    .on('change', again)
  // A material changed while the world runs: what is made of it follows from the next step. The
  // cubes start again from the top, to compare them.
  pane
    .addBinding(settings, 'board', { label: 'board µ', min: 0, max: 1.5, step: 0.01 })
    .on('change', (event) => {
      world.set({ friction: settings.board })
      again(event)
    })
  const folder = pane.addFolder({ title: 'cubes µ' })
  NAMES.forEach((name, k) => {
    folder
      .addBinding(settings.cubes, name, { label: name, min: 0, max: 1.5, step: 0.01 })
      .on('change', (event) => {
        materials[k].friction = settings.cubes[name]
        again(event)
      })
  })
  pane.addButton({ title: 'restart' }).on('click', restart)

  stage.start((seconds) => {
    hand?.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
