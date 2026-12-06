// The crates on the GPU: their buffers, the passes of crates.wgsl, and how to run a step of them.
// The page of the crates uses it, and so does a page where they meet our particles.

import code from './crates.wgsl?raw'

export const STEP = 1 / 60 // seconds
export const GRAVITY = 9.81 // m/s²
const DENSITY = 400 // kg/m³, about a light wood
export const CRATE_FLOATS = 24 // six sets of four numbers: see the struct Crate in crates.wgsl
/** The shapes a body can have, as crates.wgsl names them. */
/** How much a ball resists rolling, when a page does not say: about a ball on a carpet. */
export const ROLLING = 0.03
/** A brick of the scene 'wall': how long, how tall and how deep, in meters. */
export const BRICK = [0.6, 0.3, 0.3] as const
/** What a brick is made of, in kg/m³: fired clay, four and a half times the wood of a crate. */
const BRICK_DENSITY = 1800
/** How far the walls of the scene 'wall' are from each other, in meters. */
export const WALL_GAP = 5
export const BOX = 0
export const BALL = 1
const START_FLOATS = 16 // the struct Start
export const CONTACT_FLOATS = 16 // the struct Contact
export const LINKS = 20 // neighbours a crate can have
export const SLOTS = LINKS + 1 // sets of contacts of a crate: one for each neighbour, and the floor
export const SET_WORDS = 8 // the struct Set: a normal, how many contacts, where the first is
export const NONE = 0xffffffff
// Rounds of coloring in a substep: an even number, so the colors end in the buffer they began in.
const COLOR_ROUNDS = 2
const PLACES = 63 // crates a cell of the grid can hold: as in crates.wgsl
const COVER_PLACES = 8 // crates a cell of the second grid can hold
export const SPACING = 1.8 // meters between two crates of the grid
const SPREADS = 7 // times a step the count of calm steps passes from neighbour to neighbour: odd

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
  /** A point gravity pulls toward, in meters: then nothing falls down, and there is no floor. */
  well?: readonly [number, number, number]
  /** How much a ball resists rolling: see `finish` in crates.wgsl. */
  rolling?: number
  /** How strong gravity is, in m/s²: 9.81 when a page does not say. */
  gravity?: number
  /**
   * A trial: one body more, after those of the scene, that is kinematic. A ball that goes where
   * `moveKinematic` says and gives way to nothing, in place of the ball of `setBall`.
   */
  hand?: boolean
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

/** The crates at the start, as the buffer wants them: see the struct Crate in crates.wgsl. */
export function cratesScene(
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
): Float32Array<ArrayBuffer> {
  const random = seeded(seed)
  const data = new Float32Array(count * CRATE_FLOATS)
  const side = Math.ceil(Math.sqrt(count))
  for (let i = 0; i < count; i++) {
    const at = i * CRATE_FLOATS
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
    const length = Math.hypot(...turn)
    if (ball) half = [half[0], half[0], half[0]]
    data.set(position, at)
    // Its mass, from its volume: 0 for one that never moves.
    const volume = ball ? (4 / 3) * Math.PI * half[0] ** 3 : 8 * half[0] * half[1] * half[2]
    data[at + 3] = sceneName === 'ramp' ? 0 : mass >= 0 ? mass : DENSITY * volume
    data[at + 20] = ball ? BALL : BOX
    data.set(
      turn.map((v) => v / length),
      at + 4,
    )
    data[at + 8] = push // its velocity: only that push along x
    data.set(spin, at + 12)
    data.set(half, at + 16)
  }
  return data
}

/** The crates on the GPU, and how to run steps of them. */
export async function makeCrates(device: GPUDevice, options: CratesOptions) {
  const { count, scene, friction = 0.5, sleepAfter = 45, rehearsals = 20 } = options
  const SUBSTEPS = options.substeps ?? 3
  const ITERATIONS = options.iterations ?? 3
  const POOL = options.pool ?? 16
  const COLORS = options.colors ?? 10
  // With a hand, one body more than the scene has, after all the others: see `moveKinematic`.
  const bodies = count + (options.hand ? 1 : 0)
  const owned: GPUBuffer[] = [] // every buffer made here, to give back with destroy()
  const storage = (floats: number) => {
    const buffer = device.createBuffer({
      size: floats * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    })
    owned.push(buffer)
    return buffer
  }
  const crates = storage(bodies * CRATE_FLOATS)
  const starts = storage(bodies * START_FLOATS)
  const links = storage(bodies * LINKS * 2) // the neighbours, then the sets of contacts with them
  // The sets and the list of contacts, twice: at each step one pair is written anew and the
  // other, last step's, is read for what each contact remembered.
  const places = bodies * POOL
  if (places * CONTACT_FLOATS * 4 > device.limits.maxStorageBufferBindingSize) {
    throw new Error(
      `${count} crates with ${POOL} contacts each do not fit in a buffer of this device: try fewer, or a smaller ?pool`,
    )
  }
  const sets = [storage(bodies * SLOTS * SET_WORDS), storage(bodies * SLOTS * SET_WORDS)]
  const contacts = [storage(places * CONTACT_FLOATS), storage(places * CONTACT_FLOATS)]
  const used = storage(4) // how many places of the list are taken
  const anchors = storage(bodies * 8) // where each crate was when its contacts were last found
  // For how many steps each crate has been calm: twice, as the colors.
  const rest = [storage(bodies), storage(bodies)]
  let latest = 0 // which pair holds the contacts of the last step
  // What the particles push each crate by: 8 whole numbers a crate.
  const pushes = storage(bodies * 8)
  // The colors, twice: a round of coloring reads one and writes the other.
  const colors = [storage(bodies), storage(bodies)]
  // The grid: a table of at least twice as many cells as crates, a power of 2.
  const tableCells = 2 ** Math.ceil(Math.log2(Math.max(128, bodies * 2)))
  const cells = storage(tableCells * (PLACES + 1))
  const params = device.createBuffer({
    size: 80,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  owned.push(params)
  const values = new ArrayBuffer(80)
  if (options.well) new Float32Array(values, 64, 4).set([...options.well, 1])
  new Float32Array(values, 0, 2).set([STEP / SUBSTEPS, options.gravity ?? GRAVITY])
  new Uint32Array(values, 8, 2).set([bodies, tableCells])
  new Float32Array(values, 16, 2).set([friction, STEP])
  new Uint32Array(values, 24, 2).set([COLORS, sleepAfter])
  // The second grid, for particles: a table of small cells, many more than there are crates.
  const coverCells = 2 ** Math.ceil(Math.log2(Math.max(1024, bodies * 64)))
  const cover = storage(options.grain ? coverCells * (COVER_PLACES + 1) : 4)
  new Uint32Array(values, 48, 1).set([coverCells])
  new Float32Array(values, 52, 3).set([
    options.grain ?? 0,
    options.softLanding ? 1 : 0,
    options.rolling ?? ROLLING,
  ])
  device.queue.writeBuffer(params, 0, values)

  const restart = () => {
    device.queue.writeBuffer(crates, 0, scene())
    device.queue.writeBuffer(links, 0, new Uint32Array(bodies * LINKS * 2).fill(NONE))
    for (const buffer of sets) {
      device.queue.writeBuffer(buffer, 0, new Float32Array(bodies * SLOTS * SET_WORDS))
    }
    for (const buffer of colors) device.queue.writeBuffer(buffer, 0, new Uint32Array(bodies))
    device.queue.writeBuffer(anchors, 0, new Float32Array(bodies * 8))
    for (const buffer of rest) device.queue.writeBuffer(buffer, 0, new Uint32Array(bodies))
    device.queue.writeBuffer(pushes, 0, new Int32Array(bodies * 8))
    hand.at = undefined
    hand.next = undefined
  }

  // The kinematic body. Here we know where it is without asking the GPU, since nothing but us moves
  // it: `at` after the steps sent so far, `next` where it must be after the steps sent next.
  const hand: { at?: number[]; next?: number[]; radius: number } = { radius: 0 }
  /** Says where the kinematic body must be after the steps run next: a radius of 0 is no body. */
  const moveKinematic = (x: number, y: number, z: number, radius: number) => {
    hand.next = radius > 0 ? [x, y, z] : undefined
    hand.radius = radius
  }
  /**
   * Writes the row of the kinematic body before `steps` steps: where it is, and the speed that takes
   * it to where it must be at the end of them. With nowhere to be it waits far away, as small as
   * nothing; coming from there it does not travel, it is put where it must be.
   */
  const writeHand = (steps: number) => {
    const next = hand.next ?? [0, 5000, 0]
    const at = hand.at && hand.next ? hand.at : next
    const radius = hand.next ? hand.radius : 0.001
    const time = steps * STEP
    const row = new Float32Array(CRATE_FLOATS)
    row.set([at[0], at[1], at[2], 0]) // a mass of 0: nothing moves it
    row.set([0, 0, 0, 1], 4)
    row.set([(next[0] - at[0]) / time, (next[1] - at[1]) / time, (next[2] - at[2]) / time], 8)
    row.set([radius, radius, radius, 0, BALL, 0, 1], 16) // the 1: kinematic
    device.queue.writeBuffer(crates, count * CRATE_FLOATS * 4, row)
    hand.at = hand.next
  }
  restart()

  const module = device.createShaderModule({ code })
  // A shader that does not compile says why here; the pipeline's own error does not.
  const { messages } = await module.getCompilationInfo()
  const errors = messages.filter((message) => message.type === 'error')
  if (errors.length > 0) {
    throw new Error(
      errors.map((e) => `crates.wgsl:${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),
    )
  }

  // One layout for every pass, written by hand: with 'auto' each pass would get its own, holding
  // only the buffers it reads. Group 0: the crates and their contacts. Group 1: the colors, to
  // read and to write. Group 2: the color a launch solves.
  const entry = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({
    binding,
    visibility: GPUShaderStage.COMPUTE,
    buffer: { type },
  })
  const layouts = [
    device.createBindGroupLayout({
      entries: [entry(0, 'uniform'), ...[1, 2, 3, 4, 5].map((b) => entry(b, 'storage'))],
    }),
    device.createBindGroupLayout({
      entries: [entry(0, 'read-only-storage'), entry(1, 'storage')],
    }),
    device.createBindGroupLayout({ entries: [entry(0, 'uniform')] }),
  ]
  const layout = device.createPipelineLayout({ bindGroupLayouts: layouts })
  // The passes of the grid have a layout of their own: the grid in the place of the colors, so
  // that no pass asks for more storage buffers than it needs (decision 052).
  const gridLayout = device.createBindGroupLayout({
    entries: [entry(0, 'storage'), entry(1, 'storage')],
  })
  const withGrid = device.createPipelineLayout({ bindGroupLayouts: [layouts[0], gridLayout] })
  const gridPasses = ['clear', 'fill', 'link']
  // And so has the pass that finds the contacts: the crates, their links and the new sets and
  // contacts, then how much of the list is taken and last step's sets and contacts, to read.
  const findLayouts = [
    device.createBindGroupLayout({
      entries: [entry(0, 'uniform'), ...[1, 3, 4, 5].map((b) => entry(b, 'storage'))],
    }),
    device.createBindGroupLayout({
      entries: [entry(1, 'storage'), entry(2, 'read-only-storage'), entry(3, 'read-only-storage')],
    }),
  ]
  const toFind = device.createPipelineLayout({ bindGroupLayouts: findLayouts })
  // And the pass that marks what has moved: where each crate was, in the place of the colors.
  const markLayout = device.createBindGroupLayout({ entries: [entry(0, 'storage')] })
  const toMark = device.createPipelineLayout({ bindGroupLayouts: [layouts[0], markLayout] })
  const kinds: Record<string, GPUPipelineLayout> = {
    find: toFind,
    mark: toMark,
    uncover: toMark,
    cover: toMark,
    shove: toMark,
  }
  for (const name of gridPasses) kinds[name] = withGrid
  const names = [
    'mark',
    'tire',
    'spread',
    'doze',
    'clear',
    'fill',
    'link',
    'color',
    'find',
    'gather',
    'begin',
    'prepare',
    'solve',
    'learn',
    'finish',
    'uncover',
    'cover',
    'shove',
  ] as const
  const made = await Promise.all(
    names.map((entryPoint) =>
      device.createComputePipelineAsync({
        layout: kinds[entryPoint] ?? layout,
        compute: { module, entryPoint },
      }),
    ),
  )
  const pipelines = Object.fromEntries(names.map((name, k) => [name, made[k]])) as Record<
    (typeof names)[number],
    GPUComputePipeline
  >
  const group = (at: number, buffers: GPUBuffer[]) =>
    device.createBindGroup({
      layout: layouts[at],
      entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
    })
  const bind = (layout: GPUBindGroupLayout, buffers: Record<number, GPUBuffer>) =>
    device.createBindGroup({
      layout,
      entries: Object.entries(buffers).map(([binding, buffer]) => ({
        binding: Number(binding),
        resource: { buffer },
      })),
    })
  // One of each for either pair of sets and contacts.
  const worlds = [0, 1].map((k) => group(0, [params, crates, starts, links, sets[k], contacts[k]]))
  const finding = [0, 1].map((k) =>
    bind(findLayouts[0], { 0: params, 1: crates, 3: links, 4: sets[k], 5: contacts[k] }),
  )
  const remembered = [0, 1].map((k) =>
    bind(findLayouts[1], { 1: used, 2: sets[k], 3: contacts[k] }),
  )
  const grid = bind(gridLayout, { 0: cells, 1: used })
  const marking = bind(markLayout, { 0: anchors })
  const covering = bind(markLayout, { 0: cover })
  const shoving = bind(markLayout, { 0: pushes })
  const resting = [group(1, [rest[0], rest[1]]), group(1, [rest[1], rest[0]])]
  // A round of coloring reads one buffer and writes the other; two rounds end where they began.
  const coloring = [group(1, [colors[0], colors[1]]), group(1, [colors[1], colors[0]])]
  const picks = Array.from({ length: COLORS }, (_, color) => {
    const buffer = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    owned.push(buffer)
    device.queue.writeBuffer(buffer, 0, new Uint32Array([color]))
    return group(2, [buffer])
  })

  /**
   * Writes the passes of the crates into an encoder, in a compute pass of its own, part by part:
   * so that a page with particles can put its own passes between the parts. With `timed`, every
   * launch is a compute pass of its own, and the GPU writes when it begins and ends:
   * `timed.names` gets the name of each launch, in order.
   */
  const record = (encoder: GPUCommandEncoder, timed?: { clocks: GPUQuerySet; names: string[] }) => {
    let pass: GPUComputePassEncoder | undefined
    // What is bound, to bind it again when a pass opens.
    const bound: GPUBindGroup[] = []
    const open = () => {
      if (pass) return pass
      const at = (timed?.names.length ?? 0) * 2
      pass = encoder.beginComputePass(
        timed && {
          timestampWrites: {
            querySet: timed.clocks,
            beginningOfPassWriteIndex: at,
            endOfPassWriteIndex: at + 1,
          },
        },
      )
      bound.forEach((group, index) => {
        pass?.setBindGroup(index, group)
      })
      return pass
    }
    const close = () => {
      pass?.end()
      pass = undefined
    }
    const set = (index: number, group: GPUBindGroup) => {
      bound[index] = group
      pass?.setBindGroup(index, group)
    }
    const launch = (pipeline: GPUComputePipeline, threads = bodies) => {
      if (timed) close()
      const here = open()
      timed?.names.push(names[made.indexOf(pipeline)])
      here.setPipeline(pipeline)
      here.dispatchWorkgroups(Math.ceil(threads / 64))
    }
    set(2, picks[0])
    return {
      /** Once a step: who is near whom, the colors, the points of contact. */
      stepStart() {
        // The contacts are written in the pair of buffers that is not last step's, and from here
        // on that is the one.
        const before = latest
        latest = 1 - latest
        set(0, worlds[before])
        set(1, marking)
        launch(pipelines.mark)
        // Who is near whom, before who sleeps: a body that comes fast is the neighbour of what
        // it will reach within this step, and wakes it now. One step later is too late: what it
        // hits would still be asleep, something that does not move, and would stop it dead.
        set(1, grid)
        launch(pipelines.clear, tableCells)
        launch(pipelines.fill)
        launch(pipelines.link)
        // The steps of calm: counted from the first buffer into the second, then passed around an
        // odd number of times, so that they end in the first.
        set(1, resting[0])
        launch(pipelines.tire)
        for (let round = 0; round < SPREADS; round++) {
          set(1, resting[(round + 1) % 2])
          launch(pipelines.spread)
        }
        set(1, resting[0])
        launch(pipelines.doze)
        for (let round = 0; round < COLOR_ROUNDS; round++) {
          set(1, coloring[round % 2])
          launch(pipelines.color)
        }
        set(0, finding[latest])
        set(1, remembered[before])
        launch(pipelines.find)
        set(0, worlds[latest])
        set(1, coloring[0])
        launch(pipelines.gather)
      },
      /** The start of a substep: each crate moves on by its speed and gravity. */
      substepBegin() {
        set(0, worlds[latest])
        set(1, coloring[0])
        launch(pipelines.begin)
      },
      /**
       * The rest of a substep: the crates take what the particles pushed them by, where there are
       * particles, and are solved against each other and the floor.
       */
      substepSolve() {
        if (options.grain) {
          set(1, shoving)
          launch(pipelines.shove)
          set(1, coloring[0])
        }
        launch(pipelines.prepare)
        for (let round = 0; round < ITERATIONS; round++) {
          for (const pick of picks) {
            set(2, pick)
            launch(pipelines.solve)
          }
          launch(pipelines.learn)
        }
        launch(pipelines.finish)
      },
      /** The end of a step: where the crates are now, for the particles that will meet them. */
      stepEnd() {
        if (!options.grain) return
        set(1, covering)
        launch(pipelines.uncover, coverCells)
        launch(pipelines.cover)
      },
      /** Closes the compute pass that is open, so that the page can open one of its own. */
      pause: close,
    }
  }

  /** Runs whole steps, each the passes listed in crates.wgsl, and sends them to the GPU. */
  const run = (steps: number, timed?: { clocks: GPUQuerySet; names: string[] }) => {
    if (options.hand) writeHand(steps)
    const encoder = device.createCommandEncoder()
    const passes = record(encoder, timed)
    for (let step = 0; step < steps; step++) {
      passes.stepStart()
      for (let substep = 0; substep < SUBSTEPS; substep++) {
        passes.substepBegin()
        passes.substepSolve()
      }
      passes.stepEnd()
    }
    passes.pause()
    device.queue.submit([encoder.finish()])
  }

  /** Tells the simulation where the ball under the pointer is: a radius of 0 is no ball. */
  const setBall = (x: number, y: number, z: number, radius: number) => {
    device.queue.writeBuffer(params, 32, new Float32Array([x, y, z, radius]))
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
    count,
    /** The crates: see the struct Crate in crates.wgsl. The page draws from it. */
    crates,
    /** The names of the passes, for a profile. */
    names,
    run,
    /** The passes of the crates, to write part by part among those of a page with particles. */
    record,
    /** What the particles push each crate by: grains.wgsl adds to it. */
    pushes,
    /** Into how many substeps a step is cut, when the page that runs the crates decides it. */
    setSubsteps(substeps: number) {
      device.queue.writeBuffer(params, 0, new Float32Array([STEP / substeps]))
    },
    setBall,
    moveKinematic,
    /** A trial: the push of the particles stops a crate, and does not send it back (`shove`). */
    setSoftLanding(on: boolean) {
      device.queue.writeBuffer(params, 56, new Float32Array([on ? 1 : 0]))
    },
    /** How much a ball resists rolling: 0 is not at all. */
    setRolling(rolling: number) {
      device.queue.writeBuffer(params, 60, new Float32Array([rolling]))
    },
    /** How strong gravity is, in m/s², from the next step on. */
    setGravity(gravity: number) {
      device.queue.writeBuffer(params, 4, new Float32Array([gravity]))
    },
    /** µ between two crates, and between a crate and the floor. */
    setFriction(mu: number) {
      device.queue.writeBuffer(params, 16, new Float32Array([mu]))
    },
    /** Gives the buffers back to the device: the simulation is over. */
    destroy() {
      for (const buffer of owned) buffer.destroy()
    },
    /** Starts the scene again. */
    restart() {
      restart()
      rehearse()
    },
    /** The second grid, where a particle finds the crates near it, and how many cells it has. */
    cover,
    coverCells,
    /** The buffers of the contacts, as they are now: for a test. */
    inside: () => ({ links, sets: sets[latest], contacts: contacts[latest], used }),
  }
}
export type Crates = Awaited<ReturnType<typeof makeCrates>>
