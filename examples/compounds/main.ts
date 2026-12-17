// Bodies of several parts: a table is a top and four legs, a cup a bottom and four sides, a
// hammer a handle and a head. Each is one rigid body, a `Compound` (decision 118), with one
// weight and one way of turning, that meets things with the shape of each of its parts: a ball
// rolls under the table, and particles fill the cup. They fall with crates, balls, capsules and
// convex hulls on a heap of loose particles.
//
// A compound is made once, from parts placed as meshes are placed in a three.js `Group`, and
// given to as many bodies as one likes. A body is where its center of mass is, so the compound
// keeps its parts as placed from there: `compound.parts` draws them, which is what ../kit does.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it. What is
// not physics (the three.js scene, the ball under the pointer, the test with no screen) is in
// ../kit.

import {
  Body,
  type BodyShape,
  Compound,
  type CompoundPart,
  Ground,
  Hull,
  Particles,
  requestGPUDevice,
  World,
} from 'force-gpu'
import { ConeGeometry } from 'three'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.04 // meters, of a particle
const DENSITY = 500 // kg/m³, of the rigid bodies: about a light wood
const settings = {
  compounds: 24, // bodies of several parts
  others: 16, // crates, balls, capsules and cones
  particles: 8000, // loose particles
}

/** A box as a part: its sizes, and where its center is. */
const box = (x: number, y: number, z: number, at: [number, number, number]): CompoundPart => ({
  shape: { box: [x, y, z] },
  position: at,
})

// A table: a top and four legs under its corners.
const TABLE = new Compound([
  box(1, 0.08, 0.7, [0, 0.56, 0]),
  box(0.08, 0.52, 0.08, [-0.44, 0.26, -0.29]),
  box(0.08, 0.52, 0.08, [0.44, 0.26, -0.29]),
  box(0.08, 0.52, 0.08, [0.44, 0.26, 0.29]),
  box(0.08, 0.52, 0.08, [-0.44, 0.26, 0.29]),
])
// A chair: a seat, a back, four legs.
const CHAIR = new Compound([
  box(0.45, 0.06, 0.45, [0, 0.45, 0]),
  box(0.45, 0.5, 0.06, [0, 0.73, -0.195]),
  box(0.06, 0.42, 0.06, [-0.19, 0.21, -0.19]),
  box(0.06, 0.42, 0.06, [0.19, 0.21, -0.19]),
  box(0.06, 0.42, 0.06, [0.19, 0.21, 0.19]),
  box(0.06, 0.42, 0.06, [-0.19, 0.21, 0.19]),
])
// A cup: a bottom and four sides, open above.
const CUP = new Compound([
  box(0.7, 0.06, 0.7, [0, 0.03, 0]),
  box(0.06, 0.4, 0.7, [-0.32, 0.26, 0]),
  box(0.06, 0.4, 0.7, [0.32, 0.26, 0]),
  box(0.58, 0.4, 0.06, [0, 0.26, -0.32]),
  box(0.58, 0.4, 0.06, [0, 0.26, 0.32]),
])
// A hammer: a handle, a capsule along y, and a head of iron across its top.
const HAMMER = new Compound([
  { shape: { capsule: [0.035, 0.6] }, density: 600 },
  { shape: { box: [0.3, 0.12, 0.12] }, position: [0, 0.36, 0], density: 7800 },
])
// A dumbbell: two balls and the bar between them, a capsule laid along x.
const DUMBBELL = new Compound([
  { shape: { ball: 0.2 }, position: [-0.4, 0, 0] },
  { shape: { ball: 0.2 }, position: [0.4, 0, 0] },
  { shape: { capsule: [0.05, 0.8] }, turn: [0, 0, Math.SQRT1_2, Math.SQRT1_2] },
])
const COMPOUNDS = [TABLE, CHAIR, CUP, HAMMER, DUMBBELL]
// A cone, as a convex hull: one of the other bodies.
const CONE = new Hull(new ConeGeometry(0.3, 0.7, 12).getAttribute('position').array)

/** Loose particles at the start: a low block on the floor, a hair apart. */
function block(count: number): Float32Array {
  const random = seeded(1)
  const spacing = 2 * RADIUS + 0.01
  const side = Math.max(Math.ceil(Math.sqrt(count / 5)), 1) // about five layers
  const corner = (-(side - 1) * spacing) / 2
  const positions = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const jitter = () => (random() - 0.5) * 0.01 // so that no particle is exactly over another
    positions.set(
      [
        corner + (i % side) * spacing + jitter(),
        RADIUS + 0.01 + Math.floor(i / (side * side)) * spacing + jitter(),
        corner + (Math.floor(i / side) % side) * spacing + jitter(),
        1, // 1 kg each
      ],
      i * 4,
    )
  }
  return positions
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(),
    particles: { radius: RADIUS },
    // A body keeps four places of its list for a neighbour made of several parts, since the two
    // can push each other along several directions: more places than the 20 a body has unless
    // the world says otherwise (decision 118).
    neighbours: 48,
  })
  let hand: Hand | undefined

  /** The scene: a block of particles on the floor, and bodies in layers that fall on it. */
  const build = async () => {
    world.clear()
    const random = seeded(7) // the same scene at every start
    const count = settings.compounds + settings.others
    const wide = Math.max(Math.ceil(Math.sqrt(count / 3)), 2)
    for (let i = 0; i < count; i++) {
      // the others among the compounds, spread evenly
      const other = (i * settings.others) % count < settings.others && settings.others > 0
      let shape: BodyShape
      if (other || settings.compounds === 0) {
        const kind = Math.floor(random() * 4)
        shape =
          kind === 0
            ? { box: [0, 1, 2].map(() => 0.3 + random() * 0.3) as [number, number, number] }
            : kind === 1
              ? { ball: 0.15 + random() * 0.12 }
              : kind === 2
                ? { capsule: [0.1 + random() * 0.06, 0.3 + random() * 0.3] }
                : { hull: CONE }
      } else {
        shape = { compound: COMPOUNDS[Math.floor(random() * COMPOUNDS.length)] }
      }
      world.add(
        new Body({
          shape,
          position: [
            // far enough apart that no two start in each other, however they are turned
            ((i % wide) - (wide - 1) / 2) * 1.9 + (random() - 0.5) * 0.2,
            1.8 + Math.floor(i / (wide * wide)) * 1.9 + random() * 0.2,
            ((Math.floor(i / wide) % wide) - (wide - 1) / 2) * 1.9 + (random() - 0.5) * 0.2,
          ],
          turn: [0, 1, 2, 3].map(() => random() * 2 - 1) as [number, number, number, number],
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
    if (settings.particles > 0) world.add(new Particles({ positions: block(settings.particles) }))
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(12, 0, { walls: false }).lines) // the floor, 24 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, {
    hand: false,
    hulls: [CONE],
    compounds: COMPOUNDS,
  })
  stage.view.add(bodies.group)
  const redraw = drawParticles(stage, world, RADIUS)
  hand = makeHand(stage)
  stage.look([0, 0.8, 0], [6, 5, 8])
  const again = oneAtATime(async () => {
    await build()
    bodies.again()
    redraw()
  }, showError)
  await again() // again, with the hand

  const pane = new Pane({ title: 'Bodies of several parts', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  pane
    .addBinding(settings, 'compounds', { label: 'of several parts', min: 0, max: 80, step: 4 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'others', { label: 'other bodies', min: 0, max: 80, step: 4 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 0, max: 30000, step: 1000 })
    .on('change', onLast)
  pane.addBinding(hand, 'radius', { label: 'ball (m)', min: 0.3, max: 2, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', again)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    hand?.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
