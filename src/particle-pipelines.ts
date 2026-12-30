// The compute pipelines of the particles, ropes and cloths: the shaders of shaders/particles
// compiled, in the variants a scene asks for. Moved as it was from the page of the heaps
// (examples/heap-simulation), with what the page read from its address made options.

import { MESH_HEAD, MESH_WIDE } from './mesh.js'
import gravityCode from './shaders/gravity.wgsl?raw'
import loadCode from './shaders/load.wgsl?raw'
import meetingCode from './shaders/meeting.wgsl?raw'
import bookBlocksCode from './shaders/particles/book-blocks.wgsl?raw'
import bookCountCode from './shaders/particles/book-count.wgsl?raw'
import bookEndsCode from './shaders/particles/book-ends.wgsl?raw'
import bookFillCode from './shaders/particles/book-fill.wgsl?raw'
import bookMoveCode from './shaders/particles/book-move.wgsl?raw'
import bookScanCode from './shaders/particles/book-scan.wgsl?raw'
import bookSettleCode from './shaders/particles/book-settle.wgsl?raw'
import cellsTableCode from './shaders/particles/cells-table.wgsl?raw'
import comingsCode from './shaders/particles/comings.wgsl?raw'
import commonCode from './shaders/particles/common.wgsl?raw'
import finishLimitCode from './shaders/particles/finish-limit.wgsl?raw'
import grabCode from './shaders/particles/grab.wgsl?raw'
import groundCode from './shaders/particles/ground.wgsl?raw'
import groundNoneCode from './shaders/particles/ground-none.wgsl?raw'
import keptCode from './shaders/particles/kept.wgsl?raw'
import keptAskCode from './shaders/particles/kept-ask.wgsl?raw'
import keptNoneCode from './shaders/particles/kept-none.wgsl?raw'
import levelsCellsCode from './shaders/particles/levels-cells.wgsl?raw'
import levelsCellsSizedCode from './shaders/particles/levels-cells-sized.wgsl?raw'
import meshCode from './shaders/particles/mesh.wgsl?raw'
import meshNoneCode from './shaders/particles/mesh-none.wgsl?raw'
import normalsCode from './shaders/particles/normals.wgsl?raw'
import predictCode from './shaders/particles/predict.wgsl?raw'
import predictDriftCode from './shaders/particles/predict-drift.wgsl?raw'
import propertiesMoveCode from './shaders/particles/properties-move.wgsl?raw'
import propertiesSettleCode from './shaders/particles/properties-settle.wgsl?raw'
import registerCode from './shaders/particles/register.wgsl?raw'
import roundCellsCode from './shaders/particles/round-cells.wgsl?raw'
import roundCellsSizedCode from './shaders/particles/round-cells-sized.wgsl?raw'
import roundCellsSurfaceCode from './shaders/particles/round-cells-surface.wgsl?raw'
import springsCode from './shaders/particles/springs.wgsl?raw'
import tethersCode from './shaders/particles/tethers.wgsl?raw'
import tiesCode from './shaders/particles/ties.wgsl?raw'
import touchCode from './shaders/particles/touch.wgsl?raw'
import underBothCode from './shaders/particles/under.wgsl?raw'

// One radius for all the particles, or a radius for each (decisions 031 and 032). The levels and
// the rounds have a copy for each case: the second reads `properties`, four numbers per particle,
// the radius first, and is about 5% slower on a heap (chapter 111). Who uses the engine says
// which, here, before any scene: only that copy is compiled (decision 075).
/**
 * How many particles a row of the texture of the kept planes holds, four texels each (decision
 * 128): 8192 texels is the widest a texture may be on every device.
 */
export const KEPT_WIDE = 2048
/**
 * How much farther than its radius a particle asks what is under it, as a part of the radius:
 * what the pushes of a substep may move it by, after it asked.
 */
export const KEPT_REACH = 0.1

export interface ParticlePipelinesOptions {
  /**
   * Particles of different sizes: the shaders that read a radius for each, and a scene must then
   * give the sizes. Default: all of one size, and a scene must give none.
   */
  sizes?: boolean
  /** Particles joined by springs: the register of names and the springs. */
  springs?: boolean
  /** Cloths: the hand that drags them. */
  cloth?: boolean
  /** A trial: what lies on a cloth is pushed by its surface, and a net has tethers. */
  surface?: boolean
  /** Slow currents that push the particles around (predict-drift.wgsl). */
  drift?: boolean
  /** Rigid bodies among the particles: the two passes where they push each other (meeting.wgsl). */
  meeting?: boolean
  /** Particles of ropes and cloths tied to those bodies (decision 137): the passes of ties.wgsl. */
  ties?: boolean
  /** Convex hulls among those bodies (decision 114): the passes of `meeting` read their texture. */
  hulls?: boolean
  /** Bodies made of several parts among them (decision 118). */
  compounds?: boolean
  /**
   * A ground with hills (decision 104): the rounds, the levels and finish read its heights from
   * a texture (ground.wgsl), and a scene must then give them. Default: none, and nothing is read.
   */
  hills?: boolean
  /**
   * A mesh that does not move (decision 121): the rounds, the levels and finish read its
   * triangles from a texture (mesh.wgsl), and a scene must then give it. With `hills` or without.
   */
  mesh?: boolean
}

/**
 * What a sphere meets beside walls, for a shader: a ground with hills, a mesh, both, or nothing.
 * What the two share first, then each or what stands for it, then what asks both.
 */
export const underOf = ({ hills, mesh }: { hills: boolean; mesh: boolean }): string =>
  touchCode +
  (hills ? groundCode : groundNoneCode) +
  (mesh
    ? `const MESH_WIDE = ${MESH_WIDE}u;\nconst MESH_HEAD = ${MESH_HEAD}u;\n${meshCode}`
    : meshNoneCode) +
  underBothCode

/** A piece of meeting.wgsl, from one text to another. */
const ofMeeting = (from: string, to: string): string =>
  meetingCode.slice(meetingCode.indexOf(from), meetingCode.indexOf(to, meetingCode.indexOf(from)))

/**
 * What a rigid body is given by what it holds (load.wgsl), and how hard it is to turn, for a
 * shader that has the struct Body.
 */
export const loadOf = ({ hulls, compounds }: { hulls: boolean; compounds: boolean }): string =>
  `const HULLS = ${hulls};\nconst COMPOUNDS = ${compounds};\n${loadCode}` +
  ofMeeting(
    '/** How hard a capsule is to turn',
    "/**\n * The point of a ball's or a capsule's core nearest",
  )

/** The compute pipelines of the particles, made once: every restart uses them again. */
export async function makeParticlePipelines(
  device: GPUDevice,
  options: ParticlePipelinesOptions = {},
) {
  const {
    sizes: MIXED = false,
    springs: SPRINGS = false,
    cloth: CLOTH = false,
    surface: SURFACE = false,
    drift: DRIFT = false,
    hills: HILLS = false,
    mesh: MESH = false,
  } = options
  // What a particle meets beside walls: a ground with hills, a mesh, both, or nothing; and, with
  // a mesh, the planes kept of it for a substep, which the levels, the rounds and finish read.
  const underCode =
    underOf({ hills: HILLS, mesh: MESH }) +
    `const KEPT_WIDE = ${KEPT_WIDE}u;\nconst KEPT_REACH = ${KEPT_REACH};\nconst KEPT_NONE = -1e30;\n` +
    (MESH ? keptCode : keptNoneCode)
  const tableCode = cellsTableCode
  const make = (code: string) =>
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({
          // common.wgsl has the params, gravity.wgsl how gravity is worked out from them, and
          // the ground how a particle meets one with hills: nothing, in a world that has none
          code: commonCode + gravityCode + underCode + code,
        }),
      },
    })
  // A shader that needs nothing of common.wgsl, whose functions want `params`: it stands alone.
  const alone = (code: string) =>
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code }) },
    })
  const [predict, finish, bookCount, bookFill] = await Promise.all(
    [
      DRIFT ? predictDriftCode : predictCode,
      finishLimitCode,
      // the address book: the two shaders that file a particle under its cell, in a table
      tableCode + bookCountCode,
      tableCode + bookFillCode,
    ].map(make),
  )
  // What is under each particle, asked once a substep and kept as planes (decision 128): in a
  // world with a mesh, where asking is dear. With a radius for each particle it reads the
  // properties.
  const ask = MESH
    ? await make(
        (MIXED
          ? '@group(0) @binding(3) var<storage, read> properties: array<vec4f>;\nfn askRadius(i: u32) -> f32 { return properties[i].x; }\n'
          : 'fn askRadius(i: u32) -> f32 { return params.radius; }\n') + keptAskCode,
      )
    : undefined
  // the rest of the address book: the sums that say where each cell begins, and the particles
  // moved into its order
  const [bookBlocks, bookScan, bookEnds, bookMove, bookSettle] = await Promise.all(
    [bookBlocksCode, bookScanCode, bookEndsCode, bookMoveCode, bookSettleCode].map(alone),
  )
  // The levels and the rounds, which read the cells of the book, and the same with the particles
  // kept in its order.
  // In a table, two of the 27 cells a particle reads can share a slot, and its particles would
  // count twice: `repeated` says whether the cell at `offset` from `home` has the slot of one read
  // before it, in the order of the loops, x fastest. `clashing` says first whether any two of the
  // 27 do, which is rare. On a grid every cell has its own slot.
  // `clashing`: the 27 slots worked out once, s0 to s26, and every pair of them compared. Written
  // out by this loop, since a shader's own array would be slow to fill and read (chapter 045).
  // No line has more than four comparisons joined by ||: each four have a line and a name of
  // their own, and the names are joined four at a time in the same way. Safari's compiler does
  // not take long chains of ||, and gives no error: as one expression of 351, the pipeline failed
  // on a Mac with a GPUPipelineError that says nothing; with 26 in a line, a Mac took it and an
  // iPhone never finished compiling, showed an empty page, and then refused a GPU to every page
  // until restarted. Chrome takes them all. Tried one by one in ../compile-probe: four at a time
  // is the way an iPhone takes that costs Chrome nothing, 1.75 ms for the levels of 100 000
  // particles, as with one expression; joined by | in place of ||, about 1.87 (chapter 068).
  const cells27 = Array.from({ length: 27 }, (_, m) => m)
  const others = cells27.slice(1)
  /**
   * Joins answers with ||, four at a time, each four in a line of its own with a name, then those
   * names four at a time, until one is left: the lines, and the name of the last answer.
   */
  const byFours = (names: string[], prefix: string) => {
    const lines: string[] = []
    for (let level = 0; names.length > 1; level++) {
      const next: string[] = []
      for (let k = 0; k < names.length; k += 4) {
        const name = `${prefix}${level}_${k / 4}`
        lines.push(`  let ${name} = ${names.slice(k, k + 4).join(' || ')};`)
        next.push(name)
      }
      names = next
    }
    return { lines, last: names[0] }
  }
  // each cell against the cells before it, then the 26 answers together
  const each = others.map((m) =>
    byFours(
      cells27.slice(0, m).map((k) => `s${k} == s${m}`),
      `c${m}_`,
    ),
  )
  const all = byFours(
    each.map(({ last }) => last),
    'all',
  )
  const CLASH_BODY = [
    ...each.flatMap(({ lines }) => lines),
    ...all.lines,
    `  return ${all.last};`,
  ].join('\n')
  const FIRST = `
fn clashing(home: vec3i, slots: u32) -> bool {
${cells27
  .map(
    (m) =>
      `  let s${m} = slot(home + vec3i(${(m % 3) - 1}, ${(Math.floor(m / 3) % 3) - 1}, ${Math.floor(m / 9) - 1}), slots);`,
  )
  .join('\n')}
${CLASH_BODY}
}
fn repeated(home: vec3i, offset: vec3i, slots: u32) -> bool {
  let mine = slot(home + offset, slots);
  let k = (offset.z + 1) * 9 + (offset.y + 1) * 3 + offset.x + 1;
  for (var m = 0; m < k; m++) {
    if (slot(home + vec3i(m % 3 - 1, (m / 3) % 3 - 1, m / 9 - 1), slots) == mine) {
      return true;
    }
  }
  return false;
}
`
  // With sizes and the particles kept in order: the two shaders that move the properties along.
  // With springs: the register of names, and a group of springs.
  const springKit = SPRINGS
    ? await Promise.all([alone(registerCode), make(springsCode)])
    : undefined
  // With cloths: the hand that drags them. It stands alone too.
  const grab = CLOTH ? await alone(grabCode) : undefined
  // Where the particles and the rigid bodies push each other: one shader, two passes.
  const meetCode = meetingCode
    .replace('const HULLS = false;', `const HULLS = ${options.hulls ? 'true' : 'false'};`)
    .replace(
      'const COMPOUNDS = false;',
      `const COMPOUNDS = ${options.compounds ? 'true' : 'false'};`,
    )
  const entry = (entryPoint: string) =>
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: meetCode }), entryPoint },
    })
  const meeting = options.meeting
    ? { pipeline: await entry('main'), counting: await entry('count') }
    : undefined
  // Ropes and cloths tied to rigid bodies: one shader, four passes.
  const tiesModule = options.ties
    ? device.createShaderModule({
        code:
          commonCode +
          ofMeeting('struct Body {', '@group(0)') +
          tiesCode +
          loadOf({ hulls: options.hulls === true, compounds: options.compounds === true }),
      })
    : undefined
  const tied = (entryPoint: string) =>
    device.createComputePipelineAsync({
      label: `force-gpu ties ${entryPoint}`,
      layout: 'auto',
      compute: { module: tiesModule as GPUShaderModule, entryPoint },
    })
  const ties = tiesModule && {
    begin: await tied('begin'),
    again: await tied('again'),
    give: await tied('give'),
    follow: await tied('follow'),
  }
  // With the trial of the cloth's surface: the normals of the net.
  const normals = SURFACE ? await alone(normalsCode) : undefined
  // A trial: tethers from the corners of a net to each of its particles.
  const tethers = SURFACE ? await alone(tethersCode) : undefined
  // The properties move with the particles with sizes, and with names (decision 087): compiled
  // always, since a world knows only when it starts whether its particles have names.
  const moveProperties = await Promise.all([propertiesMoveCode, propertiesSettleCode].map(alone))
  // Sets of particles that come in or leave while the world runs (decision 087).
  const comings = await alone(comingsCode)
  // The levels and the rounds, which read the cells: with a radius for each particle or with one
  // for all, and the rounds with the surface of the cloths where a scene has it.
  const [levels, round] = await Promise.all(
    (MIXED
      ? [levelsCellsSizedCode, SURFACE ? roundCellsSurfaceCode : roundCellsSizedCode]
      : [levelsCellsCode, roundCellsCode]
    ).map((code) => make(tableCode + FIRST + code)),
  )
  return {
    predict,
    finish,
    /** The pass that asks what is under each particle, in a world with a mesh. */
    ask,
    bookBlocks,
    bookScan,
    bookEnds,
    bookMove,
    bookSettle,
    bookCount,
    bookFill,
    levels,
    round,
    moveProperties,
    comings,
    /** Whether the levels and the rounds read a radius for each particle. */
    sized: MIXED,
    springKit,
    /** Whether `predict` reads a drift, and the rounds read the surface of the cloths. */
    drift: DRIFT,
    surface: SURFACE,
    /** Whether the rounds, the levels and finish read the heights of a ground with hills. */
    hills: HILLS,
    /** Whether they read the triangles of a mesh that does not move. */
    mesh: MESH,
    /** Whether the passes that meet rigid bodies read the texture of the hulls. */
    hulls: options.hulls === true,
    grab,
    meeting,
    ties,
    normals,
    tethers,
  }
}
export type ParticlePipelines = Awaited<ReturnType<typeof makeParticlePipelines>>
