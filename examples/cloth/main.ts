// A cloth: particles joined to their neighbours by springs, twice as wide as it is tall, held by its
// top row. It starts flat and leaning 20 degrees, so it swings, and folds around the ball under the
// pointer, 4 m up.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, adds a `Cloth` (decision 082), the walls of the box and the hand, starts it
// and calls `update` at every frame. What is not physics (the three.js scene, the ball under the
// pointer, the test with no screen) is in ../kit.

import { Cloth, Ground, requestGPUDevice, World } from 'force-gpu'
import { Color } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { type ClothLook, ClothView } from '../debug/cloth.js'
import { showError } from '../debug/viewer.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const LEAN = Math.PI / 9 // how far from straight down the cloth starts: 20 degrees
const BOTTOM = 1.5 // meters: how high its bottom edge would be, hanging straight
const SMALLEST = 8 // meters from the middle of the box to each wall, for a small cloth
const settings = {
  particles: 10000,
  heaviest: 1, // kg: every particle 1 kg, or from 1 to 10 kg by chance
  links: 12 as 4 | 8 | 12, // springs for each particle
  give: 0, // how much a spring gives, in mm per newton: 0 is a rod
  bendGive: 1, // how much a link against folding gives, in mm per newton
  damping: 0, // how fast a spring's own swing dies: 0 never, 1 with no bounce
  springRounds: 4, // passes over the springs in a substep
  drag: 0.5, // how fast the air slows a particle, in 1 / s
  friction: 0.15,
  look: 'particles' as 'particles' | ClothLook, // how it is drawn
  thickness: RADIUS, // meters: of a cloth drawn as a slab
}

/** The rows of the largest cloth twice as wide as tall that has at most so many particles. */
const rowsOf = (particles: number) => Math.max(Math.floor(Math.sqrt(particles / 2)), 1)
/** How high its top row is: its bottom edge 1.5 m up when it hangs straight, where the ball reaches. */
const topOf = (rows: number) => BOTTOM + rows * 2 * RADIUS
/** Half the side of the box, and its height: 2 m more than the cloth reaches across, and 1 m above it. */
const boxFor = (particles: number) => {
  const rows = rowsOf(particles)
  const across = Math.max((2 * rows - 1) * RADIUS, (rows - 1) * Math.sin(LEAN) * 2 * RADIUS)
  return {
    half: Math.max(SMALLEST, Math.ceil(across + 2)),
    height: Math.max(9, Math.ceil(topOf(rows) + 1)),
  }
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(),
    particles: { radius: RADIUS, friction: settings.friction },
  })
  world.particles?.set({ drag: settings.drag, springRounds: settings.springRounds })
  let size = boxFor(settings.particles)
  let box = makeBox(size.half, size.height)
  let hand: Hand | undefined
  let cloth: Cloth | undefined

  /** The cloth, as large as the particles make it, held by its top row. */
  const build = async () => {
    world.clear()
    size = boxFor(settings.particles)
    box = makeBox(size.half, size.height)
    world.add(...box.walls(false)) // the floor is the world's ground
    const random = seeded(4) // the same masses at every start
    const rows = rowsOf(settings.particles)
    // Made upright, as a PlaneGeometry, then leaned back around X: its middle row is where a
    // middle row of a cloth hanging from the top at that slant is.
    const middle = ((rows - 1) / 2) * 2 * RADIUS
    cloth = world.add(
      new Cloth({
        columns: 2 * rows,
        rows,
        position: [0, topOf(rows) - middle * Math.cos(LEAN), middle * Math.sin(LEAN)],
        turn: [-Math.sin(LEAN / 2), 0, 0, Math.cos(LEAN / 2)],
        links: settings.links,
        give: settings.give,
        bendGive: settings.bendGive,
        damping: settings.damping,
        // from 1 kg to the heaviest by chance, as many light as heavy on a scale of ratios
        mass: () => settings.heaviest ** random(),
      }).pinRow(0),
    )
    hand?.join(world)
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  let lines = box.lines
  stage.view.add(lines)
  // light blue, and red for the heaviest; a held particle weighs the most of all
  const massColors = [new Color('#4ea3ff'), new Color('#d1495b')] as const
  const colors = () => ({ massRange: [1, settings.heaviest] as const, massColors })
  const drawn = drawParticles(stage, world, RADIUS, colors())
  // Drawn as its particles, or as a surface through them: a sheet, a slab or its wires. A surface
  // finds where each of its vertices is by the name of its particle, in the world's register,
  // since the world keeps its particles in another order (decision 082).
  let surface: ClothView | undefined
  const redraw = () => {
    if (surface) {
      stage.view.remove(surface.mesh)
      surface.dispose()
      surface = undefined
    }
    const particles = world.particles
    if (settings.look === 'particles' || !cloth || !particles?.buffer || !particles.registerBuffer)
      return drawn(colors())
    drawn(null)
    surface = new ClothView(
      stage.renderer,
      {
        particleCount: particles.count,
        positionBuffer: particles.buffer,
        registerBuffer: particles.registerBuffer,
        columns: cloth.columns,
        rows: cloth.rows,
        first: cloth.first,
      },
      massColors[0],
      settings.look,
    )
    surface.thickness.value = settings.thickness
    stage.view.add(surface.mesh)
  }
  const ball = makeHand(stage, 3, undefined, { height: 4 })
  hand = ball
  // where the camera of the heap is, nearer for a smaller box
  const far = Math.sqrt(SMALLEST / 12) * (size.half / SMALLEST)
  stage.look([0, 0.5, 0], [17 * far, 14 * far, 23 * far])
  const restart = oneAtATime(async () => {
    const before = size.half
    await build()
    redraw()
    stage.view.remove(lines)
    lines = box.lines
    stage.view.add(lines)
    // a larger box, and the camera as much farther back
    stage.camera.position.multiplyScalar(size.half / before)
  }, showError)
  await restart() // again, with the hand

  const pane = new Pane({ title: 'A cloth', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 200, max: 30000, step: 200 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'heaviest', {
      label: 'masses',
      options: { 'all 1 kg': 1, '1 to 10 kg': 10 },
    })
    .on('change', () => restart())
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
    .addBinding(settings, 'give', { label: 'give (mm/N)', min: 0, max: 2, step: 0.05 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'bendGive', { label: 'fold give (mm/N)', min: 0, max: 20, step: 0.1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'damping', { label: 'damping', min: 0, max: 1, step: 0.05 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'springRounds', { label: 'spring rounds', min: 1, max: 10, step: 1 })
    .on('change', () => world.particles?.set({ springRounds: settings.springRounds }))
  pane
    .addBinding(settings, 'drag', { label: 'drag (1/s)', min: 0, max: 5, step: 0.1 })
    .on('change', () => world.particles?.set({ drag: settings.drag }))
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'look', {
      label: 'drawn as',
      options: {
        particles: 'particles',
        'a surface': 'surface',
        'a slab, with a thickness': 'slab',
        wires: 'wires',
      },
    })
    .on('change', redraw)
  pane
    .addBinding(settings, 'thickness', { label: 'thickness (m)', min: 0.01, max: 0.5, step: 0.01 })
    .on('change', () => {
      if (surface) surface.thickness.value = settings.thickness
    })
  pane.addBinding(ball, 'radius', { label: 'ball (m)', min: 0.5, max: 5, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', restart)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    ball.move(seconds)
    world.update(seconds)
  })
}

start().catch(showError)
