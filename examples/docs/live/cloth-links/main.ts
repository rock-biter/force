// A cloth held by its two top corners. With 4 links a particle, to its neighbours along its row and
// its column, nothing keeps a square from slanting into a diamond, and the cloth slides into a
// narrow V. The diagonals of 8 links keep the squares square. The links two places along of 12
// resist folding: how much, the fold give says. The example of the page "Springs"
// (docs/manual/springs.md).

import { Cloth, Ground, requestGPUDevice, World } from 'force-gpu'
import { Color } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { ClothView } from '../../../debug/cloth.js'
import { showError } from '../../../debug/viewer.js'
import { makeBox } from '../../../kit/box.js'
import { checked } from '../../../kit/check.js'
import { oneAtATime } from '../../../kit/serial.js'
import { makeStage } from '../../../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle: a particle every 20 cm
const settings = {
  links: 4 as 4 | 8 | 12, // links of each particle: 4 first, to see what the others hold
  give: 0, // how much a link gives, in millimeters per newton: 0 is a rod
  bendGive: 1, // how much a link against folding gives, in millimeters per newton
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })
  const box = makeBox(4, 4, { walls: false })
  let cloth: Cloth | undefined

  const build = async () => {
    world.clear()
    // 24 particles across and 16 down, upright, its middle 3 m up: as a PlaneGeometry would be
    cloth = new Cloth({
      columns: 24,
      rows: 16,
      position: [0, 3, 0],
      links: settings.links,
      give: settings.give,
      bendGive: settings.bendGive,
    })
    world.add(cloth.pin(0, 0).pin(23, 0)) // the two top corners
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(box.lines)
  // The cloth as a surface through its particles: vertex i of a PlaneGeometry is particle
  // `cloth.first + i`, found in the world's register.
  let view: ClothView | undefined
  const redraw = () => {
    if (view) {
      stage.view.remove(view.mesh)
      view.dispose()
    }
    const particles = world.particles
    if (!cloth || !particles?.buffer || !particles.registerBuffer) return
    view = new ClothView(
      stage.renderer,
      {
        particleCount: particles.count,
        positionBuffer: particles.buffer,
        registerBuffer: particles.registerBuffer,
        columns: cloth.columns,
        rows: cloth.rows,
        first: cloth.first,
      },
      new Color('#4ea3ff'),
      'surface',
    )
    stage.view.add(view.mesh)
  }
  redraw()
  stage.look([0, 2, 0], [4, 3, 8])
  const restart = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)

  // Each link keeps its give from the start: a change starts the cloth again.
  const pane = new Pane({ title: "A cloth's links", expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'links', {
      label: 'links',
      options: {
        'along the sides, 4': 4,
        'and the diagonals, 8': 8,
        'and against folding, 12': 12,
      },
    })
    .on('change', () => restart())
  pane
    .addBinding(settings, 'give', { label: 'give (mm/N)', min: 0, max: 1, step: 0.05 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane
    .addBinding(settings, 'bendGive', { label: 'fold give (mm/N)', min: 0, max: 20, step: 0.5 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane.addButton({ title: 'start again' }).on('click', restart)

  stage.start((seconds) => world.update(seconds))
}

start().catch(showError)
