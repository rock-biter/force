// The passes of the rigid bodies on the GPU: their buffers, the passes of shaders/bodies.wgsl, and
// how to run a step of them. The engine room: `World` is what who uses the engine sees, and a
// page that mixes passes of its own among these takes them from here.

import { BODY_FLOATS } from './bodies.js'
import { EARTH, type Gravity, gravityTable } from './gravity.js'
import type { GroundOnGpu } from './ground-textures.js'
import { HULL_WIDE } from './hull.js'
import { JOINT_FLOATS, jointRowsAt } from './joint-table.js'
import { MATERIALS } from './material.js'
import { MESH_HEAD, MESH_WIDE } from './mesh.js'
import bodiesCode from './shaders/bodies.wgsl?raw'
import bodiesCompoundsCode from './shaders/bodies-compounds.wgsl?raw'
import bodiesCompoundsNoneCode from './shaders/bodies-compounds-none.wgsl?raw'
import bodiesGroundCode from './shaders/bodies-ground.wgsl?raw'
import bodiesGroundNoneCode from './shaders/bodies-ground-none.wgsl?raw'
import bodiesHullsCode from './shaders/bodies-hulls.wgsl?raw'
import bodiesHullsNoneCode from './shaders/bodies-hulls-none.wgsl?raw'
import bodiesJointsCode from './shaders/bodies-joints.wgsl?raw'
import bodiesJointsNoneCode from './shaders/bodies-joints-none.wgsl?raw'
import bodiesMeshCode from './shaders/bodies-mesh.wgsl?raw'
import bodiesMeshNoneCode from './shaders/bodies-mesh-none.wgsl?raw'
import gravityCode from './shaders/gravity.wgsl?raw'
import groundCode from './shaders/particles/ground.wgsl?raw'
import meshCode from './shaders/particles/mesh.wgsl?raw'
import meshNoneCode from './shaders/particles/mesh-none.wgsl?raw'
import touchCode from './shaders/particles/touch.wgsl?raw'

// The shader of the bodies, and after it how gravity is worked out at a point (decision 078).
// Then how a body meets a ground with hills (decision 106): the ground as the particles read it,
// its uniform and its two textures moved to the third group, after the color a launch solves,
// which the pass that finds the contacts does not read; or nothing, in a world with no hills.
// With the edges of a mesh, which find nothing: a body of several parts names them.
const plainCode = bodiesCode + gravityCode + bodiesGroundNoneCode + bodiesMeshNoneCode
// And a mesh that does not move (decision 123): its uniform and its texture after those of the
// ground, in the same group; or what stands for it, which finds nothing.
const groundedCode = (mesh: boolean) =>
  bodiesCode +
  gravityCode +
  touchCode + // what a touch is, shared by the ground and the mesh
  groundCode
    .replace('@group(1) @binding(0)', '@group(2) @binding(1)')
    .replace('@group(1) @binding(1)', '@group(2) @binding(2)')
    .replace('@group(1) @binding(2)', '@group(2) @binding(3)') +
  (mesh
    ? `const MESH_WIDE = ${MESH_WIDE}u;\nconst MESH_HEAD = ${MESH_HEAD}u;\n${meshCode
        .replace('@group(1) @binding(3)', '@group(2) @binding(5)')
        .replace('@group(1) @binding(4)', '@group(2) @binding(6)')}`
    : meshNoneCode) +
  bodiesGroundCode +
  // the edges of the mesh against the faces of boxes and hulls (decision 124)
  (mesh ? bodiesMeshCode : bodiesMeshNoneCode)

const START_FLOATS = 16 // the struct Start
export const CONTACT_FLOATS = 16 // the struct Contact
/** Neighbours a body can have, unless the passes are made with another number (decision 118). */
export const LINKS = 20
/** Walls a world can have, the ground among them (decision 084): as in bodies.wgsl. */
export const WALLS = 6
/** Slopes of a ground with hills a body can touch at once: a set of contacts each (decision 106). */
export const GROUNDS = 4
// sets of contacts of a body: one for each neighbour, the walls, and the slopes of the ground
// with the default number of neighbours: passes made with another number say theirs in `slots`
export const SLOTS = LINKS + WALLS + GROUNDS
export const SET_WORDS = 8 // the struct Set: a normal, how many contacts, where the first is, the pair's friction and bounce
export const NONE = 0xffffffff
// Rounds of coloring in a step: an even number, so the colors end in the buffer they began in.
const COLOR_ROUNDS = 2
// With joints: two joined bodies must never share a color, so one asks in a round and changes in
// the next, one of two at a time. In the step after joints came in, more: the bodies they hold may
// all have one color, and a net of 64 by 64 took twelve rounds to have none shared.
const COLOR_ROUNDS_JOINED = 6
const COLOR_ROUNDS_CAME = 16
const PLACES = 63 // bodies a cell of the grid can hold: as in bodies.wgsl
// Bodies a cell of the second grid can hold: a particle does not see a body past them. 8 were too
// few for a sack of twelve balls 1 m wide, where particles of its net went into the ninth
// (decision 090).
const COVER_PLACES = 16
const SPREADS = 7 // times a step the count of calm steps passes from neighbour to neighbour: odd

export interface BodyPassesOptions {
  /** How many bodies there is room for. */
  capacity: number
  /** Seconds of simulated time in a step. Default: 1/60. */
  step?: number
  /**
   * µ between two bodies, and between a body and the floor: one for every pair of materials,
   * until `setPairs` gives a table. Default: 0.5.
   */
  friction?: number
  /**
   * How much bodies bounce (decision 095): the share of the speed two things meet with that they
   * part with, 0 to 1. One for every pair of materials, until `setPairs` gives a table. Default:
   * 0, nothing bounces, and the pass of the bounce is not run.
   */
  restitution?: number
  /** How a step is cut: small steps, each solving every body `iterations` times. Default: 3 and 3. */
  substeps?: number
  iterations?: number
  /** Places in the list of contacts for each body, on average. Default: 16. */
  pool?: number
  /** How many colors there are: a body that finds none free shares the last. Default: 10. */
  colors?: number
  /**
   * Neighbours a body can have (decision 118): the bodies near it it can touch, a set of contacts
   * for each. A whole number from 4 to 256. More cost memory and a little time for every body, fewer leave
   * contacts out where bodies are many and close. Default: 20.
   */
  neighbours?: number
  /** Steps of calm after which a body sleeps, 0 for never. Default: 45. */
  sleepAfter?: number
  /**
   * For particles that meet the bodies: how near a body a particle can be and still touch it, in
   * meters. With it the bodies keep a second grid where a particle finds them.
   */
  grain?: number
  /**
   * Cells of that second grid, at least: a table, so the more it has the fewer cells share a
   * place. A large body covers many: a ball of 2 m, about a thousand. Default: 64 for each body.
   */
  coverCells?: number
  /**
   * A soft landing (decision 073): the push of the particles stops a body, and does not send it
   * back. For bodies that land on a cloth or a net. Default: off.
   */
  softLanding?: boolean
  /**
   * The walls, 6 at most (decision 084): four numbers each, a normal of length 1 that points to
   * where the bodies are, and the constant of the plane as three.js has it, so that a point p is
   * on it where normal · p + constant = 0. Default: a floor at y = 0.
   */
  walls?: readonly (readonly number[])[]
  /** How much a ball resists rolling: see `finish` in bodies.wgsl. Default: 0.03. */
  rolling?: number
  /** Gravity: a vector, or sources whose pulls add up. Default: 9.81 m/s² down the Y axis. */
  gravity?: Gravity
  /**
   * A ground with hills (decision 104): the shader that reads its heights is compiled, and
   * `setGround` must then give them before the first step. Default: none.
   */
  hills?: boolean
  /**
   * A mesh that does not move (decision 123): the shader that reads its triangles is compiled,
   * and `setMesh` must then give it before the first step. With `hills` or without. Default: none.
   */
  mesh?: boolean
  /**
   * Convex hulls (decision 114): the code that meets them is compiled, and `setHulls` gives
   * them. Default: none, and a world of boxes, balls and capsules pays nothing for them.
   */
  hulls?: boolean
  /**
   * Bodies made of several parts (decision 118), which go with `hulls`: the buffer of the bodies
   * then has two rows more for each body, where the pass that finds contacts writes a part of
   * a compound as a body of its own while it tries it against another.
   */
  compounds?: boolean
  /**
   * Joints between bodies (decision 136): the code that solves them is compiled, and `setJoints`
   * gives them. Default: none, and a world with no joint pays nothing for them.
   */
  joints?: boolean
}

/** The bodies on the GPU, and how to run steps of them. */
export async function makeBodyPasses(device: GPUDevice, options: BodyPassesOptions) {
  const { capacity: bodies, friction = 0.5, sleepAfter = 45 } = options
  let restitution = options.restitution ?? 0
  const STEP = options.step ?? 1 / 60
  let substeps = options.substeps ?? 3 // `setSubsteps` changes it
  const ITERATIONS = options.iterations ?? 3
  const POOL = options.pool ?? 16
  const COLORS = options.colors ?? 10
  // neighbours a body can have, and with them how many sets of contacts
  const NEIGHBOURS = options.neighbours ?? LINKS
  if (!(Number.isInteger(NEIGHBOURS) && NEIGHBOURS >= 4 && NEIGHBOURS <= 256)) {
    throw new RangeError(`a body can have from 4 to 256 neighbours, got ${NEIGHBOURS}`)
  }
  const SETS = NEIGHBOURS + WALLS + GROUNDS
  const owned: GPUBuffer[] = [] // every buffer made here, to give back with destroy()
  // Every buffer has a label, which the browser names in its errors: who draws from the world
  // can then tell its buffers from their own.
  const storage = (floats: number, label = 'body passes') => {
    const buffer = device.createBuffer({
      label: `force-gpu ${label}`,
      size: floats * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    })
    owned.push(buffer)
    return buffer
  }
  // with compounds, after the rows of the bodies, two more for each: see `compounds`
  const crates = storage(bodies * BODY_FLOATS * (options.compounds ? 3 : 1), 'bodies')
  const starts = storage(bodies * START_FLOATS)
  const links = storage(bodies * NEIGHBOURS * 2) // the neighbours, then the sets of contacts with them
  // The sets and the list of contacts, twice: at each step one pair is written anew and the
  // other, last step's, is read for what each contact remembered.
  const places = bodies * POOL
  if (places * CONTACT_FLOATS * 4 > device.limits.maxStorageBufferBindingSize) {
    throw new Error(
      `${bodies} bodies with ${POOL} contacts each do not fit in a buffer of this device: try fewer, or a smaller ?pool`,
    )
  }
  const sets = [storage(bodies * SETS * SET_WORDS), storage(bodies * SETS * SET_WORDS)]
  const contacts = [storage(places * CONTACT_FLOATS), storage(places * CONTACT_FLOATS)]
  const used = storage(4) // how many places of the list are taken
  const anchors = storage(bodies * 8) // where each crate was when its contacts were last found
  // For how many steps each crate has been calm: twice, as the colors.
  const rest = [storage(bodies), storage(bodies)]
  let latest = 0 // which pair holds the contacts of the last step
  // What the particles push each crate by: 8 whole numbers a crate.
  const pushes = storage(bodies * 8)
  // What the kicks of a body's contacts that bounce would do to it: 8 numbers a body (`finish`).
  const hits = storage(bodies * 8)
  // The colors, twice: a round of coloring reads one and writes the other.
  const colors = [storage(bodies), storage(bodies)]
  // The grid: a table of at least twice as many cells as crates, a power of 2.
  const tableCells = 2 ** Math.ceil(Math.log2(Math.max(128, bodies * 2)))
  const cells = storage(tableCells * (PLACES + 1))
  const params = device.createBuffer({
    label: 'force-gpu body passes',
    size: 448,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  owned.push(params)
  // The table of pairs of materials (decision 097): four numbers for each two rows, the friction
  // and the bounce first. 16 KiB, what a uniform can be on the devices that allow least.
  const materials = device.createBuffer({
    label: 'force-gpu materials',
    size: MATERIALS * MATERIALS * 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  owned.push(materials)
  let pairs = new Float32Array(MATERIALS * MATERIALS * 4)
  for (let at = 0; at < pairs.length; at += 4) pairs.set([friction, restitution], at)
  /** Writes the table of pairs, and the largest bounce in it: with 0, `bounce` is not run. */
  const writePairs = () => {
    restitution = 0
    for (let at = 1; at < pairs.length; at += 4) restitution = Math.max(restitution, pairs[at])
    device.queue.writeBuffer(materials, 0, pairs)
    device.queue.writeBuffer(params, 52, new Float32Array([restitution]))
  }
  /** Writes the sources of gravity in the params: how many at byte 48, the table from byte 64. */
  const setGravity = (gravity: Gravity) => {
    const { count, sources } = gravityTable(gravity)
    device.queue.writeBuffer(params, 48, new Uint32Array([count]))
    device.queue.writeBuffer(params, 64, sources)
  }
  /**
   * Writes the walls in the params: how many at byte 4, the planes from byte 320, and from byte
   * 416 the material of each, as its row in the table of pairs: 0 where none is given.
   */
  const setWalls = (walls: readonly (readonly number[])[], rows: readonly number[] = []) => {
    if (walls.length > WALLS) {
      throw new RangeError(`bodies have room for ${WALLS} walls, got ${walls.length}`)
    }
    const planes = new Float32Array(WALLS * 4)
    walls.forEach((plane, k) => {
      planes.set(plane, k * 4)
    })
    device.queue.writeBuffer(params, 4, new Uint32Array([walls.length]))
    device.queue.writeBuffer(params, 320, planes)
    const wallRows = new Uint32Array(8)
    wallRows.set(rows.slice(0, WALLS))
    wallRows[WALLS] = groundRow // after the walls, the material of a ground with hills
    wallRows[WALLS + 1] = meshRow // and that of a mesh that does not move
    device.queue.writeBuffer(params, 416, wallRows)
  }
  let groundRow = 0 // the material of a ground with hills, as `setGround` gives it
  let meshRow = 0 // and of a mesh that does not move, as `setMesh` gives it
  let groundSets = 0 // sets of contacts with it each body has: GROUNDS once it is given
  const values = new ArrayBuffer(64)
  new Float32Array(values, 0, 1).set([STEP / substeps])
  new Uint32Array(values, 8, 2).set([bodies, tableCells])
  new Float32Array(values, 20, 1).set([STEP])
  new Uint32Array(values, 24, 2).set([COLORS, sleepAfter])
  // The second grid, for particles: a table of small cells, many more than there are crates.
  const coverCells = 2 ** Math.ceil(Math.log2(Math.max(1024, bodies * 64, options.coverCells ?? 0)))
  const cover = storage(options.grain ? coverCells * (COVER_PLACES + 1) : 4)
  new Uint32Array(values, 32, 1).set([coverCells])
  new Float32Array(values, 36, 3).set([
    options.grain ?? 0,
    options.softLanding ? 1 : 0,
    options.rolling ?? 0.03,
  ])
  device.queue.writeBuffer(params, 0, values)
  writePairs()
  setGravity(options.gravity ?? EARTH)
  setWalls(options.walls ?? [[0, 1, 0, 0]])

  /** Forgets who is near whom and every contact: for bodies written anew. */
  const clear = () => {
    device.queue.writeBuffer(links, 0, new Uint32Array(bodies * NEIGHBOURS * 2).fill(NONE))
    for (const buffer of sets) {
      device.queue.writeBuffer(buffer, 0, new Float32Array(bodies * SETS * SET_WORDS))
    }
    for (const buffer of colors) device.queue.writeBuffer(buffer, 0, new Uint32Array(bodies))
    device.queue.writeBuffer(anchors, 0, new Float32Array(bodies * 8))
    for (const buffer of rest) device.queue.writeBuffer(buffer, 0, new Uint32Array(bodies))
    device.queue.writeBuffer(pushes, 0, new Int32Array(bodies * 8))
    covered = false
  }
  // Whether the second grid holds the bodies there are now: not after `clear`, when it still has
  // those of before. The first step then fills it before anything else, so that the particles of
  // that step find the bodies that are there, and none that is gone.
  let covered = false
  clear()
  // The joints: for each body where its list starts, then a row each (bodies-joints.wgsl). Room for
  // more is made by `setJoints` when it is needed.
  const jointsBuffer = (rows: number) =>
    device.createBuffer({
      label: 'force-gpu joints',
      size: jointRowsAt(bodies) + Math.max(rows, 1) * JOINT_FLOATS * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    })
  let jointRoom = 0
  let jointCount = 0
  let lowered = 0 // the color whose bodies look for a lesser one, at the next step
  let jointHeld = 0 // how many bodies have some
  let jointsCame = false // whether some came in since the last step
  let joints = options.joints ? jointsBuffer(0) : undefined
  // On how many bodies the passes run: all there is room for, until `setCount` says fewer.
  let threads = bodies

  // With hulls, the constant that says so in the shader and the code that meets them
  // (decision 114); without, neither.
  const code =
    (options.hills || options.mesh ? groundedCode(options.mesh === true) : plainCode)
      .replace('const HULLS = false;', `const HULLS = ${options.hulls ? 'true' : 'false'};`)
      // bodies made of several parts (decision 118), with the code that meets them below
      .replace(
        'const COMPOUNDS = false;',
        `const COMPOUNDS = ${options.compounds ? 'true' : 'false'};`,
      )
      // how many neighbours a body has, and so how many sets of contacts
      .replace('const LINKS = 20u;', `const LINKS = ${NEIGHBOURS}u;`)
      .replace('const SLOTS = 30u;', `const SLOTS = ${SETS}u;`) +
    (options.hulls ? bodiesHullsCode : bodiesHullsNoneCode) +
    (options.compounds ? bodiesCompoundsCode : bodiesCompoundsNoneCode) +
    (options.joints
      ? bodiesJointsCode.replace('const JOINT_BODIES = 1u;', `const JOINT_BODIES = ${bodies}u;`)
      : bodiesJointsNoneCode)
  const module = device.createShaderModule({ code })
  // A shader that does not compile says why here; the pipeline's own error does not.
  const { messages } = await module.getCompilationInfo()
  const errors = messages.filter((message) => message.type === 'error')
  if (errors.length > 0) {
    throw new Error(
      errors.map((e) => `bodies.wgsl:${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),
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
  // The texture of the hulls (decision 114), in every pass that reads the bodies: a texture is
  // not one of the 8 storage buffers. A world with no hull binds one of a single row of nothing.
  const hullsEntry: GPUBindGroupLayoutEntry = {
    binding: 7,
    visibility: GPUShaderStage.COMPUTE,
    texture: { sampleType: 'unfilterable-float' },
  }
  const layouts = [
    device.createBindGroupLayout({
      entries: [
        entry(0, 'uniform'),
        ...[1, 2, 3, 4, 5].map((b) => entry(b, 'storage')),
        entry(6, 'uniform'),
        hullsEntry,
      ],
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
      entries: [
        entry(0, 'uniform'),
        ...[1, 3, 4, 5].map((b) => entry(b, 'storage')),
        entry(6, 'uniform'),
        hullsEntry,
      ],
    }),
    device.createBindGroupLayout({
      entries: [entry(1, 'storage'), entry(2, 'read-only-storage'), entry(3, 'read-only-storage')],
    }),
  ]
  // With a ground with hills, a third group: what says its grid, and the two textures of its
  // heights (decision 105). A texture of 32-bit floats is read whole, never filtered.
  // A mesh that does not move adds what says its box, and the texture of its tree and triangles.
  const groundLayout =
    options.hills || options.mesh
      ? device.createBindGroupLayout({
          entries: [
            entry(1, 'uniform'),
            ...(options.mesh ? [entry(5, 'uniform')] : []),
            // its heights, the highest near each point, and the heights it had before; the mesh
            ...[2, 3, 4, ...(options.mesh ? [6] : [])].map(
              (binding): GPUBindGroupLayoutEntry => ({
                binding,
                visibility: GPUShaderStage.COMPUTE,
                texture: { sampleType: 'unfilterable-float' },
              }),
            ),
          ],
        })
      : undefined
  const toFind = device.createPipelineLayout({
    bindGroupLayouts: groundLayout ? [...findLayouts, groundLayout] : findLayouts,
  })
  const groundValues = device.createBuffer({
    size: 32,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  owned.push(groundValues)
  let groundGroup: GPUBindGroup | undefined
  let groundNow: GroundOnGpu | undefined
  let meshNow:
    | {
        texture: GPUTexture
        bounds: readonly [readonly number[], readonly number[]]
        thickness: number
      }
    | undefined
  // The struct MeshValues of mesh.wgsl: the box around the mesh.
  const meshValues = device.createBuffer({
    size: 48,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  owned.push(meshValues)
  // A world with a mesh and no ground with hills: the shader of the ground is compiled all the
  // same, since the two share the places of a body, and is given a ground of four heights so far
  // away that nothing is ever over it. One texture stands for its three.
  let noGround: GPUTexture | undefined
  /**
   * The group of the ground and the mesh as they are now, and how many sets of contacts a body
   * has for them: GROUNDS if there is either, none if there is neither.
   */
  const regroup = () => {
    groundGroup = undefined
    const any = groundNow !== undefined || meshNow !== undefined
    groundSets = any ? GROUNDS : 0
    device.queue.writeBuffer(params, 16, new Uint32Array([groundSets]))
    if (!groundLayout || !any) return
    const values = new ArrayBuffer(32)
    if (groundNow) {
      new Float32Array(values, 0, 4).set([...groundNow.origin, ...groundNow.cell])
      new Uint32Array(values, 16, 2).set([groundNow.columns, groundNow.rows])
    } else {
      new Float32Array(values, 0, 4).set([1e9, 1e9, 1, 1])
      new Uint32Array(values, 16, 2).set([2, 2])
      noGround ??= device.createTexture({
        label: 'force-gpu no ground',
        size: [2, 2],
        format: 'r32float',
        usage: GPUTextureUsage.TEXTURE_BINDING,
      })
    }
    device.queue.writeBuffer(groundValues, 0, values)
    const heights = groundNow?.heights ?? noGround
    if (!heights) return
    const entries: GPUBindGroupEntry[] = [
      { binding: 1, resource: { buffer: groundValues } },
      { binding: 2, resource: heights.createView() },
      { binding: 3, resource: (groundNow?.tops ?? heights).createView() },
      { binding: 4, resource: (groundNow?.previous ?? heights).createView() },
    ]
    if (options.mesh) {
      if (!meshNow) return // made for a mesh, and not given one yet
      device.queue.writeBuffer(meshValues, 0, new Float32Array(meshNow.bounds[0]))
      device.queue.writeBuffer(meshValues, 16, new Float32Array(meshNow.bounds[1]))
      device.queue.writeBuffer(meshValues, 32, new Float32Array([meshNow.thickness]))
      entries.push(
        { binding: 5, resource: { buffer: meshValues } },
        { binding: 6, resource: meshNow.texture.createView() },
      )
    }
    groundGroup = device.createBindGroup({ layout: groundLayout, entries })
  }
  // And the pass that marks what has moved: where each crate was, in the place of the colors.
  const markLayout = device.createBindGroupLayout({ entries: [entry(0, 'storage')] })
  const toMark = device.createPipelineLayout({ bindGroupLayouts: [layouts[0], markLayout] })
  const kinds: Record<string, GPUPipelineLayout> = {
    find: toFind,
    mark: toMark,
    uncover: toMark,
    cover: toMark,
    shove: toMark,
    finish: toMark,
    bounce: toMark,
  }
  for (const name of gridPasses) kinds[name] = withGrid
  // With joints, a fourth group: the joints, to read in the passes over the bodies and to write in
  // those over the joints. These passes ask of the first group only what they use, so that none has
  // more than 7 storage buffers (decision 052).
  const thinLayout = device.createBindGroupLayout({
    entries: [entry(0, 'uniform'), ...[1, 2, 3, 4].map((b) => entry(b, 'storage')), hullsEntry],
  })
  const solveLayout = device.createBindGroupLayout({ entries: [entry(0, 'read-only-storage')] })
  const jointLayouts = [
    device.createBindGroupLayout({ entries: [entry(0, 'read-only-storage')] }),
    device.createBindGroupLayout({ entries: [entry(0, 'storage')] }),
  ]
  if (options.joints) {
    const pipelineLayout = (...bindGroupLayouts: GPUBindGroupLayout[]) =>
      device.createPipelineLayout({ bindGroupLayouts })
    const reading = pipelineLayout(thinLayout, layouts[1], layouts[2], jointLayouts[0])
    kinds.spread = reading
    kinds.doze = reading
    kinds.colorJoined = reading
    kinds.colorLower = reading
    kinds.link = pipelineLayout(thinLayout, gridLayout, layouts[2], jointLayouts[0])
    kinds.solve = pipelineLayout(layouts[0], solveLayout, layouts[2], jointLayouts[0])
    kinds.solveJoined = kinds.solve
    const writing = pipelineLayout(thinLayout, solveLayout, layouts[2], jointLayouts[1])
    kinds.prepareJoints = writing
    kinds.learnJoints = writing
    kinds.finishJoints = writing
  }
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
    'bounce',
    ...(options.joints
      ? ([
          'colorJoined',
          'colorLower',
          'solveJoined',
          'prepareJoints',
          'learnJoints',
          'finishJoints',
        ] as const)
      : []),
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
  const bind = (
    layout: GPUBindGroupLayout,
    buffers: Record<number, GPUBuffer>,
    texture?: GPUTexture,
  ) =>
    device.createBindGroup({
      layout,
      entries: [
        ...Object.entries(buffers).map(([binding, buffer]) => ({
          binding: Number(binding),
          resource: { buffer },
        })),
        ...(texture ? [{ binding: hullsEntry.binding, resource: texture.createView() }] : []),
      ],
    })
  const hullTexture = (rows: number) =>
    device.createTexture({
      size: [HULL_WIDE, rows],
      format: 'rgba32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    })
  let hulls = hullTexture(1)
  // One of each for either pair of sets and contacts: made again when the texture of the hulls
  // is another.
  const groupsOf = () => ({
    worlds: [0, 1].map((k) =>
      bind(
        layouts[0],
        {
          0: params,
          1: crates,
          2: starts,
          3: links,
          4: sets[k],
          5: contacts[k],
          6: materials,
        },
        hulls,
      ),
    ),
    finding: [0, 1].map((k) =>
      bind(
        findLayouts[0],
        { 0: params, 1: crates, 3: links, 4: sets[k], 5: contacts[k], 6: materials },
        hulls,
      ),
    ),
  })
  let { worlds, finding } = groupsOf()
  /** The groups of the passes with joints: the thin worlds, and the joints to read and to write. */
  const jointGroupsOf = () =>
    joints && {
      thin: [0, 1].map((k) =>
        bind(thinLayout, { 0: params, 1: crates, 2: starts, 3: links, 4: sets[k] }, hulls),
      ),
      reading: bind(jointLayouts[0], { 0: joints }),
      writing: bind(jointLayouts[1], { 0: joints }),
    }
  let jointGroups = jointGroupsOf()
  const remembered = [0, 1].map((k) =>
    bind(findLayouts[1], { 1: used, 2: sets[k], 3: contacts[k] }),
  )
  const grid = bind(gridLayout, { 0: cells, 1: used })
  const marking = bind(markLayout, { 0: anchors })
  const covering = bind(markLayout, { 0: cover })
  const shoving = bind(markLayout, { 0: pushes })
  const hitting = bind(markLayout, { 0: hits })
  const resting = [group(1, [rest[0], rest[1]]), group(1, [rest[1], rest[0]])]
  // A round of coloring reads one buffer and writes the other; two rounds end where they began.
  const coloring = [group(1, [colors[0], colors[1]]), group(1, [colors[1], colors[0]])]
  const solving = bind(solveLayout, { 0: colors[0] })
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
    const launch = (pipeline: GPUComputePipeline, over = threads) => {
      if (timed) close()
      const here = open()
      timed?.names.push(names[made.indexOf(pipeline)])
      here.setPipeline(pipeline)
      // A world of particles alone has no body: no work, and no launch of nothing, which the
      // browser would warn about in the console.
      if (over > 0) here.dispatchWorkgroups(Math.ceil(over / 64))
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
        if (options.grain && !covered) {
          set(1, covering)
          launch(pipelines.uncover, coverCells)
          launch(pipelines.cover)
          covered = true
        }
        set(1, marking)
        launch(pipelines.mark)
        // Who is near whom, before who sleeps: a body that comes fast is the neighbour of what
        // it will reach within this step, and wakes it now. One step later is too late: what it
        // hits would still be asleep, something that does not move, and would stop it dead.
        set(1, grid)
        launch(pipelines.clear, tableCells)
        launch(pipelines.fill)
        const tied = jointGroups
        if (tied) {
          set(0, tied.thin[before])
          set(3, tied.reading)
        }
        launch(pipelines.link)
        if (tied) set(0, worlds[before])
        // The steps of calm: counted from the first buffer into the second, then passed around an
        // odd number of times, so that they end in the first.
        set(1, resting[0])
        launch(pipelines.tire)
        if (tied) set(0, tied.thin[before])
        for (let round = 0; round < SPREADS; round++) {
          set(1, resting[(round + 1) % 2])
          launch(pipelines.spread)
        }
        set(1, resting[0])
        launch(pipelines.doze)
        const rounds = !tied ? COLOR_ROUNDS : jointsCame ? COLOR_ROUNDS_CAME : COLOR_ROUNDS_JOINED
        jointsCame = false
        for (let round = 0; round < rounds; round++) {
          set(1, coloring[round % 2])
          if (!tied) launch(pipelines.color)
          else if (round < rounds - 1) launch(pipelines.colorJoined)
          else {
            // last, one color after the other, those that can take a lesser one
            set(2, picks[(lowered++ % Math.max(COLORS - 1, 1)) + Math.min(COLORS - 1, 1)])
            launch(pipelines.colorLower)
            set(2, picks[0])
          }
        }
        set(0, finding[latest])
        set(1, remembered[before])
        // the ground, in the place of the color a launch solves, for this pass alone
        if (groundGroup) set(2, groundGroup)
        launch(pipelines.find)
        if (groundGroup) set(2, picks[0])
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
        const tied = jointGroups
        // The passes over the joints: a thread for each, with groups of their own.
        const overJoints = (pipeline: GPUComputePipeline) => {
          if (!tied) return
          set(0, tied.thin[latest])
          set(1, solving)
          set(3, tied.writing)
          launch(pipeline, jointCount)
          set(0, worlds[latest])
          set(3, tied.reading)
          set(1, coloring[0])
        }
        overJoints(pipelines.prepareJoints)
        for (let round = 0; round < ITERATIONS; round++) {
          if (tied) set(1, solving)
          for (const pick of picks) {
            set(2, pick)
            launch(pipelines.solve)
            if (tied) launch(pipelines.solveJoined, jointHeld)
          }
          if (tied) set(1, coloring[0])
          launch(pipelines.learn)
          overJoints(pipelines.learnJoints)
        }
        overJoints(pipelines.finishJoints)
        // `finish` also marks the contacts that bounce, where something does (decision 095):
        // then `bounce` gives their kicks.
        set(1, hitting)
        launch(pipelines.finish)
        if (restitution > 0) launch(pipelines.bounce)
        set(1, coloring[0])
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

  /** Runs whole steps, each the passes listed in bodies.wgsl, and sends them to the GPU. */
  const run = (steps: number, timed?: { clocks: GPUQuerySet; names: string[] }) => {
    const encoder = device.createCommandEncoder()
    const passes = record(encoder, timed)
    for (let step = 0; step < steps; step++) {
      passes.stepStart()
      for (let substep = 0; substep < substeps; substep++) {
        passes.substepBegin()
        passes.substepSolve()
      }
      passes.stepEnd()
    }
    passes.pause()
    device.queue.submit([encoder.finish()])
  }

  return {
    /** How many bodies there is room for. */
    capacity: bodies,
    /** How far around them the grid is told of them, in meters: 0 for bodies with no such grid. */
    grain: options.grain ?? 0,
    /** Neighbours a body can have, and sets of contacts: one for each, for each wall and slope. */
    neighbours: NEIGHBOURS,
    slots: SETS,
    /** The bodies, a row each: see the struct Body in bodies.wgsl. A renderer draws from it. */
    buffer: crates,
    /** Where each was when the substep began: see the struct Start there. */
    starts,
    /** Writes rows of bodies, as `Bodies` makes them, from the row `first` on. */
    write(rows: Float32Array, first = 0) {
      device.queue.writeBuffer(crates, first * BODY_FLOATS * 4, rows)
    },
    /** How many of the rows hold a body: the passes run on the first so many. */
    setCount(count: number) {
      threads = count
      device.queue.writeBuffer(params, 8, new Uint32Array([count]))
    },
    clear,
    /** The names of the passes, for a profile. */
    names,
    run,
    /** The passes of the crates, to write part by part among those of a page with particles. */
    record,
    /** What the particles push each crate by: grains.wgsl adds to it. */
    pushes,
    /**
     * Into how many substeps a step is cut, from the next step on: for `run`, and for the page
     * that runs the passes itself, which must then run as many.
     */
    setSubsteps(count: number) {
      substeps = count
      device.queue.writeBuffer(params, 0, new Float32Array([STEP / count]))
    },
    /** A trial: the push of the particles stops a crate, and does not send it back (`shove`). */
    setSoftLanding(on: boolean) {
      device.queue.writeBuffer(params, 40, new Float32Array([on ? 1 : 0]))
    },
    /**
     * Gives the hulls (decision 114): the numbers of all of them, one after another, four a
     * texel, as `Hull.texels` writes them. A body says where its own starts in its shape. For
     * passes made with `hulls`.
     */
    setHulls(texels: Float32Array) {
      if (!options.hulls) throw new Error('hulls go with passes made with `hulls`')
      const rows = Math.max(1, Math.ceil(texels.length / 4 / HULL_WIDE))
      if (rows > hulls.height) {
        hulls.destroy()
        hulls = hullTexture(rows)
        ;({ worlds, finding } = groupsOf())
        jointGroups = jointGroupsOf()
      }
      const data = new Float32Array(HULL_WIDE * rows * 4)
      data.set(texels)
      device.queue.writeTexture({ texture: hulls }, data, { bytesPerRow: HULL_WIDE * 16 }, [
        HULL_WIDE,
        rows,
      ])
    },
    /** Whether the passes were made for hulls, and for bodies made of several parts. */
    hulls: options.hulls === true,
    compounds: options.compounds === true,
    /** The texture of the hulls, as it is now: another after `setHulls` needed more room. */
    hullsTexture: () => hulls,
    /** Whether the passes were made for joints. */
    joints: options.joints === true,
    /** The joints on the GPU, as they are now: another buffer after `setJoints` needed more room. */
    jointsBuffer: () => joints,
    /**
     * Writes joints (decision 136), for passes made with `joints`: how many rows there are, holes
     * among them, how many bodies have some, and the pieces that changed, each with the byte it
     * starts at. What the GPU keeps of the others stays as it is, also where more room is made.
     * `came`: whether some are new, so that their bodies are given colors that differ.
     */
    setJoints(
      rows: number,
      held: number,
      pieces: readonly { at: number; data: Uint32Array<ArrayBuffer> }[],
      came: boolean,
    ) {
      if (!joints) throw new Error('joints go with passes made with `joints`')
      if (rows > jointRoom) {
        const before = joints
        jointRoom = Math.max(rows, jointRoom * 2)
        joints = jointsBuffer(jointRoom)
        const encoder = device.createCommandEncoder()
        encoder.copyBufferToBuffer(before, 0, joints, 0, Math.min(before.size, joints.size))
        device.queue.submit([encoder.finish()])
        before.destroy()
        jointGroups = jointGroupsOf()
      }
      jointCount = rows
      jointHeld = held
      jointsCame ||= came
      for (const { at, data } of pieces) device.queue.writeBuffer(joints, at, data)
    },
    /** Gives bodies a color to begin with: joined bodies must differ from the first step on. */
    setColors(given: Uint32Array<ArrayBuffer>) {
      for (const buffer of colors) device.queue.writeBuffer(buffer, 0, given)
    },
    /** How much a ball resists rolling: 0 is not at all. */
    setRolling(rolling: number) {
      device.queue.writeBuffer(params, 44, new Float32Array([rolling]))
    },
    /** Gravity, from the next step on: a vector, or sources whose pulls add up. */
    setGravity,
    /**
     * Gives the walls again, in place of those there were: for bodies written anew, after
     * `clear`. The contacts kept from before would not follow walls that moved (decision 086).
     */
    setWalls,
    /**
     * Gives a ground with hills, for passes made with `hills`: its grid, the textures of its
     * heights, which stay whose made them, and its material as a row of the table of pairs. From
     * then on each body keeps GROUNDS sets of contacts with it. With nothing, there is no such
     * ground any more.
     */
    setGround(ground?: GroundOnGpu, row = 0) {
      if (!groundLayout || (!options.hills && ground)) {
        if (ground) throw new Error('a ground with hills goes with passes made with `hills`')
        return
      }
      groundNow = ground
      // its material, in the place after those of the walls
      groundRow = row
      device.queue.writeBuffer(params, 416 + WALLS * 4, new Uint32Array([row]))
      regroup()
    },
    /**
     * Gives a mesh that does not move, for passes made with `mesh`: the texture of its tree and
     * its triangles, which stays whose made it, the box around it, and its material as a row of
     * the table of pairs. From then on each body keeps GROUNDS sets of contacts for its faces
     * and the slopes of the ground together. With nothing, there is no mesh any more.
     */
    setMesh(
      mesh?: {
        texture: GPUTexture
        bounds: readonly [readonly number[], readonly number[]]
        thickness: number
      },
      row = 0,
    ) {
      if (!options.mesh) {
        if (mesh) throw new Error('a mesh goes with passes made with `mesh`')
        return
      }
      meshNow = mesh
      // its material, after that of the ground
      meshRow = row
      device.queue.writeBuffer(params, 416 + (WALLS + 1) * 4, new Uint32Array([row]))
      regroup()
    },
    /**
     * Says that the ground was given other heights (decision 108): while it is said, the steps
     * find the contacts of every body with the ground again, also of those that have not moved.
     * With `moving`, the ground goes to those heights from the ones before in the step that
     * follows, and carries what lies on it (decision 110): say it for one step alone. Say it
     * before the steps that follow the change, and unsay it after them.
     */
    groundChanged(changed: boolean, moving = false) {
      const flags = (changed ? 0x100 : 0) | (changed && moving ? 0x200 : 0)
      device.queue.writeBuffer(params, 16, new Uint32Array([groundSets | flags]))
    },
    /** Whether the passes were made for a ground with hills. */
    hills: options.hills === true,
    /** Whether they were made for a mesh that does not move. */
    mesh: options.mesh === true,
    /** Writes a few numbers of one body's row, from the number `offset` of the row on. */
    patch(index: number, offset: number, numbers: Float32Array) {
      device.queue.writeBuffer(crates, (index * BODY_FLOATS + offset) * 4, numbers)
    },
    /**
     * Wakes a body that sleeps, or all of them: the count of its calm steps starts again, and at
     * the next step it is awake.
     */
    wake(index?: number) {
      for (const buffer of rest) {
        if (index === undefined) device.queue.writeBuffer(buffer, 0, new Uint32Array(bodies))
        else device.queue.writeBuffer(buffer, index * 4, new Uint32Array(1))
      }
    },
    /**
     * Has the contacts of a body found again at the next step, even if it has not moved: for one
     * whose shape changed, or whose row another body took.
     */
    forget(index: number) {
      device.queue.writeBuffer(anchors, index * 32, new Float32Array(8))
    },
    /** µ between two crates, and between a crate and the floor: one for every pair of materials. */
    setFriction(mu: number) {
      for (let at = 0; at < pairs.length; at += 4) pairs[at] = mu
      writePairs()
    },
    /** How much bodies bounce, 0 to 1: 0 is not at all. One for every pair of materials. */
    setRestitution(e: number) {
      for (let at = 1; at < pairs.length; at += 4) pairs[at] = e
      writePairs()
    },
    /**
     * Gives the table of pairs of materials (decision 097), as `pairTable` makes it: for the
     * rows a and b, at a × MATERIALS + b, four numbers, the friction and the bounce first.
     */
    setPairs(table: Float32Array) {
      if (table.length !== pairs.length) {
        throw new RangeError(`the table of pairs is ${pairs.length} numbers, got ${table.length}`)
      }
      pairs = new Float32Array(table)
      writePairs()
    },
    /** The table of pairs of materials, as a uniform: the rounds of the particles read it too. */
    materials,
    /** Gives the buffers back to the device: the simulation is over. */
    destroy() {
      hulls.destroy()
      noGround?.destroy()
      joints?.destroy()
      for (const buffer of owned) buffer.destroy()
    },
    /** The second grid, where a particle finds the crates near it, and how many cells it has. */
    cover,
    coverCells,
    /** The buffers of the contacts, as they are now: for a test. */
    inside: () => ({
      links,
      sets: sets[latest],
      contacts: contacts[latest],
      used,
      colors: colors[0],
    }),
  }
}
export type BodyPasses = Awaited<ReturnType<typeof makeBodyPasses>>
