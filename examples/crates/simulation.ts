// The scenes of the crates, and the engine's passes of the rigid bodies with a scene in them: the
// buffers, the shader and how a step is run are in the engine now (src/body-passes.ts). The page
// of the crates uses it, and so does a page where they meet our particles.

import {
  BODY_FLOATS,
  Bodies,
  Body,
  type BodyOptions,
  type Gravity,
  makeBodyPasses,
  SHAPE_BALL,
  SHAPE_BOX,
  writeBody,
} from 'force-gpu'

export { CONTACT_FLOATS, LINKS, NONE, SET_WORDS, SLOTS } from 'force-gpu'

export const STEP = 1 / 60 // seconds
export const GRAVITY = 9.81 // m/s²
const DENSITY = 400 // kg/m³, about a light wood
/** Numbers in the row of a body: the table of the bodies is in the engine now (src/bodies.ts). */
export const CRATE_FLOATS = BODY_FLOATS
/** How much a ball resists rolling, when a page does not say: about a ball on a carpet. */
export const ROLLING = 0.03
/** A brick of the scene 'wall': how long, how tall and how deep, in meters. */
export const BRICK = [0.6, 0.3, 0.3] as const
/** What a brick is made of, in kg/m³: fired clay, four and a half times the wood of a crate. */
const BRICK_DENSITY = 1800
/** How far the walls of the scene 'wall' are from each other, in meters. */
export const WALL_GAP = 5
/** The shapes a body can have, as the engine's shader names them. */
export const BOX = SHAPE_BOX
export const BALL = SHAPE_BALL
export const SPACING = 1.8 // meters between two crates of the grid

/** How the crates of a scene start. */
export interface SceneOptions {
  /** rain (crates dropped over a small floor), stack (a tower), pair, or grid (far apart). */
  sceneName?: string
  /** In a tower, how far apart its crates start, in meters. */
  gap?: number
  /** A speed along x at the start, in m/s. */
  push?: number
  seed?: number
  /** How many of the bodies are balls, from 0, none, to 1, all: which ones, by chance. */
  balls?: number
  /** Or: the first this many bodies are balls, the others crates. */
  ballsFirst?: number
  /** For the scene 'wall': how many rows of bricks it has. */
  rows?: number
  /** For the scene 'wall': how many walls, one behind the other, and how many balls to shoot. */
  walls?: number
  shots?: number
  /** For the scene 'cloud': the point the bodies start around. */
  center?: readonly [number, number, number]
}

export interface CratesOptions {
  count: number
  /** The crates at the start, as the buffer wants them: called again at every restart. */
  scene: () => Float32Array<ArrayBuffer>
  friction?: number
  /** How a step is cut: small steps, each solving every crate `iterations` times. */
  substeps?: number
  iterations?: number
  /** Places in the list of contacts for each crate, on average. */
  pool?: number
  /** How many colors there are: a crate that finds none free shares the last. */
  colors?: number
  /** Steps of calm after which a crate sleeps, 0 for never. */
  sleepAfter?: number
  /** Steps the contacts rehearse before a scene starts. */
  rehearsals?: number
  /**
   * For particles that meet the crates: how near a crate a particle can be and still touch it, in
   * meters. With it the crates keep a second grid where a particle finds them (grains.wgsl).
   */
  grain?: number
  /** A trial: the push of the particles stops a crate, and does not send it back. */
  softLanding?: boolean
  /**
   * The walls, as the engine's body passes take them (decision 084): a floor at y = 0 when a page
   * does not say, none with an empty list.
   */
  walls?: readonly (readonly number[])[]
  /** How much a ball resists rolling: see `finish` in the engine's bodies.wgsl. */
  rolling?: number
  /** Gravity, as the engine takes it: 9.81 m/s² down when a page does not say. */
  gravity?: Gravity
  /** Cells of the grid where particles find the bodies, at least: see the engine's option. */
  coverCells?: number
}

/** The same numbers at every start: a small generator with a seed (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A row of a wall two bricks thick, `groups` groups long: for each brick where it is along the
 * wall, where across it, and whether it lies across. A group is two bricks along the wall, side
 * by side, and one across. The second row begins half a brick later than the first and the third
 * a whole brick later, and what would stick out at the end goes to the beginning, or the brick
 * across of the first group to the end: so the ends of the wall are even, and no joint is over
 * another for more than two rows.
 */
function brickRow(groups: number, shift: number): [number, number, boolean][] {
  const pair = 'pair'
  const one = 'one'
  let pieces: string[] = Array.from({ length: groups }, () => [pair, one]).flat()
  if (shift === 1) pieces = [one, ...pieces.slice(0, -1)]
  if (shift === 2) pieces = [pair, ...pieces.slice(0, -2), one]
  const row: [number, number, boolean][] = []
  const side = BRICK[2] / 2 + 0.002
  let at = (-groups * (BRICK[0] + BRICK[2])) / 2
  for (const piece of pieces) {
    const long = piece === pair ? BRICK[0] : BRICK[2]
    const x = (at + long / 2) * 1.006 // a little room between a brick and the next
    if (piece === pair) row.push([x, side, false], [x, -side, false])
    else row.push([x, 0, true])
    at += long
  }
  return row
}

/** The bodies of a scene at the start, as one says them to the engine: `new Body` takes each. */
export function sceneBodies(
  count: number,
  {
    sceneName = 'rain',
    gap = 0.01,
    push = 0,
    seed = 7,
    balls = 0,
    ballsFirst,
    rows = 8,
    walls = 1,
    shots = 1,
    center = [0, 6, 0],
  }: SceneOptions = {},
): BodyOptions[] {
  const random = seeded(seed)
  const bodies: BodyOptions[] = []
  const side = Math.ceil(Math.sqrt(count))
  for (let i = 0; i < count; i++) {
    let half = [0, 1, 2].map(() => 0.15 + random() * 0.3)
    let position: number[]
    let turn = [0, 1, 2, 3].map(() => random() * 2 - 1) // any turn
    let spin = [0, 1, 2].map(() => (random() * 2 - 1) * 2) // up to 2 radians a second each way
    let mass = -1 // worked out below from the shape, unless a scene says
    // A ball: one radius for its three half sizes. Not in a tower, which is made of crates.
    let ball = random() < balls && sceneName !== 'stack'
    if (ballsFirst !== undefined) ball = i < ballsFirst
    if (sceneName === 'roll') {
      // A slope to roll down: a slab that never moves, 15° from level, and on its high end
      // bodies at rest, rows of five, a ball and a crate in turn. A ball rolls where a crate
      // of the same friction stays.
      const lean = Math.PI / 12
      const slab = [0, 0, Math.sin(lean / 2), Math.cos(lean / 2)]
      const onSlab = (x: number, y: number, z: number) => [
        x * Math.cos(lean) - y * Math.sin(lean),
        3 + x * Math.sin(lean) + y * Math.cos(lean),
        z,
      ]
      turn = slab
      spin = [0, 0, 0]
      if (i === 0) {
        // No longer than this: a body is found by its neighbours from the cell of its center
        // and the cells around it, 2.2 m each, and has 20 places for them.
        half = [3.2, 0.1, 2.2]
        position = [0, 3, 0]
        mass = 0
        ball = false
      } else {
        ball = balls > 0 && i % 2 === 1
        const size = 0.25
        half = [size, size, size]
        const row = Math.floor((i - 1) / 5)
        position = onSlab(2.6 - (row % 4) * 0.7, 0.1 + size + 0.01, (((i - 1) % 5) - 2) * 0.8)
      }
    } else if (sceneName === 'wall') {
      // Walls of bricks laid as a mason does, two bricks thick. In every row: two bricks along
      // the wall, side by side, then one across it, which ties the two sides together, and so
      // on. A brick is twice as long as deep, so one across is as deep as two along. Each row is
      // half a brick aside from the one below. One wall behind the other, WALL_GAP apart.
      turn = [0, 0, 0, 1]
      spin = [0, 0, 0]
      const bricks = count - shots
      if (i >= bricks) {
        half = [0.4, 0.4, 0.4]
        position = [5000 + (i - bricks) * 3, -20, 0]
        mass = 0
        ball = true
      } else {
        half = BRICK.map((size) => size / 2)
        mass = BRICK_DENSITY * BRICK[0] * BRICK[1] * BRICK[2]
        const perWall = Math.ceil(bricks / Math.max(1, walls))
        const perRow = Math.ceil(perWall / Math.max(1, rows) / 3) * 3 // whole groups of three
        const k = i % perWall
        const row = Math.floor(k / perRow)
        const place = k % perRow
        const [x, z, across] = brickRow(perRow / 3, row % 3)[place]
        if (across) turn = [0, Math.SQRT1_2, 0, Math.SQRT1_2] // a quarter around the vertical
        position = [x, BRICK[1] / 2 + row * BRICK[1], z - Math.floor(i / perWall) * WALL_GAP]
        ball = false
      }
    } else if (sceneName === 'cloud') {
      // Around a point, 3 to 7 m from it, any way: for a gravity that pulls toward that point.
      const way = [0, 1, 2].map(() => random() * 2 - 1)
      const far = (3 + random() * 4) / (Math.hypot(...way) || 1)
      position = center.map((c, k) => c + way[k] * far)
      spin = [0, 0, 0]
    } else if (sceneName === 'stack') {
      // A tower: equal crates, straight, one over the other, ?gap=0.01 meters apart.
      half = [0.25, 0.25, 0.25]
      position = [0, 0.25 + gap + i * (0.5 + gap), 0]
      turn = [0, 0, 0, 1]
      spin = [0, 0, 0]
    } else if (sceneName === 'pair') {
      // One crate at rest on the floor, the others dropped on it one after the other.
      if (i === 0) {
        half = [0.4, 0.3, 0.4]
        turn = [0, 0, 0, 1]
        spin = [0, 0, 0]
      }
      position = i === 0 ? [0, 0.3, 0] : [(random() - 0.5) * 0.6, 1 + i * 3, (random() - 0.5) * 0.6]
    } else if (sceneName === 'drop') {
      // All at the place they are dropped from, 6 m up: a page lets them go one at a time
      // (crates/main.ts), or sets them `gap` apart in height when it is more than a tower's.
      position = [(random() - 0.5) * 0.8, 6 + (gap >= 0.1 ? i * gap : 0), (random() - 0.5) * 0.8]
    } else if (sceneName === 'ramp') {
      // A slab that never moves, 20° from level: what is put on it slides, or friction holds it.
      half = [1.5, 0.1, 1.5]
      position = [0, 2 + i * 3, 0]
      turn = [0, 0, Math.sin(Math.PI / 18), Math.cos(Math.PI / 18)]
      spin = [0, 0, 0]
    } else if (sceneName === 'grid') {
      // Far apart, 1 to 5 m up: they never meet.
      position = [
        ((i % side) - (side - 1) / 2) * SPACING,
        1 + random() * 4,
        (Math.floor(i / side) - (side - 1) / 2) * SPACING,
      ]
    } else {
      // Rain: over a floor a third as wide, one above the other, so they land on each other.
      const wide = Math.ceil(side / 3)
      const layer = Math.floor(i / (wide * wide))
      position = [
        ((i % wide) - (wide - 1) / 2) * 1.2 + (random() - 0.5) * 0.3,
        1.5 + layer * 1.4,
        ((Math.floor(i / wide) % wide) - (wide - 1) / 2) * 1.2 + (random() - 0.5) * 0.3,
      ]
    }
    // The engine writes the row: its mass from its volume, none for one that never moves.
    const still = sceneName === 'ramp' || mass === 0
    bodies.push({
      type: still ? 'fixed' : 'dynamic',
      shape: ball ? { ball: half[0] } : { box: [half[0] * 2, half[1] * 2, half[2] * 2] },
      position: position as [number, number, number],
      turn: turn as [number, number, number, number],
      velocity: [push, 0, 0], // only that push along x
      spin: spin as [number, number, number],
      ...(mass > 0 ? { mass } : { density: DENSITY }),
    })
  }
  return bodies
}

/** The same scene as the buffer wants it, a row each: for a page that writes the rows itself. */
export function cratesScene(count: number, options: SceneOptions = {}): Float32Array<ArrayBuffer> {
  const data = new Float32Array(count * CRATE_FLOATS)
  sceneBodies(count, options).forEach((body, i) => {
    writeBody(data.subarray(i * CRATE_FLOATS, (i + 1) * CRATE_FLOATS), body)
  })
  return data
}

/** The crates on the GPU, and how to run steps of them: the engine's passes, with a scene. */
export async function makeCrates(device: GPUDevice, options: CratesOptions) {
  const { count, scene, rehearsals = 20 } = options
  // One body more than the scene has, after all the others: the hand, a ball that is kinematic
  // (decision 069). It goes where `moveKinematic` says and gives way to nothing.
  const passes = await makeBodyPasses(device, {
    ...options,
    capacity: count + 1,
    step: STEP,
  })
  const crates = passes.buffer
  const restart = () => {
    passes.write(scene())
    passes.clear()
  }
  // The kinematic body: a table of the engine with one body in it, which knows where the body is
  // without asking the GPU, since nothing but us moves it. Until it is wanted it waits far away,
  // as small as nothing.
  const AWAY = [0, 5000, 0] as const
  const table = new Bodies(1)
  const hand = table.add(new Body({ type: 'kinematic', shape: { ball: 0.001 }, position: AWAY }))
  let shown = false
  /**
   * Says where the kinematic body must be after the steps run next: a radius of 0 is no body.
   * Coming from nowhere it does not travel: it is put where it must be.
   */
  const moveKinematic = (x: number, y: number, z: number, radius: number) => {
    if (radius > 0) {
      hand.reshape({ ball: radius })
      if (shown) hand.moveTo([x, y, z])
      else hand.place([x, y, z])
    } else if (shown) {
      hand.reshape({ ball: 0.001 })
      hand.place(AWAY)
    }
    shown = radius > 0
  }
  /** Writes on the GPU the rows of the table that changed, before `steps` steps. */
  const writeHand = (steps: number) => {
    for (const { index, row } of table.changes(steps * STEP)) {
      device.queue.writeBuffer(crates, (count + index) * CRATE_FLOATS * 4, row)
    }
  }
  restart()

  /** Runs whole steps, each the passes listed in bodies.wgsl, and sends them to the GPU. */
  const run = (steps: number, timed?: { clocks: GPUQuerySet; names: string[] }) => {
    writeHand(steps)
    passes.run(steps, timed)
  }

  // Before a scene starts, its contacts learn the forces they must hold: a few steps run, and
  // after each the crates are put back where they began, at rest, while the contacts keep what
  // they learned. Without it a tower built with its crates touching sinks for a moment, since no
  // contact yet holds the weight above it. ?rehearse=0 turns it off.
  const rehearse = () => {
    for (let k = 0; k < rehearsals; k++) {
      run(1)
      device.queue.writeBuffer(crates, 0, scene())
    }
  }
  rehearse()

  return {
    ...passes,
    count,
    /** The crates: see the struct Body in bodies.wgsl. The page draws from it. */
    crates,
    run,
    moveKinematic,
    /** For a page that records the passes itself: the hand, written before `steps` steps. */
    writeHand,
    /** Starts the scene again. */
    restart() {
      restart()
      rehearse()
    },
  }
}
export type Crates = Awaited<ReturnType<typeof makeCrates>>
