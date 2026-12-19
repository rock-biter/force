// A bridge over a valley: a ground with hills and a mesh of triangles in one world. The valley
// is a `Ground`, a grid of heights; the bridge is a `Mesh`, boxes made with three.js and joined
// into one geometry, the same that is drawn. Sand and rigid bodies fall on the deck: some stay,
// some go over its sides or through the gap in its middle, and land in the valley, around the
// piers.
//
// Among the bodies are tables, chairs and cups, each a `Compound`: one rigid body made of several
// parts, which stands on its legs on the deck and across its edges, and holds sand if it is a cup.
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
  Mesh,
  Particles,
  requestGPUDevice,
  Wall,
  World,
} from 'force-gpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  BoxGeometry,
  type BufferGeometry,
  HemisphereLight,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Mesh as ThreeMesh,
} from 'three/webgpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { drawGround } from '../kit/ground-view.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.08 // meters, of a particle
const DENSITY = 500 // kg/m³, of the rigid bodies: about a light wood
const SIZE = 32 // meters, a side of the ground
const POINTS = 65 // heights along a side: a square of the ground is half a meter wide
const BANK = 3 // meters: how high the two banks are over the bottom of the valley
const DECK = 3.3 // meters: how high the top of the deck is
const LONG = 18 // meters, of the deck, from bank to bank
const WIDE = 4 // meters, of the deck
const GAP = 1.4 // meters: the hole in the middle of the deck
const settings = {
  particles: 20000,
  compounds: 16, // tables, chairs and cups
  others: 24, // crates, balls and capsules
  friction: 0.5,
}

/** How high the ground is at x and z: two banks, and between them a valley with low bumps. */
function height(x: number, z: number): number {
  const t = Math.min(Math.max((Math.abs(x) - 4) / 4, 0), 1)
  const bank = t * t * (3 - 2 * t) // 0 in the valley, 1 on a bank: a smoothstep, as in GLSL
  const bumps = 0.35 * (1 + Math.sin(x * 1.3) * Math.cos(z * 0.9))
  return BANK * bank + bumps * (1 - bank)
}

/** The ground: a height for each point of its grid, row by row along z. */
function valley() {
  const heights = new Float32Array(POINTS * POINTS)
  for (let row = 0; row < POINTS; row++) {
    for (let column = 0; column < POINTS; column++) {
      const x = (column / (POINTS - 1) - 0.5) * SIZE
      const z = (row / (POINTS - 1) - 0.5) * SIZE
      heights[column + row * POINTS] = height(x, z)
    }
  }
  return { heights, rows: POINTS, columns: POINTS, size: [SIZE, SIZE] as const }
}

/**
 * The bridge, as one three.js geometry: a deck in two halves with a gap between them, a low
 * parapet along each side, and two piers that stand in the valley.
 */
function bridge(): BufferGeometry {
  const half = (LONG - GAP) / 2 // the length of each half of the deck
  const parts: BufferGeometry[] = []
  for (const side of [-1, 1]) {
    const middle = side * (GAP / 2 + half / 2)
    parts.push(new BoxGeometry(half, 0.3, WIDE).translate(middle, DECK - 0.15, 0))
    for (const edge of [-1, 1]) {
      parts.push(
        new BoxGeometry(half, 0.35, 0.2).translate(middle, DECK + 0.175, edge * (WIDE / 2 - 0.1)),
      )
    }
    // a pier under the end of each half, from under the ground to the deck
    parts.push(
      new BoxGeometry(0.8, DECK, WIDE - 1).translate(side * (GAP / 2 + 0.4), DECK / 2 - 0.3, 0),
    )
  }
  return mergeGeometries(parts)
}

/** The top of what is at x and z, the deck or the ground: what the ball under the pointer rides. */
function top(ground: Ground, x: number, z: number): number | undefined {
  const onDeck = Math.abs(z) < WIDE / 2 && Math.abs(x) < LONG / 2 && Math.abs(x) > GAP / 2
  return onDeck ? DECK : ground.heightAt(x, z)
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
  box(0.9, 0.08, 0.9, [0, 0.04, 0]),
  box(0.08, 0.5, 0.9, [-0.41, 0.33, 0]),
  box(0.08, 0.5, 0.9, [0.41, 0.33, 0]),
  box(0.74, 0.5, 0.08, [0, 0.33, -0.41]),
  box(0.74, 0.5, 0.08, [0, 0.33, 0.41]),
])
const COMPOUNDS = [TABLE, CHAIR, CUP]

/** The particles at the start: a block over the gap of the deck, its lowest layer `low` up. */
function block(count: number, low: number): Float32Array {
  const random = seeded(1)
  const spacing = 2 * RADIUS + 0.01
  const deep = Math.floor((WIDE - 1) / spacing) // particles across the deck
  const long = Math.floor(6 / spacing) // and along it: 6 m, the bodies at its two ends stay in view
  const jitter = () => (random() - 0.5) * 0.01 // so that no particle is exactly over another
  const positions = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    positions.set(
      [
        ((i % long) - (long - 1) / 2) * spacing + jitter(),
        low + Math.floor(i / (long * deep)) * spacing + jitter(),
        ((Math.floor(i / long) % deep) - (deep - 1) / 2) * spacing + jitter(),
        1, // 1 kg each
      ],
      i * 4,
    )
  }
  return positions
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  let hand: Hand | undefined
  const ground = new Ground(valley())
  const drawn = bridge()
  const world = new World({
    device,
    ground,
    particles: { radius: RADIUS, friction: settings.friction },
    // more places for the neighbours of a body: one made of several parts takes four of them
    neighbours: 48,
  })

  /** The scene: the bridge, four walls at the rim of the ground, the sand and the bodies above. */
  const build = async () => {
    world.clear()
    world.add(
      new Mesh({
        positions: drawn.attributes.position.array,
        indices: drawn.index?.array,
      }),
    )
    const half = SIZE / 2
    world.add(
      new Wall({ normal: [1, 0, 0], constant: half }),
      new Wall({ normal: [-1, 0, 0], constant: half }),
      new Wall({ normal: [0, 0, 1], constant: half }),
      new Wall({ normal: [0, 0, -1], constant: half }),
    )
    world.add(new Particles({ positions: block(settings.particles, DECK + 2.5) }))
    // The bodies in two rows along the deck, in layers: those of several parts among the others.
    const random = seeded(4) // the same scene at every start
    const count = settings.compounds + settings.others
    const along = 8 // bodies in a row
    for (let i = 0; i < count; i++) {
      const other = (i * settings.others) % count < settings.others && settings.others > 0
      let shape: BodyShape
      if (other || settings.compounds === 0) {
        const kind = i % 3
        shape =
          kind === 0
            ? { box: [0, 1, 2].map(() => 0.35 + random() * 0.3) as [number, number, number] }
            : kind === 1
              ? { ball: 0.2 + random() * 0.15 }
              : { capsule: [0.14 + random() * 0.08, 0.4 + random() * 0.4] }
      } else {
        shape = { compound: COMPOUNDS[Math.floor(random() * COMPOUNDS.length)] }
      }
      world.add(
        new Body({
          shape,
          position: [
            ((i % along) - (along - 1) / 2) * 1.9 + (random() - 0.5) * 0.3,
            DECK + 1 + Math.floor(i / (along * 2)) * 1.6 + random() * 0.2,
            ((Math.floor(i / along) % 2) - 0.5) * 1.6,
          ],
          // nearly upright: a table lands on its legs, then the sand and the others push it
          turn: [(random() - 0.5) * 0.3, random() - 0.5, (random() - 0.5) * 0.3, 1],
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  // the ball under the pointer keeps its center on the deck or on the ground, whichever is there
  const ball = makeHand(stage, 1.2, undefined, { on: (x, z) => top(ground, x, z) })
  hand = ball
  stage.look([0, 2.5, 0], [10, 8.5, 15])
  stage.view.add(new HemisphereLight(0xffffff, 0x6f6a60, 3))
  drawGround(stage, ground)
  stage.view.add(
    new ThreeMesh(drawn, new MeshLambertMaterial({ color: 0xd8cdb8, flatShading: true })),
    new ThreeMesh(
      drawn,
      new MeshBasicMaterial({ color: 0x6f6a60, wireframe: true, transparent: true, opacity: 0.3 }),
    ),
  )
  const bodies = bodiesView(stage.renderer, world, { hand: false, compounds: COMPOUNDS })
  stage.view.add(bodies.group)
  const redraw = drawParticles(stage, world, RADIUS)
  /** A new scene, and what draws it. */
  const again = oneAtATime(async () => {
    await build()
    bodies.again()
    redraw()
  }, showError)
  await again() // again, with the hand

  const pane = new Pane({ title: 'A bridge over a valley', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 0, max: 100000, step: 1000 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'compounds', { label: 'of several parts', min: 0, max: 64, step: 4 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'others', { label: 'other bodies', min: 0, max: 96, step: 4 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.friction }))
  pane.addBinding(ball, 'radius', { label: 'ball (m)', min: 0.3, max: 2, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', again)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    ball.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
