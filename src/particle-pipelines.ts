// The compute pipelines of the particles, ropes and cloths: the shaders of shaders/particles
// compiled, in the variants a scene asks for. Moved as it was from the page of the heaps
// (examples/heap-simulation), with what the page read from its address made options.

import meetingCode from './shaders/meeting.wgsl?raw'
import bookBlocksCode from './shaders/particles/book-blocks.wgsl?raw'
import bookCountCode from './shaders/particles/book-count.wgsl?raw'
import bookEndsCode from './shaders/particles/book-ends.wgsl?raw'
import bookFillCode from './shaders/particles/book-fill.wgsl?raw'
import bookMoveCode from './shaders/particles/book-move.wgsl?raw'
import bookScanCode from './shaders/particles/book-scan.wgsl?raw'
import bookSettleCode from './shaders/particles/book-settle.wgsl?raw'
import cellsGridCode from './shaders/particles/cells-grid.wgsl?raw'
import cellsTableCode from './shaders/particles/cells-table.wgsl?raw'
import clearIfCode from './shaders/particles/clear-if.wgsl?raw'
import commonCode from './shaders/particles/common.wgsl?raw'
import finishLimitCode from './shaders/particles/finish-limit.wgsl?raw'
import grabCode from './shaders/particles/grab.wgsl?raw'
import levelsCellsCode from './shaders/particles/levels-cells.wgsl?raw'
import levelsCellsSizedCode from './shaders/particles/levels-cells-sized.wgsl?raw'
import normalsCode from './shaders/particles/normals.wgsl?raw'
import predictCode from './shaders/particles/predict.wgsl?raw'
import predictDriftCode from './shaders/particles/predict-drift.wgsl?raw'
import propertiesMoveCode from './shaders/particles/properties-move.wgsl?raw'
import propertiesSettleCode from './shaders/particles/properties-settle.wgsl?raw'
import rebuildCode from './shaders/particles/rebuild.wgsl?raw'
import registerCode from './shaders/particles/register.wgsl?raw'
import roundCellsCode from './shaders/particles/round-cells.wgsl?raw'
import roundCellsSizedCode from './shaders/particles/round-cells-sized.wgsl?raw'
import roundCellsSurfaceCode from './shaders/particles/round-cells-surface.wgsl?raw'
import springsCode from './shaders/particles/springs.wgsl?raw'
import tethersCode from './shaders/particles/tethers.wgsl?raw'

const HASH = '(((u.y * 19349663u) ^ (u.z * 83492791u)) + u.x) % slots'
const SPREAD = `
// The low 10 bits of n, with two empty bits after each one.
fn spread(n: u32) -> u32 {
  var x = n & 0x3ffu;
  x = (x | (x << 16u)) & 0x030000ffu;
  x = (x | (x << 8u)) & 0x0300f00fu;
  x = (x | (x << 4u)) & 0x030c30c3u;
  x = (x | (x << 2u)) & 0x09249249u;
  return x;
}
fn zorder(u: vec3u) -> u32 {
  return spread(u.x) | (spread(u.y) << 1u) | (spread(u.z) << 2u);
}
`
const HASHES: Record<string, string> = {
  scattered: '((u.x * 73856093u) ^ (u.y * 19349663u) ^ (u.z * 83492791u)) % slots',
  zorder: 'zorder(u) % slots',
  blocks:
    '((((u.x >> 3u) * 73856093u) ^ ((u.y >> 3u) * 19349663u) ^ ((u.z >> 3u) * 83492791u)) * 512u + zorder(u & vec3u(7u))) % slots',
}

// When the particles are kept in the order of the book, row s of a cell is particle s: a shader
// that reads the cells needs no book.
const listInOrder = (code: string) =>
  code
    .replace(/@group\(0\) @binding\(\d+\) var<storage, read> book: array<u32>;/, '')
    .replace('let j = book[first + s];', 'let j = first + s;')

// A radius for each particle (decisions 031 and 032). The shaders of this folder are written for
// one radius. A page with sizes has its own copies of the two that need it, in ../mixed-sizes:
// the levels and the rounds. They read `properties`, four numbers per particle, the radius first.
export interface ParticlePipelinesOptions {
  /**
   * Another hash for the table of cells, to measure: `scattered`, the one of Teschner and others,
   * which scrambles all three coordinates (chapter 039); `zorder`, the cell's number along the
   * Z-order curve; `blocks`, the same curve inside blocks of 8 × 8 × 8 cells, and the blocks
   * scattered. Default: the hash of cells-table.wgsl, which keeps the cells of a row along x
   * together.
   */
  hash?: string
  /** Particles of different sizes: the shaders that read a radius for each. Default: one size. */
  sizes?: boolean
  /** Particles joined by springs: the register of names and the springs. */
  springs?: boolean
  /** Cloths: the hand that drags them. */
  cloth?: boolean
  /** A trial: what lies on a cloth is pushed by its surface, and a net has tethers. */
  surface?: boolean
  /** Slow currents that push the particles around (predict-drift.wgsl). */
  drift?: boolean
  /** A gravity toward a point this many meters up, over the middle, and not down. 0: down. */
  well?: number
  /** `false`, to compare: the pushes as they were before decision 046. Default: `true`. */
  sideKept?: boolean
  /** Rigid bodies among the particles: the two passes where they push each other (meeting.wgsl). */
  meeting?: boolean
  /** A trial: a particle meets a body with its own radius, not the largest. */
  ownRadius?: boolean
  /** A change to the code of each shader before it is compiled, for a trial. */
  rewrite?: (code: string) => string
}

/** The compute pipelines of the particles, made once: every restart uses them again. */
export async function makeParticlePipelines(
  device: GPUDevice,
  options: ParticlePipelinesOptions = {},
) {
  const {
    hash = '',
    sizes: MIXED = false,
    springs: SPRINGS = false,
    cloth: CLOTH = false,
    surface: SURFACE = false,
    drift: DRIFT = false,
    well: WELL = 0,
    sideKept: SIDE_KEPT = true,
    rewrite = (code: string) => code,
  } = options
  // The table, with the hash ?hash= asks for.
  const tableCode = HASHES[hash]
    ? SPREAD + cellsTableCode.replace(HASH, HASHES[hash])
    : cellsTableCode
  const make = (code: string) =>
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({
          code:
            commonCode +
            rewrite(
              SIDE_KEPT
                ? code
                : code.replace('const SIDE_KEPT = true;', 'const SIDE_KEPT = false;'),
            ),
        }),
      },
    })
  const [predict, clearIf, finish, ...book] = await Promise.all(
    [
      // a gravity toward a point: each particle falls toward it, as fast as it would fall down
      WELL
        ? predictCode.replace(
            'params.gravity * params.step',
            `(vec3f(0.0, ${WELL.toFixed(3)}, 0.0) - x.xyz) / max(distance(vec3f(0.0, ${WELL.toFixed(3)}, 0.0), x.xyz), 0.0001) * length(params.gravity) * params.step`,
          )
        : DRIFT
          ? predictDriftCode
          : predictCode,
      rebuildCode + clearIfCode,
      finishLimitCode,
      // the address book: the particles sorted by cell
      rebuildCode + bookBlocksCode,
      rebuildCode + bookScanCode,
      rebuildCode + bookEndsCode,
      rebuildCode + bookMoveCode,
      rebuildCode + bookSettleCode,
      // its two shaders that file a particle under its cell, once with a slot per cell of the
      // grid and once with the slots of a table
      ...[cellsGridCode, tableCode].flatMap((cellsCode) =>
        [bookCountCode, bookFillCode].map((code) => rebuildCode + cellsCode + code),
      ),
    ].map(make),
  )
  const [bookBlocks, bookScan, bookEnds, bookMove, bookSettle, ...filed] = book
  // The levels and the rounds, which read the cells of the book, and the same with the particles
  // kept in its order.
  // In a table, two of the 27 cells a particle reads can share a slot, and its particles would
  // count twice: `repeated` says whether the cell at `offset` from `home` has the slot of one read
  // before it, in the order of the loops, x fastest. `clashing` says first whether any two of the
  // 27 do, which is rare. On a grid every cell has its own slot.
  const NEVER = `
fn clashing(home: vec3i, slots: u32) -> bool { return false; }
fn repeated(home: vec3i, offset: vec3i, slots: u32) -> bool { return false; }
`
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
  // The register needs nothing of common.wgsl, whose functions want `params`: it stands alone.
  const alone = (code: string) =>
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code }) },
    })
  const springKit = SPRINGS
    ? await Promise.all([alone(registerCode), make(springsCode)])
    : undefined
  // With cloths: the hand that drags them. It stands alone too.
  const grab = CLOTH ? await alone(grabCode) : undefined
  // Where the particles and the rigid bodies push each other: one shader, two passes.
  const meetCode = options.ownRadius
    ? meetingCode.replace('const OWN_RADIUS = false;', 'const OWN_RADIUS = true;')
    : meetingCode
  const entry = (entryPoint: string) =>
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: meetCode }), entryPoint },
    })
  const meeting = options.meeting
    ? { pipeline: await entry('main'), counting: await entry('count') }
    : undefined
  // With the trial of the cloth's surface: the normals of the net.
  const normals = SURFACE ? await alone(normalsCode) : undefined
  // A trial: tethers from the corners of a net to each of its particles.
  const tethers = SURFACE ? await alone(tethersCode) : undefined
  const moveProperties = MIXED
    ? await Promise.all(
        [propertiesMoveCode, propertiesSettleCode].map((code) => make(rebuildCode + code)),
      )
    : undefined
  const reading = await Promise.all(
    [cellsGridCode + NEVER, tableCode + FIRST].flatMap((cellsCode) =>
      // With sizes only the two in order exist: they stand in for the others, never used.
      (MIXED
        ? [
            listInOrder(levelsCellsSizedCode),
            listInOrder(levelsCellsSizedCode),
            listInOrder(SURFACE ? roundCellsSurfaceCode : roundCellsSizedCode),
            listInOrder(SURFACE ? roundCellsSurfaceCode : roundCellsSizedCode),
          ]
        : [
            levelsCellsCode,
            listInOrder(levelsCellsCode),
            roundCellsCode,
            listInOrder(roundCellsCode),
          ]
      ).map((code) => make(cellsCode + code)),
    ),
  )
  // For a grid, k = 0, and for a table, k = 1: the shaders that file the particles, and those
  // that read the cells, each one as it is and for particles in order.
  const filing = (k: number) => ({
    bookCount: filed[2 * k],
    bookFill: filed[2 * k + 1],
    levels: reading[4 * k],
    levelsInOrder: reading[4 * k + 1],
    round: reading[4 * k + 2],
    roundInOrder: reading[4 * k + 3],
  })
  return {
    predict,
    clearIf,
    finish,
    bookBlocks,
    bookScan,
    bookEnds,
    bookMove,
    bookSettle,
    byGrid: filing(0),
    byTable: filing(1),
    moveProperties,
    springKit,
    /** Whether `predict` reads a drift, and the rounds read the surface of the cloths. */
    drift: DRIFT,
    surface: SURFACE,
    grab,
    meeting,
    normals,
    tethers,
  }
}
export type ParticlePipelines = Awaited<ReturnType<typeof makeParticlePipelines>>
