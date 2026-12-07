// Five ropes held at both ends, 6 m apart: laid out straight, they can only sag by stretching. How
// much their springs give decides how far they sag; their damping, how fast the swing along them
// dies; the passes over the springs in each substep, how close they get to their length. The
// example of the page "Springs" (docs/manual/springs.md).

import { Ground, Rope, requestGPUDevice, World } from 'force-gpu'
import { Color } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { RopeView } from '../../../debug/rope.js'
import { showError } from '../../../debug/viewer.js'
import { makeBox } from '../../../kit/box.js'
import { checked } from '../../../kit/check.js'
import { oneAtATime } from '../../../kit/serial.js'
import { makeStage } from '../../../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle: a particle every 20 cm along a rope
const ROPES = 5
const settings = {
  give: 0.3, // how much a spring gives, in millimeters per newton: 0 is a rod
  damping: 0, // how fast a spring's own swing dies: 0 never, 1 with no bounce
  mass: 1, // kg, of each particle
  springRounds: 3, // passes over the springs in each substep
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })
  world.particles?.set({ springRounds: settings.springRounds })
  const box = makeBox(4, 4, { walls: false })
  let length = 0 // particles in a rope

  const build = async () => {
    world.clear()
    for (let k = 0; k < ROPES; k++) {
      const z = (k - (ROPES - 1) / 2) * 0.6
      const rope = new Rope({
        from: [-3, 3, z],
        to: [3, 3, z],
        give: settings.give,
        damping: settings.damping,
        mass: settings.mass,
      })
      // held at both ends, where they start
      world.add(rope.pinStart().pinEnd())
    }
    await world.init()
    length = world.particles ? world.particles.count / ROPES : 0
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(box.lines)
  // The ropes as cylinders: ring k of rope r is the particle named r × length + k, found in the
  // world's register, since the world keeps its particles in another order.
  let view: RopeView | undefined
  const redraw = () => {
    if (view) {
      stage.view.remove(view.mesh)
      view.dispose()
    }
    const particles = world.particles
    if (!particles?.buffer || !particles.registerBuffer) return
    view = new RopeView(
      stage.renderer,
      {
        particleCount: particles.count,
        positionBuffer: particles.buffer,
        registerBuffer: particles.registerBuffer,
        length,
      },
      new Color('#f2d16b'),
      'cylinder',
    )
    view.thickness.value = 2 * RADIUS
    stage.view.add(view.mesh)
  }
  redraw()
  stage.look([0, 2, 0], [5, 4, 7])
  const restart = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)

  // Give, damping and mass are each spring's and particle's own, from the start: a change starts
  // the ropes again. The passes are the world's, and change at once.
  const pane = new Pane({ title: "A rope's give", expanded: window.innerWidth >= 600 })
  const again = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  pane
    .addBinding(settings, 'give', { label: 'give (mm/N)', min: 0, max: 2, step: 0.05 })
    .on('change', again)
  pane
    .addBinding(settings, 'damping', { label: 'damping', min: 0, max: 1, step: 0.05 })
    .on('change', again)
  pane
    .addBinding(settings, 'mass', { label: 'mass (kg)', min: 0.1, max: 10, step: 0.1 })
    .on('change', again)
  pane
    .addBinding(settings, 'springRounds', { label: 'spring rounds', min: 1, max: 12, step: 1 })
    .on('change', () => world.particles?.set({ springRounds: settings.springRounds }))
  pane.addButton({ title: 'start again' }).on('click', restart)

  stage.start((seconds) => world.update(seconds))
}

start().catch(showError)
