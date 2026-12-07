// Ropes: each 30 particles joined by springs, hanging from its first one, in a square of ropes half
// a meter apart. They start leaning 30 degrees, so they swing. A ball under the pointer, 4 m up,
// pushes them.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, adds a `Rope` for each (decision 082), the walls of the box and the hand,
// starts it and calls `update` at every frame. What is not physics (the three.js scene, the ball
// under the pointer, the test with no screen) is in ../kit.

import { Ground, Rope, requestGPUDevice, World } from 'force-gpu'
import { Color } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { type RopeLook, RopeView } from '../debug/rope.js'
import { showError } from '../debug/viewer.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const EACH = 30 // particles in a rope: 5.8 m
const APART = 0.5 // meters between two ropes
const TOP = 8 // meters: the height the ropes hang from
const LEAN = Math.PI / 6 // how far from straight down a rope starts
const SMALLEST = 6 // meters from the middle of the box to each wall, for a few ropes
const settings = {
  particles: 3000,
  heaviest: 1, // kg: every particle 1 kg, or from 1 to 10 kg by chance
  give: 0, // how much a spring gives, in mm per newton: 0 is a rod
  damping: 0, // how fast a spring's own swing dies: 0 never, 1 with no bounce
  springRounds: 3, // passes over the springs in a substep
  drag: 0.5, // how fast the air slows a particle, in 1 / s
  friction: 0.15,
  look: 'cylinder' as 'particles' | RopeLook, // how they are drawn: cylinders, as ropes look
  wires: false, // the triangles of a rope drawn as lines
  thickness: 2 * RADIUS, // meters: of a rope drawn as a solid
}

/** How many ropes a side of the square has. */
const sideOf = (particles: number) => Math.ceil(Math.sqrt(Math.floor(particles / EACH)))
/** Half the side of the box: 4 m more than the square of ropes, so that a rope that swings stays in. */
const halfFor = (particles: number) =>
  Math.max(SMALLEST, Math.ceil((sideOf(particles) * APART) / 2 + 4))

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(),
    particles: { radius: RADIUS, friction: settings.friction },
  })
  world.particles?.set({ drag: settings.drag, springRounds: settings.springRounds })
  let half = halfFor(settings.particles)
  let box = makeBox(half, 9)
  let hand: Hand | undefined

  /** The ropes: as many as the particles make, in a square, each held by its first particle. */
  const build = async () => {
    world.clear()
    half = halfFor(settings.particles)
    box = makeBox(half, 9)
    world.add(...box.walls(false)) // the floor is the world's ground
    const random = seeded(4) // the same masses at every start
    const side = sideOf(settings.particles)
    const length = (EACH - 1) * 2 * RADIUS
    for (let k = 0; k < Math.floor(settings.particles / EACH); k++) {
      const x = ((k % side) - (side - 1) / 2) * APART
      const z = (Math.floor(k / side) - (side - 1) / 2) * APART
      world.add(
        new Rope({
          from: [x, TOP, z],
          to: [x + length * Math.sin(LEAN), TOP - length * Math.cos(LEAN), z],
          give: settings.give,
          damping: settings.damping,
          // from 1 kg to the heaviest by chance, as many light as heavy on a scale of ratios
          mass: () => settings.heaviest ** random(),
        }).pinStart(),
      )
    }
    hand?.join(world)
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  let lines = box.lines
  stage.view.add(lines)
  // the yellow of spaghetti, and red for the heaviest; a held particle weighs the most of all
  const massColors = [new Color('#f2d16b'), new Color('#d1495b')] as const
  const colors = () => ({ massRange: [1, settings.heaviest] as const, massColors })
  const drawn = drawParticles(stage, world, RADIUS, colors())
  // Drawn as their particles, or as solids around them: boxes, cylinders or flat ribbons. A solid
  // finds where each of its rings is by the name of its particle, in the world's register, since
  // the world keeps its particles in another order (decision 082). The ropes were added first, so
  // their names are 0 on, EACH to a rope.
  let solid: RopeView | undefined
  const redraw = () => {
    if (solid) {
      stage.view.remove(solid.mesh)
      solid.dispose()
      solid = undefined
    }
    const particles = world.particles
    if (settings.look === 'particles' || !particles?.buffer || !particles.registerBuffer)
      return drawn(colors())
    drawn(null)
    solid = new RopeView(
      stage.renderer,
      {
        particleCount: particles.count,
        positionBuffer: particles.buffer,
        registerBuffer: particles.registerBuffer,
        length: EACH,
      },
      massColors[0],
      settings.look,
      settings.wires,
    )
    solid.thickness.value = settings.thickness
    stage.view.add(solid.mesh)
  }
  // a tomato red ball among the yellow ropes, 4 m up, where it reaches them
  const ball = makeHand(stage, 1.2, undefined, { height: 4, color: 0xc8402a })
  hand = ball
  // where the camera of the heap is, nearer for a smaller box
  const far = Math.sqrt(SMALLEST / 12) * (half / SMALLEST)
  stage.look([0, 0.5, 0], [17 * far, 14 * far, 23 * far])
  const restart = oneAtATime(async () => {
    const before = half
    await build()
    redraw()
    stage.view.remove(lines)
    lines = box.lines
    stage.view.add(lines)
    // a larger box, and the camera as much farther back
    stage.camera.position.multiplyScalar(half / before)
  }, showError)
  await restart() // again, with the hand

  const pane = new Pane({ title: 'Ropes', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 300, max: 30000, step: 300 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'heaviest', {
      label: 'masses',
      options: { 'all 1 kg': 1, '1 to 10 kg': 10 },
    })
    .on('change', () => restart())
  pane
    .addBinding(settings, 'give', { label: 'give (mm/N)', min: 0, max: 2, step: 0.05 })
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
      options: { particles: 'particles', boxes: 'box', cylinders: 'cylinder', ribbons: 'plane' },
    })
    .on('change', redraw)
  pane.addBinding(settings, 'wires', { label: 'wires' }).on('change', redraw)
  pane
    .addBinding(settings, 'thickness', { label: 'thickness (m)', min: 0.01, max: 0.5, step: 0.01 })
    .on('change', () => {
      if (solid) solid.thickness.value = settings.thickness
    })
  pane.addBinding(ball, 'radius', { label: 'ball (m)', min: 0.3, max: 3, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', restart)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    ball.move(seconds)
    world.update(seconds)
  })
}

start().catch(showError)
