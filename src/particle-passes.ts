// The particles, ropes and cloths on the GPU: their buffers, and how a step of them is encoded,
// one pass after the other. Moved from the page of the heaps (examples/heap-simulation), where it
// was `makeSimulation`: the scene is now given from outside, and nothing here knows three.js.

import type { Quat } from './bodies.js'
import type { BodyPasses } from './body-passes.js'
import { EARTH, type Gravity, gravityTable } from './gravity.js'
import type { GroundOnGpu } from './ground-textures.js'
import { MATERIALS } from './material.js'
import { KEPT_WIDE, type ParticlePipelines } from './particle-pipelines.js'
import type { SoftGrains, SoftPasses } from './soft-passes.js'

/** The most rounds of pushes a substep can have (decision 029). */
export const MAX_ROUNDS = 12
const NO_LEVEL = 0xffffffff
const TIED_BYTES = 64 // the struct Tied of ties.wgsl
const BLOCK = 512 // cells per block of the prefix sum, as in book-blocks.wgsl

/** A clock with two entries per shader of a step, and the names of the shaders that wrote them. */
export type Profile = { clock: GPUQuerySet; names: string[] }
/**
 * A spring between the particles named `a` and `b`: the group it is solved in, which shares no
 * particle with another spring of the same group, its length at rest in meters, and whether it is
 * a link that lets a cloth bend. With `compliance`, in meters per newton, and `damping`, a ratio,
 * the spring has its own, in place of those `setSprings` gives all (decision 082).
 */
export type Link = readonly [
  a: number,
  b: number,
  group: number,
  rest: number,
  bend?: boolean,
  compliance?: number,
  damping?: number,
]
/** A cloth, as a sheet of particles: its first, how many across and down. */
export interface ParticleNet {
  first: number
  columns: number
  rows: number
  /** Whether it pushes with its surface even when only "the net" is asked to. */
  always: boolean
}

/** The particles of ropes and cloths tied to one rigid body (decision 137). */
export interface TiedBody {
  /** The row of the body. */
  body: number
  /** What they weigh together, in kg, which the body counts as its own. */
  held: number
  /** Each by its name, and where it is, as the body sees it. */
  knots: readonly { name: number; arm: readonly [number, number, number] }[]
}

export interface ParticlePassesOptions {
  /** The handle of the hand on a cloth, for each substep of a step: 16 bytes each. */
  handPath: GPUBuffer
  /** Where each particle starts and 1 / its mass, 0 for one that never moves: 4 numbers each. */
  start: Float32Array
  /** The radius of each particle, in meters. With none, all have `radius`. */
  sizes?: Float32Array
  /** How fast each particle goes at the start, in m/s: 4 numbers each, the last unused. Default: at rest. */
  velocities?: Float32Array
  /**
   * Particles that can come and leave while the world runs (decision 087): each keeps its name,
   * its row at the start, in its properties, and the passes can let sets in and out by their
   * names. Default: off, and the particles are all in, always.
   */
  names?: boolean
  /** How many are in the world at the start: the first rows; the others wait after. Default: all. */
  present?: number
  /** The rope or cloth each particle is part of, from 1 on, 0 for one on its own. */
  bodyOf?: ArrayLike<number>
  /**
   * The material of each particle, as a row of the table of pairs (decision 101): read by the
   * rounds with sizes. Default: row 0 for all.
   */
  materialOf?: ArrayLike<number>
  /**
   * The table of pairs of materials, a uniform as `makeBodyPasses` keeps it, for the rounds with
   * sizes. Default: one of its own, with the µ of `setFriction` for every pair.
   */
  materials?: GPUBuffer
  /** The springs between particles. */
  links?: readonly Link[]
  /** The cloths, for the trial of their surface. */
  nets?: readonly ParticleNet[]
  /** The floor and the walls, as planes: a normal and an offset each, 6 at most. */
  walls: readonly (readonly number[])[]
  /**
   * A ground with hills (decision 104), for pipelines made with `hills`: its grid, and the two
   * textures of its heights (decision 105), which stay whose made them.
   */
  ground?: GroundOnGpu
  /**
   * A mesh that does not move (decision 121), for pipelines made with `mesh`: the texture of its
   * tree and triangles, which stays whose made it, and the box around it.
   */
  mesh?: {
    texture: GPUTexture
    bounds: readonly [readonly number[], readonly number[]]
    thickness: number
  }
  /**
   * The corner the cells are counted from, in meters. They are kept in a table with no border
   * (spatial hashing), so it is only where cell 0 is. Default: the origin.
   */
  origin?: readonly [number, number, number]
  /** The width of a cell, in meters. */
  cell: number
  /** How much wider than a particle a cell is, in meters (decision 034). */
  margin: number
  /** Slots of the table of cells for each particle, at least. Default: 2. */
  slotsEach?: number
  /** The radius of the largest particle, in meters. */
  radius: number
  /** Seconds of a step. Default: 1/60. */
  step?: number
  /** Gravity: a vector, or sources whose pulls add up. Default: 9.81 m/s² down the Y axis. */
  gravity?: Gravity
  /** α and c of the solver (decisions 015 and 028). Default: 0.5 and 1.5. */
  alpha?: number
  levelStrength?: number
  /** Rounds of pushes in a substep. Default: 3. */
  rounds?: number
  /** Passes over the springs in a substep. Default: 3. */
  springRounds?: number
  /** The most groups of springs there is room for. Default: 12. */
  maxSpringGroups?: number
  /** Meters between two particles of a net, for its tethers. Default: 0.2. */
  netPitch?: number
  /**
   * Rigid bodies among the particles, and their passes: the two push each other in meeting.wgsl,
   * which the pipelines must have been made with.
   */
  meeting?: {
    crates: Pick<
      BodyPasses,
      | 'coverCells'
      | 'buffer'
      | 'starts'
      | 'cover'
      | 'pushes'
      | 'record'
      | 'setSubsteps'
      | 'hullsTexture'
    >
    /** What is tied to them, for pipelines made with `ties`. */
    ties?: readonly TiedBody[]
    /** Half the side and the height of the box meeting.wgsl keeps a particle in, in meters. */
    box: readonly [half: number, height: number]
    /**
     * µ between a particle and any body. Default: the one of their two materials where a table
     * of pairs is given (decision 102), and the friction between particles where none is.
     */
    friction?: number
  }
}

/**
 * The particles on the GPU and how to encode one step of them.
 */
export function makeParticlePasses(
  device: GPUDevice,
  kit: ParticlePipelines,
  options: ParticlePassesOptions,
) {
  const {
    handPath,
    start,
    sizes,
    velocities: startVelocities,
    names = false,
    present: startPresent,
    bodyOf,
    materialOf,
    materials: givenTable,
    links,
    nets = [],
    walls,
    ground,
    mesh,
    origin = [0, 0, 0],
    cell,
    margin,
    slotsEach = 2,
    radius: RADIUS,
    step: STEP = 1 / 60,
    gravity = EARTH,
    alpha = 0.5,
    levelStrength = 1.5,
    rounds: ROUNDS = 3,
    springRounds: SPRING_ROUNDS = 3,
    maxSpringGroups: MAX_SPRING_GROUPS = 12,
    netPitch = 0.2,
    meeting,
  } = options
  const count = start.length / 4
  const bytes = start.byteLength
  // The slots of the table that counts particles by cell: the first power of two that gives at
  // least `slotsEach` per particle.
  const cellCount = 2 ** Math.ceil(Math.log2(Math.max(slotsEach * count, 1024)))
  const buffers: GPUBuffer[] = []
  // Every buffer a renderer reads has a label of its own, which the browser names in its errors.
  const storage = (size: number, extra = 0, label = 'particle passes') => {
    const buffer = device.createBuffer({
      label: `force-gpu ${label}`,
      size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | extra,
    })
    buffers.push(buffer)
    return buffer
  }
  const positions = storage(bytes, GPUBufferUsage.COPY_SRC, 'particles') // read back by ?profile
  const velocities = storage(bytes, GPUBufferUsage.COPY_SRC) // read back by a test
  const predicted = [storage(bytes), storage(bytes)]
  // One slot more than the table has cells: the last is for the particles that are not in the
  // world, which the book then puts after all the others (decision 087).
  const counts = storage((cellCount + 1) * 4)
  // The address book: a row per particle, where each cell's rows begin, and the sums of the
  // blocks the prefix sum is made in
  const blockCount = Math.ceil((cellCount + 1) / BLOCK)
  // The particles kept in the order of the book (book-move.wgsl). With sizes their properties
  // move with them, in two passes of their own.
  const spare = storage(bytes)
  const book = storage(count * 4)
  const starts = storage((cellCount + 1) * 4)
  const blocks = storage(blockCount * 4)
  const levels = [storage(count * 4), storage(count * 4)]
  // Room for 6 planes, and a uniform too: round-cells-surface.wgsl reads them as a fixed array, to
  // stay within the 8 storage buffers a shader has.
  const planes = storage(6 * 16, GPUBufferUsage.UNIFORM)
  const params = device.createBuffer({
    size: 352,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(params)
  /** Writes the sources of gravity in the params: how many at byte 80, the table from byte 96. */
  const setGravity = (sources: Gravity) => {
    const table = gravityTable(sources)
    device.queue.writeBuffer(params, 80, new Uint32Array([table.count]))
    device.queue.writeBuffer(params, 96, table.sources)
  }

  // One radius or a radius each is chosen when the pipelines are made (decision 075): the scene
  // has to say the same.
  if (kit.sized !== (sizes !== undefined))
    throw new Error(
      kit.sized
        ? 'force-gpu: the pipelines were made with `sizes: true`, and the scene gives no sizes'
        : 'force-gpu: the scene gives sizes: make the pipelines with `sizes: true`',
    )
  // What a particle is, and does not change during a step: four numbers each, in one buffer, so
  // that a shader spends one of its 8 storage buffers on all of them (decision 032). The radius
  // first, then the particle's name, then its body: the cloth or the rope it is part of, from 1
  // on, or 0 for a particle on its own. The last is free, for what comes next.
  // The last is the particle's material, as a row of the table of pairs (decision 101); with
  // names (decision 087), less than 0 for a particle that is not in the world: −material − 1.
  const properties = storage(sizes || names ? count * 16 : 16, GPUBufferUsage.COPY_SRC, 'sizes') // read back by ?profile
  if (sizes || names) {
    const data = new Float32Array(count * 4)
    // the radius, then the name: the number a particle keeps while its row changes (decision 036)
    for (let i = 0; i < count; i++) {
      data[i * 4] = sizes ? sizes[i] : RADIUS
      data[i * 4 + 1] = i
      if (bodyOf) data[i * 4 + 2] = bodyOf[i]
      // its material where it is in the world; out of it, less than 0: −material − 1
      const material = materialOf?.[i] ?? 0
      data[i * 4 + 3] = i < (startPresent ?? count) ? material : -material - 1
    }
    device.queue.writeBuffer(properties, 0, data)
  }
  device.queue.writeBuffer(positions, 0, start)
  if (startVelocities) device.queue.writeBuffer(velocities, 0, startVelocities)
  for (const b of levels) device.queue.writeBuffer(b, 0, new Uint32Array(count).fill(NO_LEVEL))
  device.queue.writeBuffer(planes, 0, new Float32Array(walls.flat()))
  // The Params struct of common.wgsl: its first 80 bytes, in its order; gravity comes after.
  const data = new ArrayBuffer(80)
  const floats = new Float32Array(data)
  const words = new Uint32Array(data)
  floats.set([0, 0, 0, STEP, ...origin, cell]) // 2 and 8 to 11 are not used
  let present = startPresent ?? count
  let rows = present
  words[0] = present
  words[1] = rows
  floats.set([RADIUS, alpha, levelStrength], 12)
  words[15] = walls.length
  floats[19] = margin // 16 to 18 belong to the spring, not used here
  device.queue.writeBuffer(params, 0, data)
  setGravity(gravity)

  const group = (p: GPUComputePipeline, entries: GPUBuffer[]) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: entries.map((buffer, binding) => ({ binding, resource: { buffer } })),
    })
  // A ground with hills: the struct Ground of ground.wgsl, and the texture of its heights. The
  // shaders that meet it have them in a group of their own, the second, so that their first
  // stays as it is in a world with no hills.
  if (kit.hills !== (ground !== undefined)) {
    throw new Error('a ground with hills goes with pipelines made with `hills`, and only with them')
  }
  let groundValues: GPUBuffer | undefined
  let groundNow = ground
  /** Writes the grid of the ground: where it begins, how far apart its points are, how many. */
  const writeGround = (given: GroundOnGpu) => {
    if (!groundValues) return
    const values = new ArrayBuffer(24) // the friction and the material after them stay
    new Float32Array(values, 0, 4).set([...given.origin, ...given.cell])
    new Uint32Array(values, 16, 2).set([given.columns, given.rows])
    device.queue.writeBuffer(groundValues, 0, values)
  }
  if (kit.mesh !== (mesh !== undefined)) {
    throw new Error('a mesh goes with pipelines made with `mesh`, and only with them')
  }
  if (ground) {
    groundValues = device.createBuffer({
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    buffers.push(groundValues)
    writeGround(ground)
  }
  // A mesh that does not move: the struct MeshValues of mesh.wgsl, the box around it with the
  // friction and the material in the fourth place of each corner.
  let meshValues: GPUBuffer | undefined
  if (mesh) {
    meshValues = device.createBuffer({
      size: 48,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    buffers.push(meshValues)
    device.queue.writeBuffer(meshValues, 0, new Float32Array(mesh.bounds[0]))
    device.queue.writeBuffer(meshValues, 16, new Float32Array(mesh.bounds[1]))
    device.queue.writeBuffer(meshValues, 32, new Float32Array([mesh.thickness]))
  }
  // The planes kept for a substep (decision 128), in a world with a mesh: what each particle has
  // under it, asked once by kept-ask.wgsl and read by the levels, the rounds and finish. Four
  // texels a particle, in a texture, since those passes have no storage buffer to spare.
  const kept = kit.ask
    ? device.createTexture({
        label: 'force-gpu kept planes',
        size: [KEPT_WIDE * 4, Math.max(Math.ceil(count / KEPT_WIDE), 1)],
        format: 'rgba32float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      })
    : undefined
  /**
   * The second group of a pipeline that meets a ground with hills or a mesh: nothing, in a world
   * with neither. The levels, the rounds and finish read the hills and the mesh; with a mesh
   * they read the planes kept too, and the pass that asks reads all but those, which it writes.
   */
  const groundGroup = (p: GPUComputePipeline, withKept: boolean) => {
    const entries: GPUBindGroupEntry[] = []
    if (groundValues && groundNow) {
      entries.push(
        { binding: 0, resource: { buffer: groundValues } },
        { binding: 1, resource: groundNow.heights.createView() },
        { binding: 2, resource: groundNow.tops.createView() },
      )
    }
    // after those of the hills: what the mesh is, and its texture
    if (meshValues && mesh) {
      entries.push(
        { binding: 3, resource: { buffer: meshValues } },
        { binding: 4, resource: mesh.texture.createView() },
      )
    }
    if (kept && withKept) entries.push({ binding: 5, resource: kept.createView() })
    return entries.length > 0
      ? device.createBindGroup({ layout: p.getBindGroupLayout(1), entries })
      : undefined
  }
  // The drift of predict-drift.wgsl: the time, how strong it is and how wide its currents.
  const drift = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(drift)
  device.queue.writeBuffer(drift, 0, new Float32Array([0, 0, 0.5]))
  const predictGroup = group(kit.predict, [
    params,
    positions,
    velocities,
    predicted[0],
    ...(kit.drift ? [drift] : []),
  ])
  const bookGroups = {
    count: group(kit.bookCount, [params, predicted[0], counts, properties]),
    blocks: group(kit.bookBlocks, [counts, blocks]),
    scan: group(kit.bookScan, [blocks]),
    ends: group(kit.bookEnds, [counts, blocks, starts]),
    fill: group(kit.bookFill, [params, predicted[0], starts, book, properties]),
    // Moving the particles into the order of the book, in a substep whose levels are read from
    // levels[k]. The spare buffers: the second buffer of the rounds, free until the first round,
    // one more for the predicted positions, and the levels the substep is about to write.
    move: [0, 1].map((k) =>
      group(kit.bookMove, [
        book,
        positions,
        predicted[0],
        levels[k],
        predicted[1],
        spare,
        levels[1 - k],
        params,
      ]),
    ),
    settle: [0, 1].map((k) =>
      group(kit.bookSettle, [
        predicted[1],
        spare,
        levels[1 - k],
        positions,
        predicted[0],
        levels[k],
        params,
      ]),
    ),
  }
  // The friction of the rounds, the struct Rub: µ between two particles, or with sizes the
  // largest µ of any two materials; the materials of the walls, 5 bits each; µ against each wall.
  const rub = device.createBuffer({
    size: 48,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(rub)
  // The table of pairs of materials, for the rounds with sizes and for where particles meet
  // bodies: the one given, the bodies', or one of its own that `setFriction` fills with one µ
  // for all.
  const ownTable = givenTable
    ? undefined
    : device.createBuffer({
        size: MATERIALS * MATERIALS * 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      })
  if (ownTable) buffers.push(ownTable)
  const table = givenTable ?? ownTable
  const spareProperties = storage(sizes || names ? count * 16 : 16)
  const propertyGroups =
    (sizes || names) && kit.moveProperties
      ? [
          group(kit.moveProperties[0], [book, properties, spareProperties, params]),
          group(kit.moveProperties[1], [spareProperties, properties, params]),
        ]
      : undefined
  // The springs (decision 037): one list, each spring once, sorted into groups that share no
  // particle. A register says in which row each name is. One dispatch per group, in place on the
  // predicted positions, before the levels and the rounds of the contacts.
  const springs = links && kit.springKit ? [...links].sort((p, q) => p[2] - q[2]) : []
  // read back by a page that wants to know where a named particle is
  const rowOf = storage(springs.length ? count * 4 : 4, GPUBufferUsage.COPY_SRC, 'register')
  // Before the first substep files them, the particles are in the order of their names: what is
  // drawn from the register before the simulation runs is then in its place.
  if (springs.length)
    device.queue.writeBuffer(
      rowOf,
      0,
      Uint32Array.from({ length: count }, (_, i) => i),
    )
  const springList = storage(Math.max(springs.length, 1) * 20) // the Spring struct: 5 numbers
  // what each spring has asked for so far in this substep: its running total (chapter 064)
  const springTotals = storage(Math.max(springs.length, 1) * 4)
  const writeSprings = (compliance: number, damping = 0, bendCompliance = 0) => {
    const data = new ArrayBuffer(springs.length * 20)
    const names = new Uint32Array(data)
    const floats = new Float32Array(data)
    springs.forEach(([a, b, , rest, bend, own, ownDamping], i) => {
      names.set([a, b], i * 5)
      floats.set(
        [rest, own ?? (bend ? bendCompliance : compliance), ownDamping ?? damping],
        i * 5 + 2,
      )
    })
    if (springs.length) device.queue.writeBuffer(springList, 0, data)
  }
  writeSprings(0)
  const registerGroup =
    springs.length && kit.springKit ? group(kit.springKit[0], [properties, rowOf]) : undefined
  // each group: where it begins in the list and how many springs, then its bind group
  const groupCount = springs.length ? springs[springs.length - 1][2] + 1 : 0
  if (groupCount > MAX_SPRING_GROUPS)
    throw new Error(
      `${groupCount} groups of springs, more than the ${MAX_SPRING_GROUPS} there is room for`,
    )
  const springGroups = Array.from({ length: groupCount }, (_, g) => g).flatMap((g) => {
    const first = springs.findIndex((link) => link[2] === g)
    const n = springs.filter((link) => link[2] === g).length
    if (!n || !kit.springKit) return []
    // two bind groups: for the first pass of a substep, where the running totals start from zero,
    // and for the others
    const pipeline = kit.springKit[1]
    const [fresh, later] = [1, 0].map((flag) => {
      const part = device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      })
      buffers.push(part)
      device.queue.writeBuffer(part, 0, new Uint32Array([first, n, flag]))
      return group(pipeline, [
        params,
        part,
        springList,
        rowOf,
        predicted[0],
        springTotals,
        positions, // where each particle began the substep: the damping measures from there
      ])
    })
    return [{ workgroups: Math.ceil(n / 64), fresh, later }]
  })
  // The hand on a cloth (grab.wgsl): for every name, where that particle is held from the handle
  // and how firmly, and the handle of this substep, copied from `handPath` as the ball is.
  const grabbed = storage(kit.grab && sizes ? count * 16 : 16)
  const handle = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(handle)
  const grabGroup =
    kit.grab && sizes ? group(kit.grab, [properties, predicted[0], grabbed, handle]) : undefined
  let grabbing = false
  let springRounds = SPRING_ROUNDS
  // The trial of the cloth's surface: two places for every particle, worked out at every substep
  // for those of a cloth (normals.wgsl), the shape of each cloth, and the way the round pushes.
  const surfaced = kit.normals !== undefined && nets.length > 0 && sizes !== undefined
  const normals = storage(surfaced ? bytes * 2 : 32)
  const netShapes = storage(Math.max(nets.length, 1) * 16)
  const surface = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(surface)
  const tetherValues = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(tetherValues)
  device.queue.writeBuffer(tetherValues, 0, new Float32Array([netPitch, 0, 1]))
  // The rounds leave the positions in one buffer or the other, as their number is even or odd:
  // what comes after them has a bind group for each, and `ends` makes the two.
  const ends = <T>(make: (left: GPUBuffer) => T) => [make(predicted[0]), make(predicted[1])]
  const tetherGroups =
    surfaced && kit.tethers
      ? ends((left) =>
          group(kit.tethers as GPUComputePipeline, [
            tetherValues,
            properties,
            rowOf,
            left,
            netShapes,
          ]),
        )
      : undefined
  const normalsGroup =
    surfaced && kit.normals
      ? group(kit.normals, [properties, rowOf, positions, normals, netShapes])
      : undefined
  // Levels alternate between two buffers, a step each; positions between two, a round each.
  // The levels and the rounds read the cells of the book: the counts and the starts, then, after
  // their other buffers, the properties, with sizes, and the book, unless in order.
  const levelsKit = kit.levels
  const roundKit = kit.round
  const bookLast = sizes ? [properties] : []
  const levelGroups = [0, 1].map((k) =>
    group(levelsKit, [
      params,
      predicted[0],
      counts,
      starts,
      planes,
      levels[k],
      levels[1 - k],
      ...bookLast,
    ]),
  )
  const roundGroups = [0, 1].map((k) =>
    [0, 1].map((from) =>
      group(roundKit, [
        params,
        predicted[from],
        predicted[1 - from],
        counts,
        starts,
        planes,
        levels[1 - k],
        positions, // where each particle was when the substep began: friction measures from there
        rub,
        ...bookLast,
        ...(kit.surface ? [normals, surface] : []),
        ...(sizes && table ? [table] : []),
      ]),
    ),
  )
  // The struct Finish of finish-limit.wgsl: the speed limit, in m/s, the drag, the rest, and the
  // rest of each material.
  const limit = device.createBuffer({
    size: 160,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(limit)
  const finishGroups = ends((left) =>
    group(kit.finish, [
      params,
      positions,
      velocities,
      left,
      limit,
      properties,
      planes,
      table as GPUBuffer, // the one given, or its own
    ]),
  )
  const groundGroups = () => ({
    ask: kit.ask ? groundGroup(kit.ask, false) : undefined,
    levels: groundGroup(levelsKit, true),
    round: groundGroup(roundKit, true),
    finish: groundGroup(kit.finish, true),
  })
  // The pass that asks, on the positions the levels and the first round read.
  const askGroup =
    kit.ask && kept
      ? device.createBindGroup({
          layout: kit.ask.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: params } },
            { binding: 1, resource: { buffer: predicted[0] } },
            { binding: 2, resource: kept.createView() },
            ...(sizes ? [{ binding: 3, resource: { buffer: properties } }] : []),
          ],
        })
      : undefined
  let groundOf = groundGroups()
  // Where the particles meet the crates (grains.wgsl): on the positions the rounds leave.
  let meetingGroups: GPUBindGroup[] | undefined
  let grainsBuffer: GPUBuffer | undefined
  let countingGroups: GPUBindGroup[] | undefined
  const meetingKit = kit.meeting
  if (meeting && meetingKit) {
    const grains = device.createBuffer({
      size: 64,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    buffers.push(grains)
    grainsBuffer = grains
    const values = new ArrayBuffer(32)
    new Uint32Array(values, 0, 1).set([meeting.crates.coverCells])
    // with no walls, the box a particle is kept in by grains.wgsl is far away on every side
    // and with a gravity toward a point, no floor: a height below 0 says so
    new Float32Array(values, 4, 3).set([RADIUS, ...meeting.box])
    device.queue.writeBuffer(grains, 0, values)
    // how many particles are in the world, after the 10 numbers above
    device.queue.writeBuffer(grains, 40, new Uint32Array([present]))
    meetingGroups = ends((left) =>
      group(meetingKit.pipeline, [
        grains,
        left,
        meeting.crates.buffer,
        meeting.crates.cover,
        meeting.crates.pushes,
        positions,
        normals,
        properties,
        table as GPUBuffer, // one of the two is always there
      ]),
    )
    countingGroups = ends((left) =>
      group(meetingKit.counting, [
        grains,
        left,
        meeting.crates.buffer,
        meeting.crates.cover,
        meeting.crates.pushes,
        positions,
        normals,
      ]),
    )
  }
  // What is tied to a body (ties.wgsl): the bodies that hold something, then each knot. The passes
  // before the rounds write on the buffer the springs do, those after on the one the rounds leave.
  const tied = meeting?.ties ?? []
  const knotCount = tied.reduce((sum, { knots }) => sum + knots.length, 0)
  const tiedBuffer = storage(Math.max(tied.length, 1) * TIED_BYTES)
  const knotBuffer = storage(Math.max(knotCount, 1) * 16)
  const kitTies = kit.ties
  let tieGroups:
    | { begin: GPUBindGroup; again: GPUBindGroup; give: GPUBindGroup[]; follow: GPUBindGroup[] }
    | undefined
  if (tied.length > 0 && !(kitTies && meeting)) {
    throw new Error('what is tied to a body goes with pipelines made with `ties`')
  }
  if (tied.length > 0 && kitTies && meeting) {
    const heads = new ArrayBuffer(tied.length * TIED_BYTES)
    const knotData = new ArrayBuffer(knotCount * 16)
    let first = 0
    tied.forEach(({ body, held, knots }, t) => {
      new Uint32Array(heads).set([body, first, knots.length], (t * TIED_BYTES) / 4)
      new Float32Array(heads)[(t * TIED_BYTES) / 4 + 3] = held
      for (const { name, arm } of knots) {
        new Float32Array(knotData).set(arm, first * 4)
        new Uint32Array(knotData)[first * 4 + 3] = name
        first++
      }
    })
    device.queue.writeBuffer(tiedBuffer, 0, heads)
    device.queue.writeBuffer(knotBuffer, 0, knotData)
    const { buffer: crates, starts: began, pushes } = meeting.crates
    const of = (pipeline: GPUComputePipeline, left: GPUBuffer, bindings: number[]) => {
      const all = [params, crates, began, tiedBuffer, knotBuffer, rowOf, left, pushes]
      return device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: bindings.map((binding) => ({ binding, resource: { buffer: all[binding] } })),
      })
    }
    tieGroups = {
      begin: of(kitTies.begin, predicted[0], [1, 3, 4, 5, 6]),
      again: of(kitTies.again, predicted[0], [1, 3, 4, 5, 6]),
      give: ends((left) => of(kitTies.give, left, [0, 1, 2, 3, 4, 5, 6, 7])),
      follow: ends((left) => of(kitTies.follow, left, [1, 3, 4, 5, 6])),
    }
  }
  // The second group of the two passes that meet the bodies: the texture of the hulls, made
  // again when the bodies have another. In a world with no hull too, where it is one row of
  // nothing: the shader names the texture, so the layout of its passes asks for it.
  let hullsBound: GPUTexture | undefined
  let hullGroups: { counting: GPUBindGroup; meeting: GPUBindGroup; give?: GPUBindGroup } | undefined
  const hullsNow = () => {
    if (!meeting || !meetingKit) return undefined
    const texture = meeting.crates.hullsTexture()
    if (texture !== hullsBound || !hullGroups) {
      hullsBound = texture
      const of = (p: GPUComputePipeline) =>
        device.createBindGroup({
          layout: p.getBindGroupLayout(1),
          entries: [{ binding: 0, resource: texture.createView() }],
        })
      hullGroups = {
        counting: of(meetingKit.counting),
        meeting: of(meetingKit.pipeline),
        give: tieGroups && kitTies && of(kitTies.give),
      }
    }
    return hullGroups
  }
  // The passes run over the particles in the world (decision 087); predict and the book over
  // `rows`, all of them in the steps after some came or left.
  let workgroups = Math.ceil(present / 64)
  let rowGroups = Math.ceil(rows / 64)
  // Sets that come in or leave (comings.wgsl): what each does, and where each name starts.
  const ops = device.createBuffer({
    size: 16 + 16 * 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(ops)
  const origins = storage(names ? count * 32 : 32)
  const comingsGroup = names
    ? group(kit.comings, [ops, properties, positions, velocities, origins, levels[0], levels[1]])
    : undefined
  const blockWorkgroups = Math.ceil(blockCount / 64)
  let parity = 0
  let substeps = 1
  let rounds = ROUNDS
  let levelsOn = true // the levels pass runs only when the rounds read the levels, c > 0
  // the soft bodies that hold their shape, if the world has some: their passes take their turns
  // among those of the particles
  let soft: SoftPasses | undefined

  return {
    particleCount: count,
    radius: RADIUS,
    // four numbers per particle, the radius first: for who draws them
    propertiesBuffer: sizes ? properties : undefined,
    // the register: for each name, the row of that particle now (decision 036)
    registerBuffer: springs.length ? rowOf : undefined,
    positionBuffer: positions,
    /** The speeds of the particles, in the same order: for a test. */
    velocityBuffer: velocities,
    substepCount: 0,
    /** What the passes of the soft bodies read of the particles, to push them (soft-passes.ts). */
    grains: {
      ends: predicted,
      began: positions,
      properties,
      room: count,
      radius: RADIUS,
      sized: sizes !== undefined,
    } satisfies SoftGrains,
    /** Gives the passes of the soft bodies of the world, made after these: they read their buffers. */
    withSoft(passes: SoftPasses) {
      soft = passes
    },

    get substeps() {
      return substeps
    },

    /**
     * One step of 1/60 s, cut into substeps. Each one: predict, the address book, the levels, the
     * rounds, the bodies, finish. A hand on a cloth reads its handle of each substep from `handPath`,
     * from entry `from` on. With a `clock`, the GPU clock is read when the
     * first substep starts and when the last one ends. With a `profile`, every shader runs in a
     * compute pass of its own, between two readings of the profile's clock, and its name is added
     * to the profile's names: pass k of the step wrote entries 2k and 2k + 1.
     */
    encode(encoder: GPUCommandEncoder, from: number, clock?: GPUQuerySet, profile?: Profile) {
      // The crates, where the page has them, take their turns among the passes of the particles:
      // their passes are written by the crates' own code, in compute passes of their own.
      const cratePasses = meeting?.crates.record(encoder)
      soft?.ready(substeps)
      for (let s = 0; s < substeps; s++) {
        const first = s === 0
        const last = s === substeps - 1
        // Once a step, who is near whom among the crates; then each moves on by its speed.
        if (cratePasses) {
          if (first) cratePasses.stepStart()
          cratePasses.substepBegin()
          cratePasses.pause()
        }
        if (grabbing) encoder.copyBufferToBuffer(handPath, (from + s) * 16, handle, 0, 16)
        // The address book is made again at every substep: its counts start from nothing.
        encoder.clearBuffer(counts)
        soft?.clear(encoder, handPath, from + s)
        // The clock is read when the first pass of the step begins and when its last ends. With
        // crates a substep is two passes, with theirs in between: the second is the one that ends.
        const timed = (begins: boolean, ends: boolean): GPUComputePassDescriptor | undefined =>
          clock && (begins || ends)
            ? {
                timestampWrites: {
                  querySet: clock,
                  beginningOfPassWriteIndex: begins ? 0 : undefined,
                  endOfPassWriteIndex: ends ? 1 : undefined,
                },
              }
            : undefined
        let whole = profile
          ? undefined
          : encoder.beginComputePass(timed(first, last && !cratePasses))
        const dispatch = (
          name: string,
          p: GPUComputePipeline,
          g: GPUBindGroup,
          n = workgroups,
          second?: GPUBindGroup, // the ground, for the passes that meet one with hills
        ) => {
          const k = profile?.names.push(name) ?? 0
          const pass =
            whole ??
            encoder.beginComputePass({
              timestampWrites: {
                querySet: (profile as Profile).clock,
                beginningOfPassWriteIndex: 2 * k - 2,
                endOfPassWriteIndex: 2 * k - 1,
              },
            })
          pass.setPipeline(p)
          pass.setBindGroup(0, g)
          if (second) pass.setBindGroup(1, second)
          if (n > 0) pass.dispatchWorkgroups(n) // a launch of nothing would warn in the console
          if (!whole) pass.end()
        }
        dispatch('predict', kit.predict, predictGroup, rowGroups)
        // The address book, made again at every substep: the cells are read at every round.
        dispatch('count', kit.bookCount, bookGroups.count, rowGroups)
        dispatch('sum', kit.bookBlocks, bookGroups.blocks, blockWorkgroups)
        dispatch('sum', kit.bookScan, bookGroups.scan, 1)
        dispatch('sum', kit.bookEnds, bookGroups.ends, blockWorkgroups)
        dispatch('fill', kit.bookFill, bookGroups.fill, rowGroups)
        // The particles are kept in the order of the book (decision 033), and what each is with them.
        dispatch('move', kit.bookMove, bookGroups.move[parity], rowGroups)
        dispatch('move', kit.bookSettle, bookGroups.settle[parity], rowGroups)
        if (propertyGroups && kit.moveProperties) {
          dispatch('move', kit.moveProperties[0], propertyGroups[0], rowGroups)
          dispatch('move', kit.moveProperties[1], propertyGroups[1], rowGroups)
        }
        // The hand moves its particles before the springs, which then pull the rest along.
        if (grabbing && grabGroup && kit.grab) dispatch('grab', kit.grab, grabGroup)
        if (registerGroup && kit.springKit) {
          dispatch('names', kit.springKit[0], registerGroup)
          for (let r = 0; r < springRounds; r++) {
            // what is tied to a body starts each pass from where the body is
            if (tieGroups && kitTies) {
              const pass = r === 0 ? 'begin' : 'again'
              dispatch('ties', kitTies[pass], tieGroups[pass], tied.length)
            }
            for (const g of springGroups)
              dispatch('springs', kit.springKit[1], r === 0 ? g.fresh : g.later, g.workgroups)
          }
        }
        // The soft bodies: what they are near, and their own small steps.
        soft?.begin(dispatch)
        // the normals of the net, from where its particles began the substep, found by their names
        if (normalsGroup && kit.normals) dispatch('normals', kit.normals, normalsGroup)
        // The tethers of a net, before the rounds, on the buffer the first round reads: after
        // them, a net pulled back up went through the loose particles lying on it.
        if (tetherGroups && kit.tethers) dispatch('tethers', kit.tethers, tetherGroups[0])
        // with a mesh: what each particle has under it, asked once for the whole substep
        if (kit.ask && askGroup) dispatch('ask', kit.ask, askGroup, workgroups, groundOf.ask)
        if (levelsOn) {
          dispatch('levels', levelsKit, levelGroups[parity], workgroups, groundOf.levels)
        }
        for (let r = 0; r < rounds; r++) {
          dispatch('rounds', roundKit, roundGroups[parity][r % 2], workgroups, groundOf.round)
        }
        const end = rounds % 2 // the buffer the last round wrote
        // the particles and the soft bodies push each other
        soft?.meet(dispatch, end)
        // Then the particles and the crates push each other, and the crates are solved, holding
        // to where the particles left them (decision 053). The particles finish after.
        if (meetingKit && meetingGroups && countingGroups && cratePasses) {
          const withHulls = hullsNow()
          // what the ropes tied to them pulled the bodies by
          if (tieGroups && kitTies) {
            dispatch('ties', kitTies.give, tieGroups.give[end], tied.length, withHulls?.give)
          }
          dispatch(
            'crates',
            meetingKit.counting,
            countingGroups[end],
            workgroups,
            withHulls?.counting,
          )
          dispatch(
            'crates',
            meetingKit.pipeline,
            meetingGroups[end],
            workgroups,
            withHulls?.meeting,
          )
          whole?.end()
          cratePasses.substepSolve()
          if (last) cratePasses.stepEnd()
          cratePasses.pause()
          if (!profile) whole = encoder.beginComputePass(timed(false, last))
          if (tieGroups && kitTies) {
            dispatch('ties', kitTies.follow, tieGroups.follow[end], tied.length)
          }
        }
        dispatch('finish', kit.finish, finishGroups[end], workgroups, groundOf.finish)
        soft?.finish(dispatch)
        if (last) soft?.draw(dispatch)
        whole?.end()
        parity = 1 - parity
        this.substepCount++
      }
    },

    /**
     * α, c, the substeps and the speed limit, from the next step on. A substep lasts 1/60 s
     * divided by their number: predict and finish read it from the params. No particle may go
     * faster than `maxSpeed`, in m/s, 0 for no limit (decisions 017 to 019). With c = 0 the levels
     * are not computed: the levels of the pile then catch up in a few steps when c comes back.
     */
    setSolver(alpha: number, levelStrength: number, count: number, maxSpeed: number) {
      substeps = count
      levelsOn = levelStrength > 0
      meeting?.crates.setSubsteps(count)
      // A particle that touches a crate tells it if it moves: more than 10 cm/s is not at rest,
      // more than 50 cm/s is moving for real. As distances in a substep.
      if (grainsBuffer) {
        const h = STEP / count
        device.queue.writeBuffer(grainsBuffer, 16, new Float32Array([0.1 * h, 0.5 * h, h]))
      }
      device.queue.writeBuffer(params, 3 * 4, new Float32Array([STEP / count]))
      device.queue.writeBuffer(params, 13 * 4, new Float32Array([alpha, levelStrength]))
      device.queue.writeBuffer(limit, 0, new Float32Array([maxSpeed]))
    },

    /** How many rounds of pushes in a substep, from the next step on: 1 to MAX_ROUNDS. */
    setRounds(count: number) {
      rounds = Math.min(Math.max(Math.round(count), 1), MAX_ROUNDS)
    },

    /** The floor and the walls, given again: 6 planes at most, a normal and an offset each. */
    setWalls(given: readonly (readonly number[])[]) {
      device.queue.writeBuffer(planes, 0, new Float32Array(given.flat()))
      device.queue.writeBuffer(params, 60, new Uint32Array([given.length]))
    },

    /** The floor and the walls, turned as the box is: only their normals change. */
    setBox(turn: Quat) {
      const [qx, qy, qz, qw] = turn
      // a vector v turned by a quaternion (q, w): v + 2 q × (q × v + w v)
      const data = walls.flatMap(([x, y, z, offset]) => {
        const cx = qy * z - qz * y + qw * x
        const cy = qz * x - qx * z + qw * y
        const cz = qx * y - qy * x + qw * z
        return [
          x + 2 * (qy * cz - qz * cy),
          y + 2 * (qz * cx - qx * cz),
          z + 2 * (qx * cy - qy * cx),
          offset,
        ]
      })
      device.queue.writeBuffer(planes, 0, new Float32Array(data))
    },

    /**
     * The springs, as two names and a rest length: for who measures how far they stretch. Without
     * the bend links, which are meant to give.
     */
    springs: springs.filter((link) => !link[4]).map(([a, b, , rest]) => [a, b, rest] as const),
    /**
     * How many passes over the springs in a substep, their compliance, 1 / stiffness in meters
     * per newton, 0 for a rod, their damping ratio, 0 for none, and the compliance of the bend links.
     */
    setSprings(rounds: number, compliance: number, damping: number, bendCompliance = 0) {
      springRounds = rounds
      writeSprings(compliance, damping, bendCompliance)
    },
    /** Passes over the springs in a substep, from the next step on: their values stay. */
    setSpringRounds(rounds: number) {
      springRounds = rounds
    },

    /** The drag on every particle, in 1 / s: 0 is none (finish-limit.wgsl). */
    /**
     * The trials of a cloth that must hold crates: how much longer than the net a tether is, 0
     * for none; the part of a tether from which a particle gives way less; whether a particle
     * of a cloth leaves a crate along the cloth's normal; and half the thickness of the cloth's
     * surface, in meters, how near its particles a crate then comes.
     */
    setCloth(slack: number, taut: number, byNormal: boolean, half: number) {
      device.queue.writeBuffer(tetherValues, 4, new Float32Array([slack, taut]))
      if (grainsBuffer)
        device.queue.writeBuffer(grainsBuffer, 32, new Float32Array([byNormal ? 1 : 0, half]))
    },
    setDrag(drag: number) {
      device.queue.writeBuffer(limit, 4, new Float32Array([drag]))
    },
    /**
     * Rest: a particle that moved less than this part of g × h² in a substep stays where it was
     * (finish-limit.wgsl, decision 064). 0 is none.
     */
    /** Gravity, from the next step on: a vector, or sources whose pulls add up. */
    setGravity,

    setStill(part: number, ofBodies = 0, byMaterial?: readonly number[]) {
      // for the particles of a cloth or a rope, a part of their own: only where particles have
      // properties, on a page with sizes
      device.queue.writeBuffer(limit, 8, new Float32Array([part, sizes ? ofBodies : 0]))
      // and a part for each material, where particles have one each (decision 101)
      const each = new Float32Array(MATERIALS)
      if (byMaterial) each.set(byMaterial.slice(0, MATERIALS))
      device.queue.writeBuffer(limit, 16, each)
      device.queue.writeBuffer(limit, 144, new Uint32Array([sizes && byMaterial ? 1 : 0]))
    },

    /**
     * The drift, from the next step on: the time, in seconds, how strong it is, in m/s², and how
     * wide its currents, in radians per meter. Only on a page with a drift.
     */
    setDrift(time: number, strength: number, scale: number) {
      device.queue.writeBuffer(drift, 0, new Float32Array([time, strength, scale]))
    },

    /**
     * A hand takes hold of a cloth, or lets it go. `held` has four numbers for every name: where
     * that particle is from the handle, in meters, and its weight, 1 for the firmest hold and 0
     * for a particle left alone. While it holds, each substep reads its handle from the path
     * given when the simulation was made. With nothing, the hand lets go.
     */
    grab(held?: Float32Array) {
      grabbing = held !== undefined && grabGroup !== undefined
      if (held && grabbing) device.queue.writeBuffer(grabbed, 0, held)
    },

    /**
     * The surface of the cloths (round-cells-surface.wgsl): half the thickness of a cloth, in
     * meters, and whether a cloth ends with a rounded edge.
     */
    /**
     * Which cloths push with their surface: all of them, or the net alone (the only cloth of the
     * page of the net, the one that catches on the page of the pile). The others push with their
     * spheres. The fourth number of each cloth in the table normals.wgsl reads.
     */
    setSurfaced(which: 'all' | 'net') {
      const table = nets.flatMap(({ first, columns, rows, always }) => [
        first,
        columns,
        rows,
        which === 'all' || always ? 1 : 0,
      ])
      device.queue.writeBuffer(netShapes, 0, new Uint32Array(table))
    },

    setSurface(half: number, rounded: boolean) {
      const data = new ArrayBuffer(16)
      new Float32Array(data).set([half])
      new Uint32Array(data).set([rounded ? 1 : 0], 1)
      device.queue.writeBuffer(surface, 0, data)
    },

    /** µ, how much of their slide two touching particles take back: 0 is none (decision 020). */
    setFriction(mu: number, most = mu, own = 0) {
      // with sizes the rounds read µ pair by pair, and this number only says whether any is
      device.queue.writeBuffer(rub, 0, new Float32Array([sizes ? most : mu]))
      if (ownTable) {
        // no table of materials was given: one µ for every pair, and against every wall
        device.queue.writeBuffer(rub, 16, new Float32Array(8).fill(mu))
        {
          const all = new Float32Array(MATERIALS * MATERIALS * 4)
          for (let at = 0; at < all.length; at += 4) all[at] = mu
          device.queue.writeBuffer(ownTable, 0, all)
        }
      }
      if (grainsBuffer) {
        // Between a particle and a body: µ of their two materials, which −1 asks for, where a
        // table is given (decision 102); unless ?grainFriction= asks for one µ, or there is no
        // table, and then it is the friction between particles.
        const one = meeting?.friction ?? (givenTable ? -1 : mu)
        device.queue.writeBuffer(grainsBuffer, 28, new Float32Array([one]))
        // the material of all the particles, `own`, where they have not one each
        device.queue.writeBuffer(grainsBuffer, 44, new Int32Array([sizes ? -1 : own]))
      }
      // and for the bounce off the walls, in finish
      device.queue.writeBuffer(limit, 148, new Int32Array([sizes ? -1 : own]))
    },

    /**
     * Gives the ground again, after it changed its grid or its size (decision 108): other
     * textures, or the same with another place and other squares. For passes made with one.
     */
    setGround(given: GroundOnGpu) {
      if (!groundValues) return
      groundNow = given
      writeGround(given)
      groundOf = groundGroups()
    },

    /**
     * The friction against a ground with hills: the row of its material in the table of pairs,
     * and µ between it and the one material of the particles, for the rounds that read no
     * material for each.
     */
    setGroundFriction(row: number, mu: number) {
      if (!groundValues) return
      const data = new ArrayBuffer(8)
      new Float32Array(data, 0, 1).set([mu])
      new Uint32Array(data, 4, 1).set([row])
      device.queue.writeBuffer(groundValues, 24, data)
    },

    /**
     * The friction against a mesh that does not move: the row of its material in the table of
     * pairs, and µ between it and the one material of the particles.
     */
    setMeshFriction(row: number, mu: number) {
      if (!meshValues) return
      // in the struct of mesh.wgsl: after the low corner of its box, and after the high one
      device.queue.writeBuffer(meshValues, 12, new Float32Array([mu]))
      device.queue.writeBuffer(meshValues, 28, new Uint32Array([row]))
    },

    /**
     * The friction against each wall (decision 101): the row of its material in the table of
     * pairs, for the rounds with sizes, and µ between it and the one material of the particles,
     * for the others. In the order of the walls.
     */
    setWallFriction(rows: readonly number[], mus: readonly number[]) {
      const packed = rows.reduce((bits, row, k) => bits | ((row & 31) << (5 * k)), 0)
      device.queue.writeBuffer(rub, 4, new Uint32Array([packed >>> 0]))
      device.queue.writeBuffer(limit, 152, new Uint32Array([packed >>> 0])) // for the bounce
      const each = new Float32Array(8)
      each.set(mus.slice(0, 8))
      device.queue.writeBuffer(rub, 16, each)
    },

    /**
     * The bounce of particles off walls and bodies (decision 103): `most`, the largest bounce of
     * any two materials, 0 for none at all; `pull`, the strongest gravity of the world, in
     * m/s², for the threshold against a body: twice what it adds in a substep; and `fall`, the
     * gravity that is the same everywhere, for the speed a particle meets a body with.
     */
    setBounce(most: number, pull: number, fall: readonly number[] = [0, 0, 0]) {
      device.queue.writeBuffer(limit, 156, new Float32Array([most]))
      if (grainsBuffer) {
        const threshold = most > 0 ? Math.max((2 * pull * STEP) / substeps, 1e-6) : 0
        device.queue.writeBuffer(grainsBuffer, 48, new Float32Array([...fall, threshold]))
      }
    },

    /** How many particles are in the world now, the first rows (decision 087). */
    get present() {
      return present
    },

    /**
     * Says how many particles are in the world from the next step on, the first rows; with
     * `sorting`, predict and the book run over all the rows in those steps, so that the book puts
     * those that came first and those that left last. After them, call it again without.
     */
    setPresent(n: number, sorting = false) {
      present = n
      rows = sorting ? count : n
      workgroups = Math.ceil(present / 64)
      rowGroups = Math.ceil(rows / 64)
      device.queue.writeBuffer(params, 0, new Uint32Array([present, rows]))
      if (grainsBuffer) device.queue.writeBuffer(grainsBuffer, 40, new Uint32Array([present]))
    },

    /**
     * Where the particles of names `first` on start when their set comes in, and how fast: four
     * numbers each for the place and 1 / mass, three for the speed. With names alone.
     */
    setOrigins(first: number, places: Float32Array, speeds?: Float32Array) {
      const n = places.length / 4
      const data = new Float32Array(n * 8)
      for (let k = 0; k < n; k++) {
        data.set(places.subarray(k * 4, k * 4 + 4), k * 8)
        if (speeds) data.set(speeds.subarray(k * 3, k * 3 + 3), k * 8 + 4)
      }
      device.queue.writeBuffer(origins, first * 32, data)
    },

    /**
     * Lets sets of particles in, from where `setOrigins` said, and out, by their names, before
     * the steps encoded next (comings.wgsl). With names alone; 16 sets at once at most.
     */
    comings(
      encoder: GPUCommandEncoder,
      sets: readonly { first: number; count: number; enters: boolean }[],
    ) {
      if (!comingsGroup || sets.length === 0) return
      if (sets.length > 16)
        throw new RangeError(`16 sets can come or go at once, got ${sets.length}`)
      const data = new Uint32Array(4 + 16 * 4)
      data[0] = sets.length
      sets.forEach((set, k) => {
        data.set([set.first, set.count, set.enters ? 1 : 0, 0], 4 + k * 4)
      })
      device.queue.writeBuffer(ops, 0, data)
      const pass = encoder.beginComputePass()
      pass.setPipeline(kit.comings)
      pass.setBindGroup(0, comingsGroup)
      pass.dispatchWorkgroups(Math.ceil(count / 64))
      pass.end()
    },

    /**
     * Puts every particle back where `places` and `speeds` say, as when the world was made, with
     * no levels: for a world with one set of particles, which comes in again.
     */
    restart(places: Float32Array, speeds?: Float32Array) {
      device.queue.writeBuffer(positions, 0, places)
      const fast = new Float32Array(count * 4)
      if (speeds) for (let k = 0; k < count; k++) fast.set(speeds.subarray(k * 3, k * 3 + 3), k * 4)
      device.queue.writeBuffer(velocities, 0, fast)
      for (const b of levels) device.queue.writeBuffer(b, 0, new Uint32Array(count).fill(NO_LEVEL))
    },

    destroy() {
      kept?.destroy()
      for (const b of buffers) b.destroy()
    },
  }
}
export type ParticlePasses = ReturnType<typeof makeParticlePasses>
