// The particles, ropes and cloths on the GPU: their buffers, and how a step of them is encoded,
// one pass after the other. Moved from the page of the heaps (examples/heap-simulation), where it
// was `makeSimulation`: the scene is now given from outside, and nothing here knows three.js.

import type { Quat } from './bodies.js'
import type { BodyPasses } from './body-passes.js'
import type { ParticlePipelines } from './particle-pipelines.js'

/** The most rounds of pushes a substep can have (decision 029). */
export const MAX_ROUNDS = 12
const NO_LEVEL = 0xffffffff
const BLOCK = 512 // cells per block of the prefix sum, as in book-blocks.wgsl

/** The ways the surface of a cloth pushes what lies on it (round-cells-surface.wgsl): a trial. */
export const SURFACE_METHODS = { today: 0, deepest: 1, blended: 2, large: 3 } as const
export type SurfaceMethod = keyof typeof SURFACE_METHODS

/** The grid of cells: where its first corner is, in meters, and how many cells along x, y, z. */
export interface Grid {
  origin: readonly [number, number, number]
  size: readonly [number, number, number]
}
/**
 * How the cells keep their particles: one list of all the particles sorted by cell, the address
 * book of chapter 024, where a cell is never full. 'book': with a slot for every cell of the grid.
 * 'table': with the slots of a table, about two per particle, shared by all the cells of a space
 * with no border (spatial hashing).
 */
export type Cells = 'book' | 'table'
/** A clock with two entries per shader of a step, and the names of the shaders that wrote them. */
export type Profile = { clock: GPUQuerySet; names: string[] }
/**
 * A spring between the particles named `a` and `b`: the group it is solved in, which shares no
 * particle with another spring of the same group, its length at rest in meters, and whether it is
 * a link that lets a cloth bend.
 */
export type Link = readonly [a: number, b: number, group: number, rest: number, bend?: boolean]
/** A cloth, as a sheet of particles: its first, how many across and down. */
export interface ParticleNet {
  first: number
  columns: number
  rows: number
  /** Whether it pushes with its surface even when only "the net" is asked to. */
  always: boolean
}

export interface ParticlePassesOptions {
  /** The ball of the pointer for each substep: 16 bytes, copied from the path given to `encode`. */
  pointer: GPUBuffer
  /** The handle of the hand on a cloth, for each substep of a step: 16 bytes each. */
  handPath: GPUBuffer
  /** Where each particle starts and 1 / its mass, 0 for one that never moves: 4 numbers each. */
  start: Float32Array
  /** The radius of each particle, in meters. With none, all have `radius`. */
  sizes?: Float32Array
  /** The rope or cloth each particle is part of, from 1 on, 0 for one on its own. */
  bodyOf?: ArrayLike<number>
  /** The springs between particles. */
  links?: readonly Link[]
  /** The cloths, for the trial of their surface. */
  nets?: readonly ParticleNet[]
  /** The floor and the walls, as planes: a normal and an offset each, 6 at most. */
  walls: readonly (readonly number[])[]
  grid: Grid
  cells: Cells
  /** The width of a cell, in meters. */
  cell: number
  /** How much wider than a particle a cell is, in meters (decision 034). */
  margin: number
  /** With a table: slots for each particle, at least. */
  slotsEach: number
  /** Whether the particles are kept in the order of the address book (decision 033). */
  inOrder: boolean
  /** The radius of the largest particle, in meters. */
  radius: number
  /** Seconds of a step. Default: 1/60. */
  step?: number
  /** In m/s², downward. Default: 9.81. */
  gravity?: number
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
  /** Rigid bodies among the particles: the two shaders of grains.wgsl and the bodies' passes. */
  meeting?: {
    pipeline: GPUComputePipeline
    counting: GPUComputePipeline
    crates: Pick<
      BodyPasses,
      'coverCells' | 'buffer' | 'cover' | 'pushes' | 'record' | 'setSubsteps'
    >
    /** Half the side and the height of the box grains.wgsl keeps a particle in, in meters. */
    box: readonly [half: number, height: number]
    /** µ between a particle and a body. Default: the friction between particles. */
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
    pointer,
    handPath,
    start,
    sizes,
    bodyOf,
    links,
    nets = [],
    walls,
    grid,
    cells,
    cell,
    margin,
    slotsEach,
    inOrder,
    radius: RADIUS,
    step: STEP = 1 / 60,
    gravity = 9.81,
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
  // The slots that count particles: one per cell of the grid, or those of the table, the first
  // power of two that gives at least `slotsEach` per particle.
  const cellCount =
    cells === 'table'
      ? 2 ** Math.ceil(Math.log2(Math.max(slotsEach * count, 1024)))
      : grid.size[0] * grid.size[1] * grid.size[2]
  const buffers: GPUBuffer[] = []
  const storage = (size: number, extra = 0) => {
    const buffer = device.createBuffer({
      size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | extra,
    })
    buffers.push(buffer)
    return buffer
  }
  const positions = storage(bytes, GPUBufferUsage.COPY_SRC) // read back by ?profile
  const velocities = storage(bytes, GPUBufferUsage.COPY_SRC) // read back by a test
  const predicted = [storage(bytes), storage(bytes)]
  const counts = storage(cellCount * 4)
  // The address book: a row per particle, where each cell's rows begin, and the sums of the
  // blocks the prefix sum is made in
  const blockCount = Math.ceil(cellCount / BLOCK)
  // The particles kept in the order of the book (book-move.wgsl). With sizes their properties
  // move with them, in two passes of their own.
  const sorted = inOrder
  const spare = storage(sorted ? bytes : 16)
  const book = storage(count * 4)
  const starts = storage(cellCount * 4)
  const blocks = storage(blockCount * 4)
  const file = cells === 'table' ? kit.byTable : kit.byGrid
  const levels = [storage(count * 4), storage(count * 4)]
  // Room for 6 planes, and a uniform too: round-cells-surface.wgsl reads them as a fixed array, to
  // stay within the 8 storage buffers a shader has.
  const planes = storage(6 * 16, GPUBufferUsage.UNIFORM)
  const control = storage(32, GPUBufferUsage.COPY_SRC) // see rebuild.wgsl
  const params = device.createBuffer({
    size: 80,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(params)

  // What a particle is, and does not change during a step: four numbers each, in one buffer, so
  // that a shader spends one of its 8 storage buffers on all of them (decision 032). The radius
  // first, then the particle's name, then its body: the cloth or the rope it is part of, from 1
  // on, or 0 for a particle on its own. The last is free, for what comes next.
  const properties = storage(sizes ? count * 16 : 16, GPUBufferUsage.COPY_SRC) // read back by ?profile
  if (sizes) {
    const data = new Float32Array(count * 4)
    // the radius, then the name: the number a particle keeps while its row changes (decision 036)
    sizes.forEach((radius, i) => {
      data[i * 4] = radius
      data[i * 4 + 1] = i
      if (bodyOf) data[i * 4 + 2] = bodyOf[i]
    })
    device.queue.writeBuffer(properties, 0, data)
  }
  device.queue.writeBuffer(positions, 0, start)
  for (const b of levels) device.queue.writeBuffer(b, 0, new Uint32Array(count).fill(NO_LEVEL))
  device.queue.writeBuffer(planes, 0, new Float32Array(walls.flat()))
  // The shaders of the address book ask `rebuild()` whether to run (contact-cost/rebuild.wgsl), as
  // when lists of neighbours decided it: here the first flag stays up, and they always do.
  device.queue.writeBuffer(control, 0, new Uint32Array([1, 1, 0, 0, 0]))
  // The Params struct of common.wgsl: 80 bytes, in its order.
  const data = new ArrayBuffer(80)
  const floats = new Float32Array(data)
  const words = new Uint32Array(data)
  floats.set([0, -gravity, 0, STEP, ...grid.origin, cell])
  words.set([...grid.size, 0], 8) // no places per cell: the address book
  floats.set([RADIUS, alpha, levelStrength], 12)
  words[15] = walls.length
  floats[19] = margin // 16 to 18 belong to the spring, not used here
  device.queue.writeBuffer(params, 0, data)

  const group = (p: GPUComputePipeline, entries: GPUBuffer[]) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: entries.map((buffer, binding) => ({ binding, resource: { buffer } })),
    })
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
  const clearGroup = group(kit.clearIf, [params, control, counts])
  const bookGroups = {
    count: group(file.bookCount, [params, predicted[0], counts, control]),
    blocks: group(kit.bookBlocks, [params, control, counts, blocks]),
    scan: group(kit.bookScan, [params, control, blocks]),
    ends: group(kit.bookEnds, [params, control, counts, blocks, starts]),
    fill: group(file.bookFill, [params, predicted[0], starts, book, control]),
    // Moving the particles into the order of the book, in a substep whose levels are read from
    // levels[k]. The spare buffers: the second buffer of the rounds, free until the first round,
    // one more for the predicted positions, and the levels the substep is about to write.
    move: [0, 1].map((k) =>
      group(kit.bookMove, [
        params,
        control,
        book,
        positions,
        predicted[0],
        levels[k],
        predicted[1],
        spare,
        levels[1 - k],
      ]),
    ),
    settle: [0, 1].map((k) =>
      group(kit.bookSettle, [
        params,
        control,
        predicted[1],
        spare,
        levels[1 - k],
        positions,
        predicted[0],
        levels[k],
      ]),
    ),
  }
  // µ, the friction of round-push.wgsl: 4 bytes, in a buffer of the usual 16.
  const rub = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(rub)
  const spareProperties = storage(sorted && sizes ? count * 16 : 16)
  const propertyGroups =
    sorted && sizes && kit.moveProperties
      ? [
          group(kit.moveProperties[0], [params, control, book, properties, spareProperties]),
          group(kit.moveProperties[1], [params, control, spareProperties, properties]),
        ]
      : undefined
  // The springs (decision 037): one list, each spring once, sorted into groups that share no
  // particle. A register says in which row each name is. One dispatch per group, in place on the
  // predicted positions, before the levels and the rounds of the contacts.
  const springs = links && kit.springKit ? [...links].sort((p, q) => p[2] - q[2]) : []
  const rowOf = storage(springs.length ? count * 4 : 4)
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
    springs.forEach(([a, b, , rest, bend], i) => {
      names.set([a, b], i * 5)
      floats.set([rest, bend ? bendCompliance : compliance, damping], i * 5 + 2)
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
  const levelsKit = sorted ? file.levelsInOrder : file.levels
  const roundKit = sorted ? file.roundInOrder : file.round
  const bookLast = [...(sizes ? [properties] : []), ...(sorted ? [] : [book])]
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
        pointer,
        positions, // where each particle was when the substep began: friction measures from there
        rub,
        ...bookLast,
        ...(kit.surface ? [normals, surface] : []),
      ]),
    ),
  )
  // The speed limit of finish-limit.wgsl, in m/s: 4 bytes, in a buffer of the usual 16.
  const limit = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  buffers.push(limit)
  const finishGroups = ends((left) =>
    group(kit.finish, [params, positions, velocities, left, limit, properties]),
  )
  // Where the particles meet the crates (grains.wgsl): on the positions the rounds leave.
  let meetingGroups: GPUBindGroup[] | undefined
  let grainsBuffer: GPUBuffer | undefined
  let countingGroups: GPUBindGroup[] | undefined
  if (meeting) {
    const grains = device.createBuffer({
      size: 48,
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
    meetingGroups = ends((left) =>
      group(meeting.pipeline, [
        grains,
        left,
        meeting.crates.buffer,
        meeting.crates.cover,
        meeting.crates.pushes,
        positions,
        properties,
        normals,
      ]),
    )
    countingGroups = ends((left) =>
      group(meeting.counting, [
        grains,
        left,
        meeting.crates.buffer,
        meeting.crates.cover,
        meeting.crates.pushes,
        positions,
        properties,
        normals,
      ]),
    )
  }
  const workgroups = Math.ceil(count / 64)
  const cellWorkgroups = Math.ceil(cellCount / 64)
  const blockWorkgroups = Math.ceil(blockCount / 64)
  let parity = 0
  let substeps = 1
  let rounds = ROUNDS
  let levelsOn = true // the levels pass runs only when the rounds read the levels, c > 0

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

    get substeps() {
      return substeps
    },

    /**
     * One step of 1/60 s, cut into substeps. Each one: predict, the address book, the levels, the
     * rounds with the ball, finish. Before each substep its own ball is copied from `path`, from
     * entry `from` on, into the Pointer uniform. With a `clock`, the GPU clock is read when the
     * first substep starts and when the last one ends. With a `profile`, every shader runs in a
     * compute pass of its own, between two readings of the profile's clock, and its name is added
     * to the profile's names: pass k of the step wrote entries 2k and 2k + 1.
     */
    encode(
      encoder: GPUCommandEncoder,
      path: GPUBuffer,
      from: number,
      clock?: GPUQuerySet,
      profile?: Profile,
    ) {
      // The crates, where the page has them, take their turns among the passes of the particles:
      // their passes are written by the crates' own code, in compute passes of their own.
      const cratePasses = meeting?.crates.record(encoder)
      for (let s = 0; s < substeps; s++) {
        const first = s === 0
        const last = s === substeps - 1
        // Once a step, who is near whom among the crates; then each moves on by its speed.
        if (cratePasses) {
          if (first) cratePasses.stepStart()
          cratePasses.substepBegin()
          cratePasses.pause()
        }
        encoder.copyBufferToBuffer(path, (from + s) * 16, pointer, 0, 16)
        if (grabbing) encoder.copyBufferToBuffer(handPath, (from + s) * 16, handle, 0, 16)
        encoder.clearBuffer(control, 8, 4) // the largest move, measured again at every substep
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
        const dispatch = (name: string, p: GPUComputePipeline, g: GPUBindGroup, n = workgroups) => {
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
          pass.dispatchWorkgroups(n)
          if (!whole) pass.end()
        }
        dispatch('predict', kit.predict, predictGroup)
        // The address book, made again at every substep: the cells are read at every round.
        dispatch('clear', kit.clearIf, clearGroup, cellWorkgroups)
        dispatch('count', file.bookCount, bookGroups.count)
        dispatch('sum', kit.bookBlocks, bookGroups.blocks, blockWorkgroups)
        dispatch('sum', kit.bookScan, bookGroups.scan, 1)
        dispatch('sum', kit.bookEnds, bookGroups.ends, blockWorkgroups)
        dispatch('fill', file.bookFill, bookGroups.fill)
        if (sorted) {
          dispatch('move', kit.bookMove, bookGroups.move[parity])
          dispatch('move', kit.bookSettle, bookGroups.settle[parity])
          if (propertyGroups && kit.moveProperties) {
            dispatch('move', kit.moveProperties[0], propertyGroups[0])
            dispatch('move', kit.moveProperties[1], propertyGroups[1])
          }
        }
        // The hand moves its particles before the springs, which then pull the rest along.
        if (grabbing && grabGroup && kit.grab) dispatch('grab', kit.grab, grabGroup)
        if (registerGroup && kit.springKit) {
          dispatch('names', kit.springKit[0], registerGroup)
          for (let r = 0; r < springRounds; r++)
            for (const g of springGroups)
              dispatch('springs', kit.springKit[1], r === 0 ? g.fresh : g.later, g.workgroups)
        }
        // the normals of the net, from where its particles began the substep, found by their names
        if (normalsGroup && kit.normals) dispatch('normals', kit.normals, normalsGroup)
        // The tethers of a net, before the rounds, on the buffer the first round reads: after
        // them, a net pulled back up went through the loose particles lying on it.
        if (tetherGroups && kit.tethers) dispatch('tethers', kit.tethers, tetherGroups[0])
        if (levelsOn) dispatch('levels', levelsKit, levelGroups[parity])
        for (let r = 0; r < rounds; r++) dispatch('rounds', roundKit, roundGroups[parity][r % 2])
        const end = rounds % 2 // the buffer the last round wrote
        // Then the particles and the crates push each other, and the crates are solved, holding
        // to where the particles left them (decision 053). The particles finish after.
        if (meeting && meetingGroups && countingGroups && cratePasses) {
          dispatch('crates', meeting.counting, countingGroups[end])
          dispatch('crates', meeting.pipeline, meetingGroups[end])
          whole?.end()
          cratePasses.substepSolve()
          if (last) cratePasses.stepEnd()
          cratePasses.pause()
          if (!profile) whole = encoder.beginComputePass(timed(false, last))
        }
        dispatch('finish', kit.finish, finishGroups[end])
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
    /** How strong gravity is, in m/s², from the next step on. */
    setGravity(strength: number) {
      device.queue.writeBuffer(params, 0, new Float32Array([0, -strength, 0]))
    },

    setStill(part: number, ofBodies = 0) {
      // for the particles of a cloth or a rope, a part of their own: only where particles have
      // properties, on a page with sizes
      device.queue.writeBuffer(limit, 8, new Float32Array([part, sizes ? ofBodies : 0]))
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
     * How a loose particle on the net is pushed (round-cells-surface.wgsl): the way, half the
     * thickness of the cloth in meters, the radius of the large sphere, in radii of a particle
     * of the net, and whether the cloth ends with a rounded edge. Only on the page of that trial.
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

    setSurface(method: SurfaceMethod, half: number, large: number, rounded: boolean) {
      const data = new ArrayBuffer(16)
      new Uint32Array(data).set([SURFACE_METHODS[method], 0, 0, rounded ? 1 : 0])
      new Float32Array(data).set([half, large], 1)
      device.queue.writeBuffer(surface, 0, data)
    },

    /** µ, how much of their slide two touching particles take back: 0 is none (decision 020). */
    setFriction(mu: number) {
      device.queue.writeBuffer(rub, 0, new Float32Array([mu]))
      // between a particle and a crate too, unless ?grainFriction= asks for another
      if (grainsBuffer)
        device.queue.writeBuffer(grainsBuffer, 28, new Float32Array([meeting?.friction ?? mu]))
    },

    destroy() {
      for (const b of buffers) b.destroy()
    },
  }
}
export type ParticlePasses = ReturnType<typeof makeParticlePasses>
