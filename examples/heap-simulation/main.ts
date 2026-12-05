// FORCE+ on the GPU, live. Up to a million particles in a box that grows with them, pushed apart by
// moving their positions with half and half, masses seen as m^α and levels in the pile (decision
// 015). Who touches whom is found at every round in the cells around each particle, kept in an
// address book on a grid or in a hashed table (decisions 024 and 034), with the particles in the
// order of the book (decision 033). A menu switches to FORCE, the same rule with the real masses
// and no levels (chapter 026), as in the compare page. The pointer pushes them away with a ball.
// three.js draws the particles straight from the position buffer, on the same device (decision
// 012).
//
// The benchmark page times the shaders with lists of neighbours, book-list.wgsl and
// round-push.wgsl: they stay in this folder for it, and this page no longer runs them.

import type { ButtonGridApi, FpsGraphBladeApi } from '@tweakpane/plugin-essentials'
import * as EssentialsPlugin from '@tweakpane/plugin-essentials'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  abs,
  Fn,
  float,
  fract,
  fwidth,
  min,
  mix,
  positionLocal,
  saturate,
  uniform,
} from 'three/tsl'
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Euler,
  GridHelper,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  type Quaternion,
  Raycaster,
  Scene,
  SphereGeometry,
  TOUCH,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { Pane } from 'tweakpane'
import grabCode from '../cloth/grab.wgsl?raw'
import predictDriftCode from '../cloth-float/predict-drift.wgsl?raw'
import clearIfCode from '../contact-cost/clear-if.wgsl?raw'
import commonCode from '../contact-cost/common.wgsl?raw'
import predictCode from '../contact-cost/predict.wgsl?raw'
import rebuildCode from '../contact-cost/rebuild.wgsl?raw'
import grainsCode from '../crates/grains.wgsl?raw'
import {
  CRATE_FLOATS,
  type Crates,
  cratesScene,
  makeCrates,
  ROLLING,
} from '../crates/simulation.js'
import { crateMesh } from '../crates/view.js'
import { ClothView, MeshClothView } from '../debug/cloth.js'
import { CONE_SEGMENTS, ParticleView, SEGMENTS, type Shape, SUN } from '../debug/particles.js'
import { type RopeLook, RopeView } from '../debug/rope.js'
import { CASTERS, ShadowStage, SURFACES } from '../debug/shadows.js'
import { showError } from '../debug/viewer.js'
import levelsCellsSizedCode from '../mixed-sizes/levels-cells-sized.wgsl?raw'
import propertiesMoveCode from '../mixed-sizes/properties-move.wgsl?raw'
import propertiesSettleCode from '../mixed-sizes/properties-settle.wgsl?raw'
import roundCellsSizedCode from '../mixed-sizes/round-cells-sized.wgsl?raw'
import normalsCode from '../net-surface/normals.wgsl?raw'
import roundCellsSurfaceCode from '../net-surface/round-cells-surface.wgsl?raw'
import tethersCode from '../net-surface/tethers.wgsl?raw'
import registerCode from '../ropes/register.wgsl?raw'
import springsCode from '../ropes/springs.wgsl?raw'
import { type RestShape, walk } from '../tshirt/convert.js'
import { type Mode, TShirt } from '../tshirt/tshirt.js'
import bookBlocksCode from './book-blocks.wgsl?raw'
import bookCountCode from './book-count.wgsl?raw'
import bookEndsCode from './book-ends.wgsl?raw'
import bookFillCode from './book-fill.wgsl?raw'
import bookMoveCode from './book-move.wgsl?raw'
import bookScanCode from './book-scan.wgsl?raw'
import bookSettleCode from './book-settle.wgsl?raw'
import cellsGridCode from './cells-grid.wgsl?raw'
import cellsTableCode from './cells-table.wgsl?raw'
import finishLimitCode from './finish-limit.wgsl?raw'
import levelsCellsCode from './levels-cells.wgsl?raw'
import roundCellsCode from './round-cells.wgsl?raw'

type Vec3 = [number, number, number]

// data-radius="0.0125" on a page's <body>: particles of that radius, in meters (decision 049).
// ?radius=0.01 in the address, to measure. The panel of the T-shirt changes it: see setRadius.
let RADIUS =
  Number(new URLSearchParams(location.search).get('radius')) ||
  Number(document.body.dataset.radius) ||
  0.1 // meters, as in every scene since chapter 025
let DIAMETER = 2 * RADIUS
// How large the particles are next to those of 10 cm: what was tuned in meters on them, such as
// the margin of the cells, the hand's reach and speed and how much the springs give, follows by as
// much. 1 on every page but those that set their own radius.
let SCALE = RADIUS / 0.1
let CELL = DIAMETER // a cell as wide as a particle (chapter 024)
const STEP = 1 / 60 // seconds
// data-gravity="0" on a page's <body>: no gravity, or any other, in m/s² downward. The page of
// the T-shirt switches it on and off; the page of the gravity toward a point has a slider for it,
// and keeps what it says in the address (?gravity=20).
let gravity = Number(
  new URLSearchParams(location.search).get('gravity') ?? document.body.dataset.gravity ?? 9.81,
)
// decision 029. ?rounds=6 in the address, to measure: this many rounds per substep, from 1 to 12.
// The panel changes it.
const MAX_ROUNDS = 12
const ROUNDS =
  Math.min(
    Math.max(Math.round(Number(new URLSearchParams(location.search).get('rounds'))), 0),
    MAX_ROUNDS,
  ) || 3
let MARGIN = 0.05 * SCALE // a cell is 5 cm wider than a particle of 10 cm (decision 034)
const NO_LEVEL = 0xffffffff
const BLOCK = 512 // cells per block of the prefix sum, as in book-blocks.wgsl
const HALF = 12 // the box is 24 m by 24 m on the floor, wider when the particles need it (halfFor)...
const HEIGHT = Number(document.body.dataset.height) || 9 // ...and 9 m tall: 120 by 45 by 120 cells of 20 cm
const ROOM = 1.25 // the floor is at least this many times as wide as the block the particles start in
const MAX_PARTICLES = 1000000
// What a page asks for on its <body>, in place of the numbers above: data-half="4" for a smaller
// box, data-height="2.5" for a lower one, data-max-particles="50000" for a shorter slider.
// ?half=2 in the address, to measure: half the side of the floor, in meters.
const SMALLEST_HALF =
  Number(new URLSearchParams(location.search).get('half')) ||
  Number(document.body.dataset.half) ||
  HALF
// data-open on a page's <body>: a floor with no walls around it, and no box drawn. The page of
// the crates and particles has it: the crates know no walls, so the particles have none either.
// data-well="6" on a page's <body>: gravity pulls toward a point that many meters up, over the
// middle, and not down. No floor, no walls, no box drawn. The bodies start around the point, and
// the address says how many of each: ?boxes=40&spheres=40, with ?particles= for the loose ones,
// and ?mix=bsp which of the three are there, b for boxes, s for spheres, p for particles.
const WELL = Number(document.body.dataset.well) || 0
const WELL_CENTER = [0, WELL, 0] as const
const MIX = new URLSearchParams(location.search).get('mix') ?? 'bsp'
const wellCount = (name: string, letter: string, start: number) =>
  MIX.includes(letter)
    ? Math.max(Math.round(Number(new URLSearchParams(location.search).get(name) ?? start)), 0)
    : 0
const WELL_BOXES = WELL ? wellCount('boxes', 'b', 40) : 0
const WELL_SPHERES = WELL ? wellCount('spheres', 's', 40) : 0
const WELL_GRAINS = !WELL || MIX.includes('p')
const OPEN = document.body.dataset.open !== undefined || WELL > 0
const MOST_PARTICLES = Number(document.body.dataset.maxParticles) || MAX_PARTICLES
// data-sizes="2" on a page's <body>: particles of different sizes, the largest this many times as
// wide as the smallest at the start. 0, on the other pages: one size for all, and shaders that
// know nothing of sizes. The largest keeps the radius of the other pages, RADIUS.
const SIZES = Number(document.body.dataset.sizes) || 0
const MIXED = SIZES > 0
// The particles are kept in the order of the address book (chapter 041, decision 033), unless
// ?sorted=off in the address. With sizes, always: see ../mixed-sizes/round-cells-sized.wgsl.
const TWO = MIXED && new URLSearchParams(location.search).has('two')
// data-springs on a page's <body>, with data-sizes: the particles are joined by springs (decisions
// 036 and 037). "ropes": into ropes of ROPE particles, each held by its first particle. "cloth":
// into one cloth twice as wide as it is tall, held by its top row. "curtains": into several tall,
// narrow cloths, each held by its top row. "pile": into square cloths dropped on each other, held
// by nothing. "float": into square cloths that hang in the air, for a page with no gravity. "net":
// into one square cloth held level by its 4 corners, and the rest of the particles left loose, in
// a block that falls on it. "mesh": into the cloth a 3D model makes, a particle on each vertex
// (../tshirt/convert.ts), as data-model on the page's <body> says.
const SPRINGS = MIXED ? document.body.dataset.springs : undefined
const ROPES = SPRINGS === 'ropes'
const CLOTH = SPRINGS !== undefined && !ROPES
// How many particles wide and tall each cloth of those three pages is: data-patch="20x70" on the
// page's <body>, or these.
const PATCHES: Record<string, string> = {
  curtains: '20x70',
  pile: '24x24',
  float: '60x60',
  net: '40x40',
}
// On the page with the pile the panel changes them: see `side`.
let [PATCH_COLUMNS, PATCH_ROWS] = (document.body.dataset.patch ?? PATCHES[SPRINGS ?? ''] ?? '')
  .split('x')
  .map(Number)
const PILE = SPRINGS === 'pile'
const NET = SPRINGS === 'net'
const MESH = SPRINGS === 'mesh'
/**
 * The cloth a model makes, on the page of the T-shirt: its particles and springs, and where it
 * starts, turned and moved from where the model has it (../tshirt/tshirt.ts).
 */
const MODEL = MESH ? new TShirt(RADIUS) : undefined
// data-loose="4000" on the <body> of a page with cloths: of the particles the page starts with,
// this many are joined to nothing, and start as a low block on the floor under the cloths. The
// cloths take the others, and stay as they are when the panel asks for more particles or fewer:
// only the loose ones change.
const LOOSE = CLOTH && !NET ? Number(document.body.dataset.loose) || 0 : 0
const FOR_CLOTHS = LOOSE ? (Number(document.body.dataset.particles) || 20000) - LOOSE : 0
const NET_HEIGHT = 3.5 // meters: how high the net is held
// data-net="44" on the <body> of the page with the pile: under the cloths, a net of that many
// particles a side, held level by its 4 corners at NET_HEIGHT, catches them. It is the last cloth
// of the page, and the sliders of the pile leave it as it is.
const CATCH = PILE ? Number(document.body.dataset.net) || 0 : 0
const CATCH_COLOR = new Color(0x9aa3ad)
// A trial, on the page ../net-surface (data-surface on its <body>) and on any page with cloths
// opened with ?surface= in the address: what lies on a cloth, a loose particle or another cloth,
// is pushed by the surface of the cloth, in one of the ways of
// ../net-surface/round-cells-surface.wgsl, which the panel chooses.
const SURFACE =
  CLOTH &&
  (document.body.dataset.surface !== undefined ||
    new URLSearchParams(location.search).has('surface'))
const SURFACE_METHODS = { today: 0, deepest: 1, blended: 2, large: 3 } as const
type SurfaceMethod = keyof typeof SURFACE_METHODS
// On the page with the net, a trial: the particles of the net are FINE times smaller than the
// largest loose one, and as many times closer, so that the net is smoother under them. The page
// says how many with data-fine on its <body>, ?fine=4 in the address starts with that, and the
// panel changes it. A finer net keeps three quarters of its
// width, to spare particles. The same for the net that catches a pile of cloths (CATCH), which
// keeps its whole width.
let FINE =
  NET || CATCH
    ? Math.min(
        Math.max(
          Number(new URLSearchParams(location.search).get('fine') ?? document.body.dataset.fine) ||
            1,
          1,
        ),
        4,
      )
    : 1
/** Meters between two particles of the net: a diameter of theirs. */
const netPitch = () => (2 * 0.1) / FINE
const NET_SIDE = (side: number) => (FINE > 1 ? Math.round(side * FINE * 0.75) : side)
/** How many particles a side the net that catches a pile has: as wide as CATCH large ones. */
const catchSide = () => Math.round(CATCH * FINE)
// ?kept=0 in the address, to compare: the pushes as they were before decision 046, along the line
// two particles are on now.
const SIDE_KEPT = new URLSearchParams(location.search).get('kept') !== '0'
// ?try=avg,down in the address, for a study of why a pile never rests: each name changes one
// line of the round of pushes. avg: the average of the pushes, not half the sum and half the
// average. quarter: a quarter of the sum. down: the levels count by how upright a contact is, not
// at all between two particles side by side. one: a difference of levels counts as 1 at most.
const TRIES: Record<string, [string, string]> = {
  avg: ['sum * (0.5 + 0.5 / n)', 'sum * (1.0 / n)'],
  quarter: ['sum * (0.5 + 0.5 / n)', 'sum * (0.25 + 0.75 / n)'],
  down: [
    'exp(params.levelStrength * (f32(level) - f32(theirs)))',
    'exp(params.levelStrength * abs(out.y) * (f32(level) - f32(theirs)))',
  ],
  one: [
    'exp(params.levelStrength * (f32(level) - f32(theirs)))',
    'exp(params.levelStrength * clamp(f32(level) - f32(theirs), -1.0, 1.0))',
  ],
}
const tried = (code: string) =>
  (new URLSearchParams(location.search).get('try') ?? '')
    .split(',')
    .filter((name) => TRIES[name])
    .reduce((text, name) => text.replace(TRIES[name][0], TRIES[name][1]), code)
// in a pile; the trial of ?drop= takes as many as the pile it copies
const MAX_CLOTHS = new URLSearchParams(location.search).has('drop') ? 64 : 30
const MAX_SIDE = 60 // particles on a side of a cloth of the pile: 12 m
// data-drift="0.5" on a page's <body>: slow currents that push the particles around, this many m/s²
// at most (../cloth-float/predict-drift.wgsl). The panel changes it.
const DRIFT = document.body.dataset.drift !== undefined
// A page with rigid crates among the particles: data-crates="40" on its <body> says how many,
// data-crates-scene how they start (rain, stack, pair or grid, as on the page of the crates). A
// first slice: the particles are pushed out of the crates, and the crates do not feel them.
// ?crates=, ?cratesScene= and ?cratesGap= in the address say otherwise, for a trial.
const address = new URLSearchParams(location.search)
// ?meet=radii,normal in the address: trials of a cloth that must hold a crate (crates/grains.wgsl)
// Trials of a cloth that must hold crates, on a page with a net, a surface and crates. Each is a
// line of the panel, and starts as the address or the page's <body> says:
// ?tether=1.05 or data-tether: tethers from the held corners to every particle of the net, that
// much longer than when the net was made (net-surface/tethers.wgsl); 0, the default, is none.
// ?taut=0.95 or data-taut: the part of a tether from which a particle gives way less; 1: never.
// ?meet=normal or data-meet: a particle of a cloth leaves a crate along the cloth's normal
// (crates/grains.wgsl); ?meet=radii, with its own radius, only from the address.
// ?landing=soft or data-landing: the push of the particles only stops a crate (crates.wgsl).
const fromPage = (name: string) =>
  new URLSearchParams(location.search).get(name) ?? document.body.dataset[name] ?? ''
const TETHER = Number(fromPage('tether')) || 0
const TAUT = Number(fromPage('taut')) || 1
const MEET = fromPage('meet').split(',')
const SOFT_LANDING = fromPage('landing') === 'soft'
// How many of the crates are balls, from 0 to 1: ?balls=0.5, or data-balls on the page.
const BALLS = Math.min(
  Math.max(
    Number(new URLSearchParams(location.search).get('balls') ?? document.body.dataset.balls) || 0,
    0,
  ),
  1,
)
const CRATES = WELL
  ? WELL_BOXES + WELL_SPHERES
  : Number(address.get('crates') ?? document.body.dataset.crates) || 0
// ?fold=5 in the address of a page with a pile of cloths, to measure: every cloth starts upright,
// its lowest row 2 cm over the floor, tipped that many degrees so that it falls one way and
// folds onto itself. With ?report=<address>, every 15 steps the closest two particles that no
// spring joins are sent there: see watchFold.
const FOLD = Number(address.get('fold')) || 0
// ?drop=0.07 in the address of a page with a pile of cloths, to measure: the pile of three-avbd
// (its examples/cloth-pile-scene.ts). Every cloth starts level, the first 0.75 m up and each one
// that many meters over the last and turned 0.65 radians more, and they fall on a ball and a
// cube that never move, made of held particles: see PROPS. With ?report=, see watchFold.
const DROP = Number(address.get('drop')) || 0
const DROP_BALL = { radius: 0.3, center: [-0.35, 0.3, 0] as Vec3 }
const DROP_CUBE = { side: 0.5, center: [0.4, 0.25, 0] as Vec3 }
/**
 * Where the particles of the ball and of the cube of ?drop= are: a shell of spheres whose outer
 * side is the surface of the ball, and the same on the top and the four sides of the cube. They
 * touch each other. Closer, a radius apart, the cloths went into the cube and the positions
 * stopped being numbers: not looked into.
 */
function dropProps(): Vec3[] {
  if (!DROP) return []
  const points: Vec3[] = []
  const { radius, center } = DROP_BALL
  const shell = radius - RADIUS
  const rings = Math.round((Math.PI * shell) / DIAMETER)
  for (let k = 0; k <= rings; k++) {
    const polar = (Math.PI * k) / rings
    const around = Math.max(Math.round((2 * Math.PI * shell * Math.sin(polar)) / DIAMETER), 1)
    for (let m = 0; m < around; m++) {
      const turn = (2 * Math.PI * (m + 0.5 * (k % 2))) / around
      points.push([
        center[0] + shell * Math.sin(polar) * Math.cos(turn),
        center[1] + shell * Math.cos(polar),
        center[2] + shell * Math.sin(polar) * Math.sin(turn),
      ])
    }
  }
  const inner = DROP_CUBE.side / 2 - RADIUS
  const across = Math.floor((2 * inner) / DIAMETER)
  for (let a = 0; a <= across; a++)
    for (let b = 0; b <= across; b++)
      for (let c = 0; c <= across; c++) {
        // on the top or on a side, not inside and not on the bottom
        if (c < across && a > 0 && a < across && b > 0 && b < across) continue
        points.push([
          DROP_CUBE.center[0] - inner + (2 * inner * a) / across,
          DROP_CUBE.center[1] - inner + (2 * inner * c) / across,
          DROP_CUBE.center[2] - inner + (2 * inner * b) / across,
        ])
      }
  return points
}
const PROPS = dropProps()
// ?grainFriction=0: the friction between a particle and a crate, when not that of the particles
const GRAIN_FRICTION = address.has('grainFriction')
  ? Number(address.get('grainFriction')) || 0
  : undefined
// On the page of the T-shirt, the push of the currents when it floats, in m/s², and how narrow
// they are, in radians per meter: weak enough to keep it in the middle of the box for a while,
// narrow enough to make it wave.
const FLOAT_DRIFT = 0.03
const FLOAT_CURRENTS = 6
// A hand on a cloth (../cloth/grab.wgsl): how far from the pointer's ray a particle is still under
// it, in meters, a little more than a radius so that the gaps between four particles count too;
// the share of the way to the pointer the hand covers at each step, and its top speed, in m/s,
// under the speed limit of the particles.
let PICK = 1.5 * RADIUS
const HAND_FOLLOW = 0.35
let HAND_SPEED = 10 * SCALE
/**
 * Particles of another radius, on the page of the T-shirt, before the simulation is built again:
 * the sizes that follow from it follow. What the panel set in meters, such as the hand's reach,
 * stays as it was set.
 */
function setRadius(radius: number) {
  RADIUS = radius
  DIAMETER = 2 * RADIUS
  SCALE = RADIUS / 0.1
  CELL = DIAMETER
  MARGIN = 0.05 * SCALE
  PICK = 1.5 * RADIUS
  HAND_SPEED = 10 * SCALE
}
// One color per cloth, where there are several.
const CLOTH_COLORS = [
  0x4ea3ff, 0xf2a93b, 0xd1495b, 0x3fb68b, 0x9b6bd6, 0xe8d44d, 0xe5739a, 0x5fc4d6,
].map((hex) => new Color(hex))
// The net is orange, and green on the page of the trial of its surface, to tell the two pages apart.
const NET_COLOR = CLOTH_COLORS[document.body.dataset.surface !== undefined ? 3 : 1]
const ROPE = 30 // particles in a rope: 5.8 m
// The most groups of springs that share no particle: 2 along a rope, 12 in a cloth with
// diagonals and bend links. A cloth made from a model has as many as its springs need: 20 for the
// T-shirt.
const MAX_SPRING_GROUPS = MESH ? 32 : 12
// Passes over the springs in a substep, at the start: 4 on a page with cloths, 3 with ropes. The
// panel changes it.
const SPRING_ROUNDS = CLOTH ? 4 : 3
const MAX_SPRING_ROUNDS = 10
const IN_ORDER = new URLSearchParams(location.search).get('sorted') !== 'off' || MIXED
const MAX_SIZES = 4 // the largest radius over the smallest, at most (decision 035)
const MAX_TILT = 30 // degrees, around X and around Z, on the page that tilts the box
const TILT_SPEED = 20 // degrees per second: the floor's far corner, 17 m away, then moves 9.9 cm per step, just under a radius. A wider box turns slower, to keep that
const GAP = 0.01 // between particles at the start, in meters
const LAYERS = 28 // at most, at the start: about 5.9 m, well inside the grid's 9 m
const BALL_RADIUS = 2 // meters, at the start: the panel changes it
// data-ball-height="4" on a page's <body>: the ball's center is that many meters above the floor,
// and the whole ball is drawn. 0, on the other pages: its center is on the floor.
const BALL_HEIGHT = Number(document.body.dataset.ballHeight) || 0
const BALL_FOLLOW = 0.2 // the share of the way to the pointer the ball covers at each step
const BALL_SPEED = 30 // m/s: the fastest the ball moves, however far the pointer jumps
const BALL_GROWTH = 8 // m/s: how fast its radius grows or shrinks
const BALL_MARGIN = 8 // meters: how far beyond the walls the ball may go, more than its widest radius
const MAX_STEPS_PER_FRAME = 2
const MAX_SUBSTEPS = 8
const SAMPLE_EVERY = 30 // frames between two readings of the GPU's numbers
const FORCE_PLUS = { alpha: 0.5, levels: 1.5, substeps: 2 } // decisions 015, 028 and 029
// On a page with cloths, 3 substeps at least: with 2, a cloth that falls on itself from a few
// meters passes through itself (docs/topics/self-collision-middles.mjs, part 9).
// The trials of a fold and of a pile (?fold=, ?drop=) measure with fewer.
const MIN_SUBSTEPS = CLOTH && !FOLD && !DROP ? 3 : 1
// The choices of the masses menu: the lightest and the heaviest, in kg. Only their ratio changes
// what the solver does: gravity pulls every mass alike, and a contact shares by w_i / (w_i + w_j).
const MASSES: Record<string, readonly [number, number]> = {
  '1 kg': [1, 1],
  '1 to 10 kg': [1, 10],
  '1 to 100 kg': [1, 100],
}

// The floor and four walls, as in contact-cost: the normal in xyz, the offset in w. `half` is half
// the side of the floor, in meters. With no gravity nothing keeps the particles down, and the box
// has a ceiling too, `height` meters up.
const planesOf = (half: number, height: number) => [
  ...(WELL ? [] : [[0, 1, 0, 0]]),
  ...(OPEN
    ? []
    : [
        [1, 0, 0, -half],
        [-1, 0, 0, -half],
        [0, 0, 1, -half],
        [0, 0, -1, -half],
      ]),
  ...(gravity === 0 ? [[0, -1, 0, -height]] : []),
]

/** How many particles on a side of the block they start in: see `cube`. */
const blockSide = (count: number) =>
  Math.max(Math.ceil(Math.cbrt(count)), Math.ceil(Math.sqrt(count / LAYERS)))

/**
 * Half the side of the floor for this many particles, in meters, never less than the page asks
 * (SMALLEST_HALF). With the usual 12 m, the box stays the same up to about 230 000: beyond,
 * the block they start in would not leave room around it, 364 000 would not fit at all, and the
 * box grows to stay ROOM times as wide as the block. A million start 39.7 m wide, in a box of 50 m.
 */
const halfFor = (count: number) =>
  TWO
    ? SMALLEST_HALF // the mix of two sizes starts as a column: see twoSizes
    : ROPES
      ? Math.max(SMALLEST_HALF, Math.ceil((ropeSide(count) * ROPE_GAP) / 2 + 4))
      : CLOTH
        ? Math.max(SMALLEST_HALF, Math.ceil(clothReach(count)[0] + 2 * SCALE))
        : Math.max(SMALLEST_HALF, Math.ceil(((blockSide(count) * (DIAMETER + GAP)) / 2) * ROOM))

/** Repeats the same numbers at every run, so every restart starts from the same cube. */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A cube of particles in the middle of the box, 1 cm apart, each moved by up to 5 mm so that the
 * columns do not stand balanced on each other. Beyond LAYERS layers, 21 952 particles, the block
 * grows wider instead of taller. Masses between the two of `masses`, even on a log
 * scale: from 1 to 100 kg, as many between 1 and 10 kg as between 10 and 100. x, y, z and 1 / mass
 * for each particle.
 */
function cube(count: number, masses: readonly [number, number]): Float32Array {
  const [lightest, heaviest] = masses
  const side = blockSide(count)
  const spacing = DIAMETER + GAP
  const corner = (-(side - 1) * spacing) / 2
  const next = random(1)
  const jitter = () => (next() - 0.5) * 0.01
  const data = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const x = i % side
    const z = Math.floor(i / side) % side
    const y = Math.floor(i / (side * side))
    data.set(
      [
        corner + x * spacing + jitter(),
        RADIUS + GAP + y * spacing + jitter(),
        corner + z * spacing + jitter(),
        1 / (lightest * (heaviest / lightest) ** next()),
      ],
      i * 4,
    )
  }
  return data
}

/**
 * A radius for each particle, in meters: any between the largest, RADIUS, and RADIUS / ratio, all
 * as likely. The same at every run.
 */
function radiiOf(count: number, ratio: number): Float32Array {
  const next = random(2)
  return Float32Array.from({ length: count }, () => RADIUS / (1 + (ratio - 1) * next()))
}

/**
 * A spring: the names of its two ends, its group, its rest length in meters, and whether it is a
 * bend link, which has a softness of its own.
 */
type Link = [a: number, b: number, group: number, rest: number, bend?: boolean]
const ROPE_GAP = 0.5 // meters between two ropes
const ROPE_TOP = 8 // meters: the height the ropes hang from
/** How many ropes on a side of the square they hang in. */
const ropeSide = (count: number) => Math.ceil(Math.sqrt(Math.ceil(count / ROPE)))
/**
 * Ropes of ROPE particles, one diameter apart, hanging from a square of points ROPE_TOP high. They
 * start straight and leaning 30 degrees, so that they swing when let go. Where each particle
 * starts, which ones are held, the first of each rope, and the springs: the names of the two ends
 * and the group, 0 or 1. Along a rope the links alternate, so no two of a group share a particle.
 */
function ropes(count: number) {
  const side = ropeSide(count)
  const at = new Float32Array(count * 3)
  const held: number[] = []
  const links: Link[] = []
  const lean = [Math.sin(Math.PI / 6) * DIAMETER, -Math.cos(Math.PI / 6) * DIAMETER]
  for (let i = 0; i < count; i++) {
    const rope = Math.floor(i / ROPE)
    const along = i % ROPE
    at.set(
      [
        ((rope % side) - (side - 1) / 2) * ROPE_GAP + along * lean[0],
        ROPE_TOP + along * lean[1],
        (Math.floor(rope / side) - (side - 1) / 2) * ROPE_GAP,
      ],
      i * 3,
    )
    if (along === 0) held.push(i)
    else links.push([i - 1, i, along % 2, DIAMETER])
  }
  return { at, held, links }
}

/**
 * A cloth is twice as wide as it is tall, whatever its size: with r rows it has 2 r columns. How
 * many rows the largest such cloth of at most `count` particles has.
 */
const clothRows = (count: number) => Math.max(Math.floor(Math.sqrt(count / 2)), 1)
/** How high a cloth hangs from, in meters: its bottom edge 1.5 m above the floor, where the ball reaches it. */
const clothTop = (rows: number) => 1.5 + rows * DIAMETER
const clothColumns = (count: number) => 2 * clothRows(count)

/**
 * One cloth: `columns` by `rows` particles, named row after row from `first` on, so that the
 * particle in column a of row b is first + a + b × columns. Where each one starts, in meters, and
 * whether it is held.
 */
interface Patch {
  first: number
  columns: number
  rows: number
  at: (a: number, b: number) => Vec3
  held: (a: number, b: number) => boolean
  /** Meters between two neighbours, and their radius, when not those of the page: a finer net. */
  pitch?: number
}

/**
 * The cloths of a page, for about `count` particles, one diameter between neighbours.
 *
 * "cloth": one, twice as wide as tall, as large as `count` allows, hanging by its top row. It
 * starts flat and leaning 20 degrees, so that it swings when let go.
 *
 * The other pages have as many cloths of PATCH_COLUMNS by PATCH_ROWS as `count` holds, one at
 * least, placed the same way at every run. "curtains": hanging by their top rows in lines across
 * the box, each turned a little and leaning 8 degrees to one side or the other. "pile": flat and
 * almost level, one above the other, each turned and moved its own way, to fall into a heap; the
 * larger they are, the further apart they start, so that two tilted ones do not cross.
 * "float": upright, side by side from front to back, each bent into a wave of its own, for a page
 * with no gravity.
 */
function patchesOf(asked: number): Patch[] {
  // A model's cloth is one patch of a single row, so that its particles are named as its vertices.
  // Its springs follow the model's edges, not the rows: see `cloth`.
  if (MESH && MODEL) {
    const { cloth, pose } = MODEL
    const point = new Vector3()
    return [
      {
        first: 0,
        columns: cloth.positions.length / 3,
        rows: 1,
        at: (a) =>
          point
            .fromArray(cloth.positions, 3 * a)
            .applyMatrix4(pose)
            .toArray(),
        held: () => false,
      },
    ]
  }
  const count = FOR_CLOTHS || asked // with loose particles, the cloths never change
  if (SPRINGS === 'cloth' || !PATCH_COLUMNS || !PATCH_ROWS) {
    const rows = clothRows(count)
    const columns = clothColumns(count)
    const lean = [-Math.cos(Math.PI / 9) * DIAMETER, Math.sin(Math.PI / 9) * DIAMETER]
    const top = clothTop(rows)
    return [
      {
        first: 0,
        columns,
        rows,
        at: (a, b) => [(a - (columns - 1) / 2) * DIAMETER, top + b * lean[0], b * lean[1]],
        held: (_, b) => b === 0,
      },
    ]
  }
  const columns = NET ? NET_SIDE(PATCH_COLUMNS) : PATCH_COLUMNS
  const rows = NET ? NET_SIDE(PATCH_ROWS) : PATCH_ROWS
  const each = columns * rows
  if (NET)
    return [
      {
        first: 0,
        columns,
        rows,
        at: (a, b) => [
          (a - (columns - 1) / 2) * netPitch(),
          NET_HEIGHT,
          (b - (rows - 1) / 2) * netPitch(),
        ],
        // two particles each way at every corner
        held: (a, b) => Math.min(a, columns - 1 - a) < 2 && Math.min(b, rows - 1 - b) < 2,
      },
    ]
  const cloths = Math.max(Math.floor((count - catchSide() ** 2 - PROPS.length) / each), 1)
  const next = random(3)
  const inLine = Math.ceil(Math.sqrt(cloths)) // curtains in a line
  const lineCount = Math.ceil(cloths / inLine)
  const free = Array.from({ length: cloths }, (_, k): Patch => {
    // A cloth is made flat, x across it and y or z along it, then turned around the vertical by
    // `yaw` and moved to `center`.
    let yaw = 0
    let center: Vec3 = [0, 0, 0]
    let flat: (across: number, b: number) => Vec3
    if (SPRINGS === 'curtains') {
      const line = Math.floor(k / inLine)
      const lean = (k % 2 ? 1 : -1) * (Math.PI / 22.5)
      yaw = (next() - 0.5) * (Math.PI / 3.6)
      center = [
        ((k % inLine) - (inLine - 1) / 2 + (line % 2 ? 0.25 : -0.25)) * (columns * DIAMETER + 1.5),
        clothTop(rows),
        (line - (lineCount - 1) / 2) * 6,
      ]
      flat = (across, b) => [across, -b * DIAMETER * Math.cos(lean), b * DIAMETER * Math.sin(lean)]
    } else if (SPRINGS === 'pile') {
      // upright and tipped by FOLD degrees, for the trial of a fold; or almost level
      const lean = MathUtils.degToRad(FOLD)
      const tilt = FOLD ? Math.PI / 2 - lean : DROP ? 0 : (next() - 0.5) * (Math.PI / 7.5)
      yaw = FOLD ? 0 : DROP ? 0.65 * k : next() * 2 * Math.PI
      const aside = 0.05 * Math.sin(1.7 * k) // of ?drop=: a little to the side, each its own way
      const wide = rows * DIAMETER
      const apart = 0.2 + 2 * (wide / 2) * Math.sin(Math.PI / 15)
      center = FOLD
        ? [k * 2 * wide, RADIUS + 0.02 + ((rows - 1) / 2) * DIAMETER * Math.cos(lean), 0]
        : DROP
          ? [aside, 0.75 + DROP * k, -aside]
          : [
              (next() - 0.5) * 0.8 * wide,
              (CATCH ? NET_HEIGHT : 0) + apart * (k + 1),
              (next() - 0.5) * 0.8 * wide,
            ]
      flat = (across, b) => {
        const along = (b - (rows - 1) / 2) * DIAMETER
        return [across, along * Math.sin(tilt), along * Math.cos(tilt)]
      }
    } else {
      // Not flat: bent into a wave, across for one cloth and down for the next. The wave is drawn
      // one diameter at a time along a line that turns left and right, so the particles along it
      // are still a diameter apart, and those of the other direction too, since the cloth is
      // bent one way only, as a sheet of paper can be. No spring starts stretched.
      const down = k % 2 === 1
      const steps = down ? rows : columns
      const swing = 0.4 + 0.3 * next() // radians: the most the line turns
      const waves = 1 + next()
      const phase = next() * 2 * Math.PI
      const line: [along: number, out: number][] = []
      let [along, out] = [0, 0]
      for (let i = 0; i < steps; i++) {
        line.push([along, out])
        const turn = swing * Math.sin((2 * Math.PI * waves * i) / steps + phase)
        along += DIAMETER * Math.cos(turn)
        out += DIAMETER * Math.sin(turn)
      }
      const middle = line.reduce((sum, [, o]) => sum + o, 0) / steps
      const width = line[steps - 1][0]
      center = [0, 2 + rows * DIAMETER, (k - (cloths - 1) / 2) * 4]
      flat = (across, b) => {
        const a = Math.round(across / DIAMETER + (columns - 1) / 2)
        const [l, o] = line[down ? b : a]
        return down ? [across, -l, o - middle] : [l - width / 2, -b * DIAMETER, o - middle]
      }
    }
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
    return {
      first: k * each,
      columns,
      rows,
      at: (a, b) => {
        const [x, y, z] = flat((a - (columns - 1) / 2) * DIAMETER, b)
        return [center[0] + x * cos + z * sin, center[1] + y, center[2] - x * sin + z * cos]
      },
      held: (_, b) => SPRINGS === 'curtains' && b === 0,
    }
  })
  if (!CATCH) return free
  const side = catchSide()
  const pitch = netPitch()
  return [
    ...free,
    {
      first: cloths * each,
      columns: side,
      rows: side,
      pitch,
      at: (a, b) => [(a - (side - 1) / 2) * pitch, NET_HEIGHT, (b - (side - 1) / 2) * pitch],
      // at every corner, as much of the net as two large particles each way
      held: (a, b) => Math.min(a, side - 1 - a) < 2 * FINE && Math.min(b, side - 1 - b) < 2 * FINE,
    },
  ]
}
/**
 * How many particles the cloths have: a little fewer than asked, so that each one is whole. With a
 * net, all those asked for: the ones the net does not take are loose.
 */
const clothFit = (count: number) => {
  const fit = patchesOf(count).reduce((sum, patch) => sum + patch.columns * patch.rows, 0)
  // a finer net has more particles: the loose ones stay as many as with the net of the page
  if (NET) return fit + Math.max(count - PATCH_COLUMNS * PATCH_ROWS, 0)
  if (DROP) return fit + PROPS.length
  return LOOSE ? Math.max(count, fit) : fit
}
/** How far the cloths reach at the start, in meters: from the middle of the floor, and up. */
function clothReach(count: number): [across: number, up: number] {
  let across = 0
  let up = 0
  // a grid reaches farthest at its corners; a model's cloth, anywhere
  for (const { columns, rows, at } of patchesOf(count))
    for (const a of MESH ? Array.from({ length: columns }, (_, a) => a) : [0, columns - 1])
      for (const b of [0, rows - 1]) {
        const [x, y, z] = at(a, b)
        across = Math.max(across, Math.abs(x), Math.abs(z))
        up = Math.max(up, y)
      }
  return [across, up]
}
/**
 * How tall the box is for this many particles, in meters: taller than HEIGHT only for large
 * cloths. With no gravity, where the box has a ceiling, there is as much room above the cloths as
 * below.
 */
const heightFor = (count: number) =>
  CLOTH
    ? Math.max(HEIGHT, Math.ceil(clothReach(count)[1] + (gravity === 0 ? 2 : 1) * SCALE))
    : HEIGHT // a net's loose particles fit under HEIGHT: about 4 000 of them reach 2.5 m above it
/**
 * The cloths of `count` particles, as clothFit gives (patchesOf). Each particle is joined to its
 * neighbours along the two sides, 4 links per particle. With 8, also along the two diagonals,
 * which keep its squares from leaning into diamonds (shear). With 12, also to the particle two
 * places further along each side: when the cloth folds between them they come closer, and the link
 * pushes them back (bend, chapter 066). The groups: links along a row that start at an even
 * column, at an odd one, the same down the columns and for each diagonal; a bend link from column
 * a is in one group when a / 2, rounded down, is even, in another when it is odd. No two of a
 * group share a particle, so a group can run in one dispatch: two cloths share none either, and
 * use the same groups.
 */
function cloth(count: number, linksEach: number) {
  const patches = patchesOf(count)
  const at = new Float32Array(count * 3)
  const held: number[] = []
  const links: Link[] = []
  // A model's cloth has its springs from the converter, those against folding only with 12 links.
  if (MESH && MODEL) {
    for (let i = 0; i < count; i++) at.set(patches[0].at(i, 0), i * 3)
    links.push(...MODEL.cloth.links.filter((link) => linksEach >= 12 || !link[4]))
    return { at, held, links, patches }
  }
  for (const patch of patches) {
    const { first, columns, rows } = patch
    // between two neighbours of a cloth, at rest
    const apart = patch.pitch ?? (NET ? netPitch() : DIAMETER)
    const name = (a: number, b: number) => first + a + b * columns
    for (let b = 0; b < rows; b++)
      for (let a = 0; a < columns; a++) {
        const i = name(a, b)
        at.set(patch.at(a, b), i * 3)
        if (patch.held(a, b)) held.push(i)
        const right = a + 1 < columns
        const below = b + 1 < rows
        if (right) links.push([i, i + 1, a % 2, apart])
        if (below) links.push([i, name(a, b + 1), 2 + (b % 2), apart])
        if (linksEach >= 12) {
          if (a + 2 < columns) links.push([i, i + 2, 8 + (Math.floor(a / 2) % 2), 2 * apart, true])
          if (b + 2 < rows)
            links.push([i, name(a, b + 2), 10 + (Math.floor(b / 2) % 2), 2 * apart, true])
        }
        if (linksEach < 8 || !right || !below) continue
        links.push([i, name(a + 1, b + 1), 4 + (a % 2), apart * Math.SQRT2])
        links.push([i + 1, name(a, b + 1), 6 + (a % 2), apart * Math.SQRT2])
      }
  }
  // The particles the cloths do not take are loose. With a net they start as a block above its
  // middle, half as wide as it is; on the other pages as a block 6 particles tall on the floor.
  const taken = patches.reduce((sum, patch) => sum + patch.columns * patch.rows, 0)
  const pitch = DIAMETER + GAP
  const side = NET
    ? Math.max(Math.floor((NET_SIDE(PATCH_COLUMNS) * netPitch()) / 2 / pitch), 1)
    : Math.max(Math.ceil(Math.sqrt((count - taken) / 6)), 1)
  const bottom = NET ? NET_HEIGHT + 0.5 : RADIUS + GAP
  const next = random(4)
  const jitter = () => (next() - 0.5) * 0.01 // or they would stand in columns
  for (let i = taken; i < count; i++) {
    const k = i - taken
    // the ball and the cube of ?drop=, which never move
    if (k < PROPS.length) {
      at.set(PROPS[k], i * 3)
      held.push(i)
      continue
    }
    at.set(
      [
        ((k % side) - (side - 1) / 2) * pitch + jitter(),
        bottom + Math.floor(k / (side * side)) * pitch,
        ((Math.floor(k / side) % side) - (side - 1) / 2) * pitch + jitter(),
      ],
      i * 3,
    )
  }
  return { at, held, links, patches }
}

/**
 * ?two in the address, to measure: only the largest and the smallest size, about half of the
 * volume each, the hardest mix, where every large sphere sits on small ones. The particles start as
 * a column of places as wide as a large sphere, 80% of the floor wide: each place holds one large
 * sphere or a block of k × k × k small ones, as many as fit. Where each particle starts, and its
 * radius.
 */
function twoSizes(count: number, ratio: number, half: number) {
  const next = random(2)
  const place = DIAMETER + GAP
  const side = Math.max(Math.floor((1.6 * half) / place), 1)
  const k = Math.floor(ratio + 1e-9)
  const pitch = DIAMETER / k
  const at = new Float32Array(count * 3)
  const radii = new Float32Array(count)
  let n = 0
  for (let slot = 0; n < count; slot++) {
    const corner = [
      ((slot % side) - side / 2) * place,
      GAP + Math.floor(slot / (side * side)) * place,
      ((Math.floor(slot / side) % side) - side / 2) * place,
    ]
    const jitter = () => (next() - 0.5) * 0.002
    if (next() < 0.5) {
      at.set(
        corner.map((c) => c + RADIUS + jitter()),
        n * 3,
      )
      radii[n++] = RADIUS
      continue
    }
    for (let i = 0; i < k ** 3 && n < count; i++) {
      const cell = [i % k, Math.floor(i / (k * k)), Math.floor(i / k) % k]
      at.set(
        cell.map((m, axis) => corner[axis] + (m + 0.5) * pitch + jitter()),
        n * 3,
      )
      radii[n++] = RADIUS / ratio
    }
  }
  return { at, radii }
}

// ?hash= in the address, to measure: the hash of cells-table.wgsl, which keeps the cells of a row
// along x together, is replaced by another. ?hash=scattered: the one of Teschner and others, which
// scrambles all three coordinates (chapter 039).
// ?hash=zorder: the slot is the cell's number along the Z-order curve, which weaves the bits of
// x, y and z, so cells close in space along all three axes get slots close in memory. With slots
// that are a power of two, a cube of cells keeps that order and repeats through space.
// ?hash=blocks: the same curve inside blocks of 8 × 8 × 8 cells, and the blocks scattered.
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
/** The compute pipelines, made once: every restart uses them again. */
async function makePipelines(device: GPUDevice, hash: string) {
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
            tried(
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
    grab,
    normals,
    tethers,
  }
}
type Pipelines = Awaited<ReturnType<typeof makePipelines>>

/**
 * The safe limit, in m/s: one radius per substep with 1 or 2 substeps, 6 and 12 m/s (decision
 * 027), and three quarters of a radius from 3 substeps on, 13.5 m/s with 3 and 18 with 4
 * (decision 045).
 */
const SAFE_SHARE = 0.75
const safeSpeed = (substeps: number) =>
  ((substeps >= 3 ? SAFE_SHARE : 1) * RADIUS * substeps) / STEP
/** The limit of decision 019, as a share of the safe one: 9 m/s with 1 substep, 18 with 2. */
const DEFAULT_SHARE = 1.5

/** The grid of cells: where its first corner is, in meters, and how many cells along x, y, z. */
interface Grid {
  origin: Vec3
  size: Vec3
}
/**
 * How the cells keep their particles: one list of all the particles sorted by cell, the address
 * book of chapter 024, where a cell is never full. 'book': with a slot for every cell of the grid.
 * 'table': with the slots of a table, about two per particle, shared by all the cells of a space
 * with no border (spatial hashing).
 */
type Cells = 'book' | 'table'
/**
 * The grid of the level box, with cells of this width: 120 by 45 by 120 of them at 20 cm, in the
 * box of 24 m.
 */
const levelGrid = (cell: number, half: number, height = HEIGHT): Grid => ({
  origin: [-half, 0, -half],
  size: [2 * half, height, 2 * half].map((m) => Math.ceil(m / cell - 1e-6)) as Vec3,
})

/**
 * The grid never turns: its cells stay along the world's axes. So for a box that tilts, it must be
 * big enough to hold the box at every tilt, up to `most` degrees around X and around Z. The box
 * turns around the middle of its floor.
 */
function gridAround(most: number, cell: number, half: number): Grid {
  const low = new Vector3(
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  )
  const high = low.clone().negate()
  const corner = new Vector3()
  const turn = new Euler()
  for (let x = -most; x <= most; x += 5)
    for (let z = -most; z <= most; z += 5) {
      turn.set(MathUtils.degToRad(x), 0, MathUtils.degToRad(z))
      for (const sx of [-half, half])
        for (const y of [0, HEIGHT])
          for (const sz of [-half, half]) {
            corner.set(sx, y, sz).applyEuler(turn)
            low.min(corner)
            high.max(corner)
          }
    }
  const origin = low.toArray().map((v) => Math.floor(v / cell) * cell - cell) as Vec3
  const size = high.toArray().map((v, a) => Math.ceil((v - origin[a]) / cell) + 1) as Vec3
  return { origin, size }
}

/**
 * The particles on the GPU and how to encode one step of them.
 */
function makeSimulation(
  device: GPUDevice,
  kit: Pipelines,
  pointer: GPUBuffer,
  count: number,
  masses: readonly [number, number],
  grid: Grid,
  box: Matrix4,
  cells: Cells,
  margin: number,
  cell: number,
  slotsEach: number,
  inOrder: boolean,
  half: number,
  height: number,
  handPath: GPUBuffer,
  ratio = 1,
  linksEach = 8,
  meeting?: { pipeline: GPUComputePipeline; counting: GPUComputePipeline; crates: Crates },
) {
  // The cube stands on the floor of the box, wherever the box is turned.
  const start = cube(count, masses)
  // A gravity toward a point: the block of particles starts around it, not on a floor. And with
  // no particles asked for, the few there must be stand far below, one by one, and never move.
  if (WELL) {
    const high = WELL - (blockSide(count) * (DIAMETER + GAP)) / 2
    for (let i = 0; i < count; i++) {
      if (WELL_GRAINS) start[i * 4 + 1] += high
      else start.set([i * 3 * DIAMETER, -1000, 0, 0], i * 4)
    }
  }
  const two = TWO ? twoSizes(count, ratio, half) : undefined
  const clothed = CLOTH ? cloth(count, linksEach) : undefined
  const roped = ROPES ? ropes(count) : clothed
  const placed = two?.at ?? roped?.at
  if (placed) for (let i = 0; i < count; i++) start.set(placed.subarray(i * 3, i * 3 + 3), i * 4)
  for (const i of roped?.held ?? []) start[i * 4 + 3] = 0 // 1 / mass of 0: it never moves
  const point = new Vector3()
  for (let i = 0; i < count; i++) {
    point.fromArray(start, i * 4).applyMatrix4(box)
    start.set(point.toArray(), i * 4)
  }
  // On a page with sizes, `masses` are the densities, lightest and heaviest: a particle weighs its
  // density times its volume, the largest sphere of density 1 being 1 kg. One material is one
  // density for all, and the weight then follows the size alone.
  const sizes = MIXED ? (two?.radii ?? radiiOf(count, ratio)) : undefined
  // On the page with the net, the sizes and the materials of the panel are for the loose
  // particles only: the net is of one size, set by FINE, and of one material.
  // The same for the net that catches a pile: the last cloth of the page.
  if (sizes && (NET || CATCH))
    for (const { first, columns, rows, pitch } of clothed?.patches ?? []) {
      if (CATCH && pitch === undefined) continue
      sizes.fill(RADIUS / FINE, first, first + columns * rows)
      for (let i = first; i < first + columns * rows; i++)
        if (start[i * 4 + 3]) start[i * 4 + 3] = 1
    }
  if (sizes) for (let i = 0; i < count; i++) start[i * 4 + 3] /= (sizes[i] / RADIUS) ** 3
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
  const walls = planesOf(half, height)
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
      if (ROPES) data[i * 4 + 2] = Math.floor(i / ROPE) + 1
    })
    clothed?.patches.forEach(({ first, columns, rows }, k) => {
      for (let i = first; i < first + columns * rows; i++) data[i * 4 + 2] = k + 1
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
  floats.set([RADIUS, FORCE_PLUS.alpha, FORCE_PLUS.levels], 12)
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
    ...(DRIFT ? [drift] : []),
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
  const springs = roped && kit.springKit ? [...roped.links].sort((p, q) => p[2] - q[2]) : []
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
      `${groupCount} groups of springs, more than the ${MAX_SPRING_GROUPS} this page has room for`,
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
  const nets = clothed?.patches ?? []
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
  device.queue.writeBuffer(tetherValues, 0, new Float32Array([netPitch(), 0, 1]))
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
        ...(SURFACE ? [normals, surface] : []),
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
    new Float32Array(values, 4, 3).set([
      RADIUS,
      OPEN ? 1e6 : half,
      WELL ? -1e6 : OPEN ? 1e6 : height,
    ])
    device.queue.writeBuffer(grains, 0, values)
    meetingGroups = ends((left) =>
      group(meeting.pipeline, [
        grains,
        left,
        meeting.crates.crates,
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
        meeting.crates.crates,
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
    // how many particles a rope has: for who draws the ropes as solids
    ropeLength: ROPES ? ROPE : undefined,
    // a cloth's shape, in particles: for who draws it as a surface
    cloths: clothed?.patches.map(({ first, columns, rows }) => ({ first, columns, rows })),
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
    setBox(turn: Quaternion) {
      const normal = new Vector3()
      const data = walls.flatMap(([x, y, z, offset]) => [
        ...normal.set(x, y, z).applyQuaternion(turn).toArray(),
        offset,
      ])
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
      const table = nets.flatMap(({ first, columns, rows, pitch }) => [
        first,
        columns,
        rows,
        which === 'all' || NET || pitch !== undefined ? 1 : 0,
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
        device.queue.writeBuffer(grainsBuffer, 28, new Float32Array([GRAIN_FRICTION ?? mu]))
    },

    destroy() {
      for (const b of buffers) b.destroy()
    },
  }
}
type Simulation = ReturnType<typeof makeSimulation>
/** A clock with two entries per shader of a step, and the names of the shaders that wrote them. */
type Profile = { clock: GPUQuerySet; names: string[] }
// The most shaders a step runs: seventeen, the rounds, and the groups of springs in each of their
// rounds, in every substep.
const MAX_PASSES = (17 + MAX_ROUNDS + MAX_SPRING_GROUPS * MAX_SPRING_ROUNDS) * MAX_SUBSTEPS

async function start() {
  const adapter = await navigator.gpu?.requestAdapter()
  // Three ways to have no GPU, told apart: on a phone there is no console to look into.
  if (!adapter)
    throw new Error(
      !window.isSecureContext
        ? `no WebGPU here: a browser gives it only to pages on https or on localhost, and this one is on ${location.origin}`
        : !navigator.gpu
          ? 'no WebGPU here: this browser does not have it, or has it switched off'
          : 'no WebGPU here: the browser has it, but gave no adapter. Close its other pages that use the GPU, or restart it',
    )
  // The GPU clock, where there is one, to time a step.
  const hasClock = adapter.features.has('timestamp-query')
  const device = await adapter.requestDevice({
    requiredFeatures: hasClock ? ['timestamp-query'] : [],
  })
  // WebGPU reports a rejected command here, not with an exception: each one is shown once.
  const seen = new Set<string>()
  device.addEventListener('uncapturederror', (event) => {
    const message = (event as GPUUncapturedErrorEvent).error.message.split('\n')[0]
    if (!seen.has(message)) showError(message)
    seen.add(message)
  })
  const kit = await makePipelines(device, new URLSearchParams(location.search).get('hash') ?? '')
  // The crates, where the page has them, on the same device: they run their own steps, and leave
  // a grid where a particle finds those near it.
  const crates = CRATES
    ? await makeCrates(device, {
        count: CRATES,
        scene: () =>
          cratesScene(CRATES, {
            sceneName: address.get('cratesScene') ?? document.body.dataset.cratesScene,
            gap: Number(address.get('cratesGap') ?? document.body.dataset.cratesGap) || undefined,
            balls: BALLS,
            ...(WELL ? { sceneName: 'cloud', ballsFirst: WELL_SPHERES, center: WELL_CENTER } : {}),
          }),
        grain: 2 * RADIUS,
        softLanding: SOFT_LANDING,
        well: WELL ? WELL_CENTER : undefined,
        gravity: WELL ? gravity : undefined,
      })
    : undefined
  // For a test with no screen: with ?cratesCheck=600&report=<address>, after that many steps the
  // crates are read back and sent there as numbers, as the page of the crates does.
  let cratesStepped = 0
  const reportCrates = (steps: number, sim: Simulation) => {
    const after = Number(address.get('cratesCheck'))
    const report = address.get('report')
    if (!crates || !after || !report || cratesStepped >= after) return
    cratesStepped += steps
    if (cratesStepped < after) return
    const copy = device.createBuffer({
      size: crates.crates.size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    // and the particles, to see what holds each crate up
    const grainsCopy = device.createBuffer({
      size: sim.positionBuffer.size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(crates.crates, 0, copy, 0, copy.size)
    encoder.copyBufferToBuffer(sim.positionBuffer, 0, grainsCopy, 0, grainsCopy.size)
    device.queue.submit([encoder.finish()])
    Promise.all([copy.mapAsync(GPUMapMode.READ), grainsCopy.mapAsync(GPUMapMode.READ)])
      .then(() => {
        const points = new Float32Array(grainsCopy.getMappedRange())
        const grains: number[] = []
        for (let k = 0; k < points.length; k += 4)
          grains.push(
            ...[points[k], points[k + 1], points[k + 2]].map((v) => Math.round(v * 1000) / 1000),
          )
        const data = new Float32Array(copy.getMappedRange())
        const rows = []
        for (let i = 0; i < CRATES; i++) {
          const c = Array.from(data.subarray(i * CRATE_FLOATS, (i + 1) * CRATE_FLOATS))
          rows.push({
            position: c.slice(0, 3),
            mass: c[3],
            turn: c.slice(4, 8),
            velocity: c.slice(8, 11),
            spin: c.slice(12, 15),
            half: c.slice(16, 19),
            asleep: c[19],
          })
        }
        return fetch(report, {
          method: 'POST',
          body: JSON.stringify({
            steps: cratesStepped,
            radius: RADIUS,
            rows,
            grains,
            ball: [ball.x, BALL_HEIGHT, ball.z, ball.radius],
          }),
        })
      })
      .catch(showError)
  }
  // For a test with no screen: with ?watch=20&report=<address>, every 20 steps the particles are
  // read back and a line about them is sent there: how many are not numbers, the box they are
  // in, and how many share the fullest cell of 20 cm.
  let watched = 0
  let watching = false
  let lastPlaces: Float32Array | undefined
  const watchParticles = (sim: Simulation, steps: number) => {
    const every = Number(address.get('watch'))
    const report = address.get('report')
    if (!every || !report) return
    watched += steps
    if (watching || watched % every >= steps) return
    watching = true
    const at = watched
    const source = sim.positionBuffer
    const copy = device.createBuffer({
      size: source.size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const cratesCopy = device.createBuffer({
      size: crates?.crates.size ?? 4,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const speedsCopy = device.createBuffer({
      size: sim.velocityBuffer.size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(source, 0, copy, 0, copy.size)
    encoder.copyBufferToBuffer(sim.velocityBuffer, 0, speedsCopy, 0, speedsCopy.size)
    if (crates) encoder.copyBufferToBuffer(crates.crates, 0, cratesCopy, 0, cratesCopy.size)
    device.queue.submit([encoder.finish()])
    Promise.all([
      copy.mapAsync(GPUMapMode.READ),
      cratesCopy.mapAsync(GPUMapMode.READ),
      speedsCopy.mapAsync(GPUMapMode.READ),
    ])
      .then(() => {
        // how fast the particles are: the middle one, 9 in 10, 99 in 100, the fastest, in cm/s
        const moving = new Float32Array(speedsCopy.getMappedRange())
        const speeds: number[] = []
        for (let i = 0; i < moving.length; i += 4)
          speeds.push(Math.hypot(moving[i], moving[i + 1], moving[i + 2]))
        speeds.sort((a, b) => a - b)
        const share = (part: number) =>
          (speeds[Math.min(speeds.length - 1, Math.floor(part * speeds.length))] * 100).toFixed(1)
        let speedLine = `speeds cm/s: half under ${share(0.5)}, 90% under ${share(0.9)}, 99% under ${share(0.99)}, fastest ${share(1)}`
        // The same by height, in thirds of the pile: 9 particles in 10 are slower than this.
        const data = new Float32Array(copy.getMappedRange())
        const places = data
        let top = 0
        for (let i = 1; i < places.length; i += 4) top = Math.max(top, places[i])
        let heights = 0
        for (let i = 1; i < places.length; i += 4) heights += places[i]
        speedLine += `; mean height ${((heights / places.length) * 4).toFixed(3)} m`
        const bands: number[][] = [[], [], []]
        for (let i = 0; i < places.length; i += 4)
          bands[Math.max(0, Math.min(2, Math.floor((places[i + 1] / (top || 1)) * 3)))].push(
            Math.hypot(moving[i], moving[i + 1], moving[i + 2]),
          )
        speedLine += `; 90% under, by height from the floor up: ${bands
          .map((band) => {
            band.sort((a, b) => a - b)
            return `${((band[Math.floor(0.9 * band.length)] ?? 0) * 100).toFixed(1)} (${band.length})`
          })
          .join(', ')}`
        // With ?sorted=off a row is always the same particle: how far each went since the last
        // look, in a straight line, whatever it did in between. In cm.
        if (!IN_ORDER) {
          if (lastPlaces && lastPlaces.length === places.length) {
            const gone: number[] = []
            let fell = 0 // the sum of how far down each went
            let aside = 0 // and of how far to the side
            for (let i = 0; i < places.length; i += 4) {
              fell += lastPlaces[i + 1] - places[i + 1]
              aside += Math.hypot(places[i] - lastPlaces[i], places[i + 2] - lastPlaces[i + 2])
            }
            for (let i = 0; i < places.length; i += 4)
              gone.push(
                Math.hypot(
                  places[i] - lastPlaces[i],
                  places[i + 1] - lastPlaces[i + 1],
                  places[i + 2] - lastPlaces[i + 2],
                ),
              )
            gone.sort((a, b) => a - b)
            const part = (q: number) =>
              (gone[Math.min(gone.length - 1, Math.floor(q * gone.length))] * 100).toFixed(2)
            speedLine += `; gone in ${every} steps, cm: half under ${part(0.5)}, 90% under ${part(0.9)}, 99% under ${part(0.99)}, farthest ${part(1)}; on average down ${((fell / gone.length) * 100).toFixed(2)}, aside ${((aside / gone.length) * 100).toFixed(2)}`
          }
          lastPlaces = places.slice()
        }
        speedsCopy.destroy()
        // the crates: how many are not numbers, how far the farthest is, how fast the fastest
        const boxes = new Float32Array(cratesCopy.getMappedRange())
        let badCrates = 0
        let farthest = 0
        let fastest = 0
        let spinning = 0
        for (let i = 0; i + CRATE_FLOATS <= boxes.length; i += CRATE_FLOATS) {
          const c = Array.from(boxes.subarray(i, i + CRATE_FLOATS))
          if (!c.every(Number.isFinite)) {
            badCrates++
            continue
          }
          farthest = Math.max(farthest, Math.hypot(c[0], c[1], c[2]))
          fastest = Math.max(fastest, Math.hypot(c[8], c[9], c[10]))
          spinning = Math.max(spinning, Math.hypot(c[12], c[13], c[14]))
        }
        let bad = 0
        const low = [Infinity, Infinity, Infinity]
        const high = [-Infinity, -Infinity, -Infinity]
        const cells = new Map<string, number>()
        for (let i = 0; i < data.length; i += 4) {
          const p = [data[i], data[i + 1], data[i + 2]]
          if (!p.every(Number.isFinite)) {
            bad++
            continue
          }
          p.forEach((v, k) => {
            low[k] = Math.min(low[k], v)
            high[k] = Math.max(high[k], v)
          })
          const key = p.map((v) => Math.floor(v / 0.2)).join(',')
          cells.set(key, (cells.get(key) ?? 0) + 1)
        }
        const fullest = Math.max(...cells.values())
        const line = `step ${at}: particles not numbers ${bad}, from ${low.map((v) => v.toFixed(1))} to ${high.map((v) => v.toFixed(1))}, fullest cell ${fullest} | ${speedLine} | crates not numbers ${badCrates}, farthest ${farthest.toFixed(1)} m, fastest ${fastest.toFixed(1)} m/s, spin ${spinning.toFixed(0)} rad/s`
        copy.destroy()
        cratesCopy.destroy()
        watching = false
        return fetch(report, { method: 'POST', body: line })
      })
      .catch((error) => {
        watching = false
        fetch(report, { method: 'POST', body: `watch failed: ${error}` }).catch(() => {})
      })
  }
  let meetCode = grainsCode
  if (MEET.includes('radii') && MIXED)
    meetCode = meetCode.replace('const OWN_RADIUS = false;', 'const OWN_RADIUS = true;')
  const meeting = crates
    ? {
        crates,
        pipeline: await device.createComputePipelineAsync({
          layout: 'auto',
          compute: { module: device.createShaderModule({ code: meetCode }), entryPoint: 'main' },
        }),
        counting: await device.createComputePipelineAsync({
          layout: 'auto',
          compute: { module: device.createShaderModule({ code: meetCode }), entryPoint: 'count' },
        }),
      }
    : undefined

  // three.js times its own drawing on the GPU clock too, for the "GPU draw" of the panel.
  const renderer = new WebGPURenderer({ device, antialias: true, trackTimestamp: hasClock })
  await renderer.init()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  document.body.append(renderer.domElement)

  const scene = new Scene()
  scene.background = new Color(0xe9e9e9)
  // Light for the ball only, when it is not lit by the stage: the particles shade themselves
  // (debug/particles.ts), from the same direction.
  scene.add(new HemisphereLight(0xffffff, 0x777788, 2))
  const sun = new DirectionalLight(0xffffff, 2)
  sun.position.copy(SUN.value)
  scene.add(sun)
  // The shadows (debug/shadows.ts, decision 030). ?shadowmap=4096 in the address sets the side of
  // the shadow map, ?soft=3 the width of the soft edge, both in texels.
  const asks = new URLSearchParams(location.search)
  const stage = new ShadowStage(renderer, scene, {
    size: MathUtils.clamp(
      Math.round(Number(asks.get('shadowmap'))) || 2048,
      256,
      device.limits.maxTextureDimension2D,
    ),
    softness: asks.has('soft') ? Number(asks.get('soft')) || 0 : undefined,
  })
  // The floor, with a line every meter, 5 cells of the grid, and the box the grid fills.
  // They and the ball sit in one group, the box. The tilted-box page turns the group, and the
  // floor and the walls of the simulation with it. The particles are not in the group: they live in
  // the world, where the grid of cells stays still and gravity points down.
  const world = new Group()
  scene.add(world)
  const camera = new PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1 * SCALE, 200)
  // A smaller box is still as tall, and the block the particles start in is tall too: the camera
  // comes closer by less than the floor shrinks. data-camera="1 1 1.5" on a page's <body>: where
  // it starts, in meters.
  const askedCamera = (document.body.dataset.camera ?? '').split(' ').map(Number)
  if (askedCamera.length === 3 && askedCamera.every(Number.isFinite))
    camera.position.fromArray(askedCamera)
  else camera.position.set(17, 14, 23).multiplyScalar(Math.sqrt(SMALLEST_HALF / HALF))
  // The box is as wide as the particles need (halfFor): its lines are drawn again when it changes,
  // and the camera moves back or forth by as much, to keep the whole box in view.
  let half = 0
  let height = HEIGHT // of the box, in meters: taller for a large cloth
  const lines: (GridHelper | LineSegments)[] = []
  // A floor to take the shadows, of the color of the background. Only the stage draws it: without
  // it the floor is the grid's lines alone, as before. Lines drawn the usual way come after the
  // light and take no shadow, so with the stage the floor paints the same grid itself, a line
  // every meter, and the lines of the GridHelper are hidden (floorLines).
  const floorSide = uniform(1) // meters
  const floorGrid = Fn(() => {
    // Where this pixel is on the floor, in meters from its center, and how far from the nearest
    // line, in pixels: fwidth says how many meters one pixel covers here, as in GLSL.
    const at = positionLocal.xy.mul(floorSide)
    const pixel = fwidth(at)
    const toLine = abs(fract(at.sub(0.5)).sub(0.5)).div(pixel)
    const toAxis = abs(at).div(pixel)
    const line = saturate(float(1).sub(min(toLine.x, toLine.y)))
    const axis = saturate(float(1).sub(min(toAxis.x, toAxis.y)))
    const ground = uniform(scene.background as Color)
    return mix(mix(ground, uniform(new Color(0xd4d4d4)), line), uniform(new Color(0xbcbcbc)), axis)
  })()
  // Two materials: lit by the stage's last pass, or by itself when all is drawn straight to the
  // screen (redraw).
  const floorDeferred = stage.matte(floorGrid)
  const floorForward = stage.lit(floorGrid)
  const floor = new Mesh(new PlaneGeometry(1, 1), floorDeferred)
  let floorLines = false // whether the floor is drawn, with its own lines
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.005
  floor.layers.set(SURFACES)
  world.add(floor)
  floor.visible = !WELL // a gravity toward a point has no floor
  function fitBox(next: number, tall = HEIGHT) {
    if (next === half && tall === height) return
    height = tall
    floor.scale.set(2 * next, 2 * next, 1)
    floorSide.value = 2 * next
    // The light covers a ball around the box, at any tilt: the box turns around its floor's center.
    stage.fit(new Vector3(), Math.hypot(next, next, height))
    for (const line of lines.splice(0)) {
      world.remove(line)
      line.geometry.dispose()
    }
    const box = new LineSegments(
      new EdgesGeometry(new BoxGeometry(2 * next, height, 2 * next)),
      new LineBasicMaterial({ color: 0x9a9a9a }),
    )
    box.position.y = height / 2
    lines.push(new GridHelper(2 * next, 2 * next, 0xbcbcbc, 0xd4d4d4), box)
    lines[0].visible = !floorLines && !WELL
    box.visible = !OPEN
    world.add(...lines)
    if (half) camera.position.multiplyScalar(next / half)
    camera.far = (200 * next) / HALF
    camera.updateProjectionMatrix()
    half = next
  }
  fitBox(SMALLEST_HALF)
  const orbit = new OrbitControls(camera, renderer.domElement)
  // data-target="6" on a page's <body>: the camera looks at a point that high, for what hangs.
  orbit.target.set(0, WELL || Number(document.body.dataset.target) || 0.5, 0)
  if (WELL) camera.position.set(0, WELL + 4, 24)
  orbit.enableDamping = true
  orbit.dampingFactor = 0.08
  // On a phone one finger pushes the particles, so the camera turns with two.
  orbit.touches = { ONE: null, TWO: TOUCH.DOLLY_ROTATE }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  // ---- the pointer ---------------------------------------------------------------------------------
  // The Pointer struct of round-push.wgsl: the center of the ball, then its radius. The ball moves
  // at every substep, not once per step: moved all at once, it would cover a step's way in the
  // first substep, and push particles as many times faster. So JavaScript writes where it is at
  // every substep of the frame in `ballPath`, and the GPU copies each one in before its substep.
  const pointerBuffer = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const ballPath = device.createBuffer({
    size: MAX_STEPS_PER_FRAME * MAX_SUBSTEPS * 16,
    usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  })
  const pathData = new Float32Array(MAX_STEPS_PER_FRAME * MAX_SUBSTEPS * 4)
  const canvas = renderer.domElement
  const screen = new Vector2() // the pointer from -1 to 1, as the camera sees the canvas
  let pointing = false
  let fingers = 0
  const aim = (event: PointerEvent) => {
    const r = canvas.getBoundingClientRect()
    screen.set(
      ((event.clientX - r.left) / r.width) * 2 - 1,
      -((event.clientY - r.top) / r.height) * 2 + 1,
    )
  }
  // A mouse pushes while it hovers with no button down: dragging turns the camera. A finger pushes
  // while it is the only one on the screen.
  canvas.addEventListener('pointerdown', (event) => {
    aim(event)
    if (event.pointerType === 'mouse') pointing = false
    else pointing = ++fingers === 1
  })
  canvas.addEventListener('pointermove', (event) => {
    aim(event)
    pointing = event.pointerType === 'mouse' ? event.buttons === 0 : fingers === 1
  })
  const lift = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') pointing = event.type === 'pointerup'
    else {
      fingers = Math.max(fingers - 1, 0)
      pointing = false
    }
  }
  canvas.addEventListener('pointerup', lift)
  canvas.addEventListener('pointercancel', lift)
  canvas.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') pointing = false
  })

  // The ball has its center on the floor, y = 0, at the point of the floor behind the pointer: so
  // on the screen the pointer is on the ball's center, however deep the heap is. Aimed at the
  // surface of the heap instead, with the center on the floor under it, the ball looked off to
  // one side, by more the deeper the heap. It does not jump to the pointer: in each step it
  // covers BALL_FOLLOW of the way there, a lerp, at BALL_SPEED at most, and it grows from nothing at
  // BALL_GROWTH, so it pushes particles instead of throwing them. Only a ball that has shrunk to
  // nothing comes back straight under the pointer. Only its upper half is drawn: the floor is made
  // of lines, and the lower half would show through it. A page can lift the ball (BALL_HEIGHT), to
  // reach what hangs: its center then follows the pointer on a plane at that height, and the whole
  // ball is drawn.
  const ball = { x: 0, y: 0, z: 0, radius: 0 }
  // Two materials: three.js's own, lit by the lights of the scene, and one that takes its light
  // and its shadows from the last pass of the stage. The ball casts a shadow too.
  // matte yellow, or tomato red among the yellow ropes
  const ballLit = new MeshStandardMaterial({
    color: ROPES ? 0xc8402a : 0xf2c200,
    roughness: 1,
    metalness: 0,
  })
  const ballShadowed = stage.matte(ballLit.color)
  const ballForward = stage.lit(ballLit.color)
  const ballMesh: Mesh = new Mesh(
    BALL_HEIGHT > 0 || WELL
      ? new SphereGeometry(1, 48, 24)
      : new SphereGeometry(1, 48, 12, 0, 2 * Math.PI, 0, Math.PI / 2),
    ballLit,
  )
  stage.cast(ballMesh)
  world.add(ballMesh)
  if (crates) world.add(crateMesh(renderer, crates.crates, CRATES))
  const raycaster = new Raycaster()
  const surface = new Plane(new Vector3(0, 1, 0), -BALL_HEIGHT) // the floor, or the ball's height
  const facing = new Vector3() // which way the camera looks
  const wellPoint = new Vector3(...WELL_CENTER)
  const hit = new Vector3()
  const inside = new Matrix4()
  const center = new Vector3()
  /**
   * Moves the ball through the `steps` steps of this frame, `substeps` each, toward the pointer and
   * toward `radius`, and writes where it is at every substep into `ballPath`.
   */
  function moveBall(steps: number, substeps: number, radius: number) {
    // a lifted ball stays clear of the floor, however large the panel makes it
    const lift = BALL_HEIGHT > 0 ? Math.max(BALL_HEIGHT, radius + 0.3) : 0
    surface.constant = -lift
    // With a gravity toward a point the ball follows the pointer on the plane that faces the
    // camera and passes through that point: it pushes the bodies gathered there from any side.
    if (WELL) {
      camera.getWorldDirection(facing)
      surface.setFromNormalAndCoplanarPoint(facing, wellPoint)
    } else {
      surface.normal.set(0, 1, 0)
      ball.y = lift
    }
    raycaster.setFromCamera(screen, camera)
    // the ray as the box sees it, since the plane and the ball are the box's own
    raycaster.ray.applyMatrix4(inside.copy(world.matrixWorld).invert())
    // no ball while the pointer is a hand that grabs
    const on =
      settings.pointer === 'push' && pointing && raycaster.ray.intersectPlane(surface, hit) !== null
    // A pointer near the horizon hits the plane very far away, and the ball would take a long time
    // to come back: it stays within a margin of the walls.
    const most = half + BALL_MARGIN
    hit.x = MathUtils.clamp(hit.x, -most, most)
    hit.z = MathUtils.clamp(hit.z, -most, most)
    if (on && ball.radius === 0) {
      ball.x = hit.x
      ball.z = hit.z
      if (WELL) ball.y = hit.y
    }
    const h = STEP / substeps
    // the lerp of a substep, so that a whole step still covers BALL_FOLLOW of the way
    const follow = 1 - (1 - BALL_FOLLOW) ** (1 / substeps)
    for (let k = 0; k < steps * substeps; k++) {
      if (on) {
        const dx = hit.x - ball.x
        const dy = WELL ? hit.y - ball.y : 0
        const dz = hit.z - ball.z
        const far = Math.hypot(dx, dy, dz)
        const move = far > 0 ? Math.min(follow, (BALL_SPEED * h) / far) : 0
        ball.x += dx * move
        ball.y += dy * move
        ball.z += dz * move
      }
      // The radius goes toward its target at BALL_GROWTH, also when the panel changes it.
      const change = (on ? radius : 0) - ball.radius
      ball.radius += Math.min(Math.max(change, -BALL_GROWTH * h), BALL_GROWTH * h)
      // the simulation wants the ball in the world, not in the box
      center.set(ball.x, ball.y, ball.z).applyMatrix4(world.matrixWorld)
      pathData.set([center.x, center.y, center.z, ball.radius], k * 4)
    }
    if (steps) device.queue.writeBuffer(ballPath, 0, pathData, 0, steps * substeps * 4)
    // The crates take the same ball, once a frame: where it is at the end of the frame, since
    // they keep one ball and not a path of them.
    center.set(ball.x, ball.y, ball.z).applyMatrix4(world.matrixWorld)
    crates?.setBall(center.x, center.y, center.z, ball.radius)
    ballMesh.visible = ball.radius > 0
    ballMesh.scale.setScalar(ball.radius)
    ballMesh.position.set(ball.x, ball.y, ball.z)
  }

  // ---- the hand ------------------------------------------------------------------------------------
  // On a page with cloths the pointer can be a hand: pressing on a cloth takes hold of it, and
  // dragging pulls it (../cloth/grab.wgsl). Three things are worked out here, in JavaScript.
  //
  // Which particle is under the pointer. The positions live on the GPU, so a copy is read back
  // every few frames, with the names: when the pointer goes down, the particle picked is the
  // nearest to the eye of those within PICK of the pointer's ray, in that copy. The copy is a few
  // frames old, which a hand does not notice.
  //
  // Whom the hand holds, and how firmly: the particles of the same cloth within `reach` of the
  // one picked, counted along the cloth, in particles, not through the air. So a fold lying
  // under the hand, or another cloth, is not taken along. The weight is 1 in the middle and falls
  // smoothly to 0 at the reach.
  //
  // Where the hand goes: the handle starts at the point picked and moves on the plane through it
  // that faces the camera, to stay under the pointer. Like the ball, it covers a share of the way
  // at each step, at HAND_SPEED at most, and where it is at every substep is written in
  // `handPath`.
  const handPath = device.createBuffer({
    size: MAX_STEPS_PER_FRAME * MAX_SUBSTEPS * 16,
    usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  })
  const handData = new Float32Array(MAX_STEPS_PER_FRAME * MAX_SUBSTEPS * 4)
  // The copy: the positions, then the properties, four numbers per particle each, of `sim`.
  let copy: { sim: Simulation; both: Float32Array } | undefined
  let copyBack: GPUBuffer | undefined
  let copying = false
  async function readCopy(sim: Simulation) {
    if (copying || !sim.propertiesBuffer) return
    copying = true
    const size = sim.particleCount * 16
    if (copyBack?.size !== 2 * size) {
      copyBack?.destroy()
      copyBack = device.createBuffer({
        size: 2 * size,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      })
    }
    const back = copyBack
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(sim.positionBuffer, 0, back, 0, size)
    encoder.copyBufferToBuffer(sim.propertiesBuffer, 0, back, size, size)
    device.queue.submit([encoder.finish()])
    try {
      await back.mapAsync(GPUMapMode.READ)
      const both = new Float32Array(back.getMappedRange().slice(0))
      back.unmap()
      if (sim === simulation) copy = { sim, both }
    } finally {
      copying = false
    }
  }
  /** The particle under the pointer: its row in the copy, and how far from the eye, in meters. */
  function pick() {
    if (!copy || copy.sim !== simulation) return undefined
    const { both, sim } = copy
    raycaster.setFromCamera(screen, camera)
    const { origin, direction } = raycaster.ray
    let depth = Number.POSITIVE_INFINITY
    let row = -1
    for (let i = 0; i < sim.particleCount; i++) {
      const x = both[i * 4] - origin.x
      const y = both[i * 4 + 1] - origin.y
      const z = both[i * 4 + 2] - origin.z
      const along = x * direction.x + y * direction.y + z * direction.z
      if (along <= 0 || along >= depth) continue
      if (x * x + y * y + z * z - along * along < PICK * PICK) {
        depth = along
        row = i
      }
    }
    return row < 0 ? undefined : { row, depth }
  }
  const hand = new Vector3() // the handle, in the world
  const handPlane = new Plane()
  const handAim = new Vector3()
  let holding: number | undefined // the pointer that holds a cloth, by its pointerId
  /** Takes hold of the cloth under the pointer, if there is one. */
  function takeHold(): boolean {
    const found = pick()
    const sim = simulation
    if (!found || !copy || !sim?.cloths) return false
    const { both } = copy
    const n = sim.particleCount
    const nameOf = (row: number) => both[(n + row) * 4 + 1]
    const picked = nameOf(found.row)
    const patch = sim.cloths.find(
      ({ first, columns, rows }) => picked >= first && picked < first + columns * rows,
    )
    if (!patch) return false
    const { first, columns, rows } = patch
    const a0 = (picked - first) % columns
    const b0 = Math.floor((picked - first) / columns)
    // the handle: the point of the pointer's ray as deep as the particle picked
    hand.copy(raycaster.ray.direction).multiplyScalar(found.depth).add(raycaster.ray.origin)
    handPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(handAim), hand)
    const reach = settings.reach / DIAMETER // in particles
    // On a model's cloth, how far each particle is from the one picked, walking along the cloth.
    const along = MESH && MODEL ? walk(MODEL.cloth, picked, settings.reach) : undefined
    const held = new Float32Array(n * 4)
    for (let row = 0; row < n; row++) {
      const name = nameOf(row)
      if (name < first || name >= first + columns * rows) continue
      const far = along
        ? (along.get(name) ?? settings.reach) / settings.reach
        : Math.hypot(((name - first) % columns) - a0, Math.floor((name - first) / columns) - b0) /
          reach
      if (far >= 1) continue
      held.set(
        [
          both[row * 4] - hand.x,
          both[row * 4 + 1] - hand.y,
          both[row * 4 + 2] - hand.z,
          (1 - far * far) ** 2,
        ],
        name * 4,
      )
    }
    sim.grab(held)
    return true
  }
  /** Lets go of the cloth. It keeps the speed the hand gave it. */
  function letGo() {
    if (holding === undefined) return
    holding = undefined
    simulation?.grab()
    orbit.enabled = true
    canvas.style.cursor = ''
  }
  /**
   * Moves the handle through the `steps` steps of this frame, `substeps` each, toward the point of
   * its plane under the pointer, and writes where it is at every substep into `handPath`.
   */
  function moveHand(steps: number, substeps: number) {
    if (holding === undefined || !steps) return
    raycaster.setFromCamera(screen, camera)
    // a pointer that misses the plane leaves the hand where it is
    if (!raycaster.ray.intersectPlane(handPlane, handAim)) handAim.copy(hand)
    const h = STEP / substeps
    const follow = 1 - (1 - HAND_FOLLOW) ** (1 / substeps)
    for (let k = 0; k < steps * substeps; k++) {
      const far = hand.distanceTo(handAim)
      if (far > 0) hand.lerp(handAim, Math.min(follow, (HAND_SPEED * h) / far))
      handData.set([hand.x, hand.y, hand.z, settings.pull], k * 4)
    }
    device.queue.writeBuffer(handPath, 0, handData, 0, steps * substeps * 4)
  }
  // Before the camera's own listener hears of it: a press that takes hold of a cloth must not turn
  // the camera too.
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (settings.pointer !== 'grab' || holding !== undefined) return
      if (event.pointerType === 'mouse' && event.button !== 0) return
      aim(event)
      if (!takeHold()) return
      holding = event.pointerId
      orbit.enabled = false
      canvas.style.cursor = 'grabbing'
    },
    { capture: true },
  )
  // An open hand over a cloth that can be taken.
  canvas.addEventListener('pointermove', (event) => {
    if (settings.pointer !== 'grab' || holding !== undefined || event.pointerType !== 'mouse')
      return
    canvas.style.cursor = event.buttons === 0 && pick() ? 'grab' : ''
  })
  // The pointer may be let go anywhere, also outside the canvas.
  for (const type of ['pointerup', 'pointercancel'] as const)
    window.addEventListener(type, (event) => {
      if (event.pointerId === holding) letGo()
    })

  // ---- the simulation and the panel ----------------------------------------------------------------
  // ?particles=20000 in the address starts with that many, in thousands from 1000 to a million.
  // ?draw=flat or ?draw=none starts with the cheap discs, or with no particles drawn at all.
  const query = new URLSearchParams(location.search)
  // The debug-viewer page, with data-render on its <body>: a small simulation whose panel is about
  // how the particles are drawn. On the other pages the panel is about the simulation, and the
  // particles are spheres lit in their own shader, with no shadows.
  const renderPage = document.body.dataset.render !== undefined
  const asked = Math.round(Number(query.get('particles')) / 1000)
  const askedDraw = query.get('draw')
  const askedFriction = Number(query.get('friction') ?? Number.NaN) // ?friction=0 starts as a liquid
  const startTilt = (key: 'tiltX' | 'tiltZ') =>
    MathUtils.clamp(
      Number(query.get(key) ?? document.body.dataset[key] ?? 0) || 0,
      -MAX_TILT,
      MAX_TILT,
    )
  const settings = {
    // FORCE+ ('plus') or FORCE ('force'): the same rule, with α = 1 and c = 0
    method: 'plus',
    // Rest (decision 064): a particle that hardly moved stays where it was. ?rest=0 in the
    // address starts without.
    stays: query.get('rest') !== '0',
    // The trials of a cloth that must hold crates: see TETHER above.
    byNormal: MEET.includes('normal'),
    tethers: TETHER > 0,
    slack: TETHER || 1.15,
    taut: TAUT,
    softLanding: SOFT_LANDING,
    // The part of g × h² under which a particle of a cloth stays where it was, a trial: 0 is as
    // the loose ones. ?clothRest=0.6 or data-cloth-rest.
    clothRest: MathUtils.clamp(Number(fromPage('clothRest')) || 0, 0, 1),
    ...FORCE_PLUS,
    // The rounds of pushes in a substep: 3, or as ?rounds=6 in the address asks
    rounds: ROUNDS,
    // ?substeps=4 in the address starts with that many; data-substeps="4" on a page's <body> too
    substeps: MathUtils.clamp(
      Math.round(Number(query.get('substeps') ?? document.body.dataset.substeps)) ||
        FORCE_PLUS.substeps,
      MIN_SUBSTEPS,
      MAX_SUBSTEPS,
    ),
    // ?c=0 in the address starts without levels; data-levels="0" on a page's <body> too
    levels: MathUtils.clamp(
      Number(query.get('c') ?? document.body.dataset.levels ?? FORCE_PLUS.levels) || 0,
      0,
      4,
    ),
    // The speed limit: 'safe', the default, one radius per substep, or three quarters of one from
    // 3 substeps on (decisions 027 and 045), 'auto', 1.5 × the safe one, 'custom', `speed` in m/s,
    // or 'off' (decisions 017 to 019). With the default 2 substeps, 'safe' is 12 m/s.
    // ?maxspeed=off or ?maxspeed=4.5, in m/s, in the address, to measure.
    maxSpeed:
      query.get('maxspeed') === 'off' ? 'off' : Number(query.get('maxspeed')) ? 'custom' : 'safe',
    speed: Number(query.get('maxspeed')) || 20,
    // µ: 0 is the liquid of chapter 031, 0.3 already makes a pile stand (chapter 034). A page
    // sets its own start with data-friction on its <body>.
    friction:
      askedFriction >= 0 && askedFriction <= 1
        ? askedFriction
        : Number(document.body.dataset.friction ?? 0),
    // The tilt of the box around X and around Z, in degrees: only the tilted-box page has the
    // sliders.
    // ?tiltX=20 in the address starts tilted that much; else as the page's <body> says.
    tiltX: startTilt('tiltX'),
    tiltZ: startTilt('tiltZ'),
    // ?particles= in the address, or data-particles on the page's <body>, or 20 000.
    particles:
      asked >= 1 && asked <= MOST_PARTICLES / 1000
        ? asked * 1000
        : Number(document.body.dataset.particles) || 20000,
    // On a page with sizes these are the densities: one material, where the weight follows the
    // size alone, or materials from 1 to 10 times as dense.
    // ?masses=1 or 10 in the address, for a test: the heaviest, in kg
    masses:
      MIXED || query.get('masses') === '1'
        ? '1 kg'
        : query.get('masses') === '10'
          ? '1 to 10 kg'
          : '1 to 100 kg',
    // The largest radius over the smallest, on a page with sizes: 1 is all the same.
    // ?sizes=3 in the address starts with that ratio.
    sizes: MathUtils.clamp(Number(query.get('sizes')) || SIZES, 1, MAX_SIZES),
    // How the particles are drawn. 'spheres': each sphere lit in its own shader. 'deferred':
    // spheres that write only their depth, color and normal, lit in a later pass once per pixel
    // (decision 030). Flat discs, or nothing at all, to see how much of a frame goes into drawing
    // them. Every page starts with 'spheres', the debug-viewer page too: a cone hidden behind
    // another does not run its shader, which is what the later pass was for. ?draw=deferred,
    // ?draw=spheres, ?draw=flat or ?draw=none in the address starts with that one, on any page.
    draw: ['deferred', 'spheres', 'flat', 'none'].includes(askedDraw ?? '')
      ? (askedDraw as string)
      : 'spheres',
    // What stands for a particle: a flat triangle cut into a disc, 'impostors', or a cone with no
    // base and its tip toward the camera, 'cones', with this many sides: cones of 14 sides on every page.
    // ?shape=impostors and ?segments=12 in the address.
    shape: (query.get('shape') === 'impostors' ? 'impostors' : 'cones') as Shape,
    segments: MathUtils.clamp(
      Math.round(Number(query.get('segments'))) || CONE_SEGMENTS,
      ...SEGMENTS,
    ),
    // The shadows the spheres cast on each other, on the floor and on the ball, with 'deferred'
    // and with 'spheres', where each sphere reads the shadow map in its own shader. What the
    // light sees of a particle is its sphere, 'sphere', or a flat disc, 'flat', which the GPU can
    // skip when hidden. Off but on the debug-viewer page. ?shadows=sphere, ?shadows=flat or
    // ?shadows=off in the address.
    shadows: ['sphere', 'flat', 'off'].includes(query.get('shadows') ?? '')
      ? (query.get('shadows') as string)
      : renderPage
        ? 'sphere'
        : 'off',
    // The color of the lightest particle and of the heaviest: the others are in between, by the
    // logarithm of their mass. With one mass for all, only the first is used.
    // On the page with ropes, the yellow of spaghetti; on the trial of a cloth's surface, a yellow
    // that stands out on its green net.
    light: ROPES ? '#f2d16b' : document.body.dataset.surface !== undefined ? '#f5c518' : '#4ea3ff',
    heavy: '#d1495b',
    // The side of the shadow map, in texels: as ?shadowmap=4096 in the address asks, or 2048.
    shadowMap: stage.mapSize,
    // How dark a shadow is, from 0, only the sun taken away, to 1, black. ?dark=0.7 in the address.
    darkness: query.has('dark')
      ? MathUtils.clamp(Number(query.get('dark')) || 0, 0, 1)
      : stage.darkness.value,
    // How the cells keep their particles: the address book with a table (decision 024), or with
    // a slot per cell of the grid, with ?cells=book in the address.
    cells: (query.get('cells') === 'book' ? 'book' : 'table') as Cells,
    ball: Number(document.body.dataset.ball) || BALL_RADIUS, // data-ball on the page's <body>
    // The springs of a page with ropes: passes over them in a substep, and how much they give,
    // in millimeters per newton (the compliance, 1 / stiffness): 0 is a rod.
    // ?springrounds=6 and ?give=0.1 in the address start with those. data-spring-rounds on a
    // page's <body> too.
    springRounds: MathUtils.clamp(
      Math.round(Number(query.get('springrounds') ?? document.body.dataset.springRounds)) ||
        SPRING_ROUNDS,
      1,
      MAX_SPRING_ROUNDS,
    ),
    give: MathUtils.clamp(Number(query.get('give')) || 0, 0, 2),
    // How fast a spring's own swing dies, a damping ratio: 0 never, 1 without a bounce. It does
    // nothing to a rod. ?damping=0.3 in the address.
    damping: MathUtils.clamp(Number(query.get('damping')) || 0, 0, 1),
    // The drag on every particle, like air, in 1 / s: what stops a rope that swings. A page sets
    // its own with data-drag on its <body>; ?drag=0 in the address.
    drag: MathUtils.clamp(Number(query.get('drag') ?? document.body.dataset.drag ?? 0) || 0, 0, 5),
    // A cloth's links per particle: 4, along its sides; 8, along its diagonals too; 12, also the
    // bend links, against folding. ?links=4 or ?links=8 in the address starts with fewer.
    links: [4, 8].includes(Number(query.get('links'))) ? Number(query.get('links')) : 12,
    // How much the bend links give, in millimeters per newton: the more, the sharper the cloth
    // folds. ?bend=0.1 in the address, or data-bend on a page's <body>. With smaller particles,
    // less: a particle of 1 kg sags a spring by as much, and a shorter spring by more of its length.
    bendGive: MathUtils.clamp(
      Number(query.get('bend') ?? document.body.dataset.bend ?? SCALE) || 0,
      0,
      20 * SCALE,
    ),
    // How thick a cloth drawn as a slab is, in meters: half a particle at the start. The particles
    // are in its middle. ?thickness=0.2 in the address.
    // A page sets its own with data-thickness on its <body>.
    thickness: MathUtils.clamp(
      Number(query.get('thickness') ?? document.body.dataset.thickness) ||
        (ROPES ? DIAMETER : RADIUS),
      0.01,
      0.5,
    ),
    // How a cloth is drawn: its particles, a surface through them, a slab with a thickness, or the
    // wires of the surface. ?cloth=surface, ?cloth=slab or ?cloth=wires in the address.
    // A page sets its own with data-cloth on its <body>.
    cloth: ['surface', 'wires', 'slab', 'particles'].includes(
      query.get('cloth') ?? document.body.dataset.cloth ?? '',
    )
      ? ((query.get('cloth') ?? document.body.dataset.cloth) as string)
      : 'particles',
    // How the ropes are drawn: their particles, or a box, a cylinder or a flat ribbon around
    // them, as thick as `thickness`. ?rope=box, ?rope=cylinder or ?rope=plane in the address.
    // A page sets its own with data-rope on its <body>.
    rope: ['box', 'cylinder', 'plane', 'particles'].includes(
      query.get('rope') ?? document.body.dataset.rope ?? '',
    )
      ? ((query.get('rope') ?? document.body.dataset.rope) as string)
      : 'particles',
    // The ropes' triangles as lines, to see their subdivisions. ?wires in the address.
    ropeWires: query.has('wires'),
    // The pile: how many cloths, and how many particles on a side of each. The count of particles
    // follows: cloths × side². ?cloths=20 and ?side=30 in the address start with those.
    cloths: MathUtils.clamp(
      Math.round(Number(query.get('cloths'))) ||
        Math.floor(
          (Number(document.body.dataset.particles) || 20000) / (PATCH_COLUMNS * PATCH_ROWS),
        ) ||
        1,
      1,
      MAX_CLOTHS,
    ),
    side: MathUtils.clamp(Math.round(Number(query.get('side'))) || PATCH_ROWS || 24, 4, MAX_SIDE),
    // How many times smaller than a loose particle those of the net are: see FINE.
    fine: FINE,
    // The trial of the cloth's surface (SURFACE): how a loose particle on the net is pushed, how
    // thick the cloth is, in centimeters, and the large sphere, in radii of a particle of the net.
    // ?surface=today, deepest, blended or large in the address, ?cloth-thickness=4 and ?large=4.
    surface: (Object.keys(SURFACE_METHODS).includes(query.get('surface') ?? '')
      ? query.get('surface')
      : 'blended') as SurfaceMethod,
    clothThickness: MathUtils.clamp(Number(query.get('cloth-thickness') ?? 4), 0, 16),
    large: MathUtils.clamp(Number(query.get('large')) || 4, 1, 8),
    // The cloth ends with a rounded edge, for the two pushes along the normal. ?rounded=0 for
    // the flat slab that goes on past the last particle.
    rounded: query.get('rounded') !== '0',
    // Which cloths push with their surface: 'all', or the 'net' alone, where a net catches a pile
    // of cloths. ?surface-of=all in the address.
    surfaceOf: (CATCH && query.get('surface-of') !== 'all' ? 'net' : 'all') as 'all' | 'net',
    // What the pointer does to a cloth: 'push', with the ball, or 'grab', where pressing on a
    // cloth takes hold of it and dragging pulls it (data-pointer="grab" on the page's <body>).
    pointer: CLOTH && document.body.dataset.pointer === 'grab' ? 'grab' : 'push',
    // The hand that grabs: how far along the cloth it holds, in meters, less and less firmly, and
    // the share of the way to the pointer its middle covers in a substep.
    // data-reach="0.15" on a page's <body>: a hand of that size whatever the particles, as large
    // as a real one on the page of the T-shirt.
    reach: Number(document.body.dataset.reach) || SCALE,
    pull: 0.5,
    // The drift of a page with data-drift: how strong, in m/s², and how wide its currents, in
    // radians per meter.
    drift: Number(document.body.dataset.drift) || 0,
    driftScale: 0.5 / SCALE,
    // The T-shirt: the radius of its particles, in centimeters, and the shape its springs rest in.
    shirtRadius: RADIUS * 100,
    rest: MODEL?.rest ?? 'pattern',
  }
  // How much wider than the largest particle a cell is, in meters. The cells are filed when a
  // substep begins and read at every round, while the particles move a little: the margin is the
  // room they have before one is looked for in the wrong cell. ?margin=0 in the address, to
  // measure: cells as wide as a particle.
  const margin = () =>
    query.has('margin') ? MathUtils.clamp(Number(query.get('margin')) || 0, 0, CELL) : MARGIN
  const stats = {
    gpu: Number.NaN,
    draw: Number.NaN,
    stretch: Number.NaN, // how much longer than at rest the springs are, on average, in %
    worst: Number.NaN, // and the most stretched of them
  }
  /** α and c as the solver sees them: FORCE uses the real masses and no levels. */
  const solverAlpha = () => (settings.method === 'plus' ? settings.alpha : 1)
  const solverLevels = () => (settings.method === 'plus' ? settings.levels : 0)
  /** The speed limit asked for, in m/s, 0 for none. */
  const maxSpeed = () =>
    settings.maxSpeed === 'auto'
      ? DEFAULT_SHARE * safeSpeed(settings.substeps)
      : settings.maxSpeed === 'safe'
        ? safeSpeed(settings.substeps)
        : settings.maxSpeed === 'custom'
          ? settings.speed
          : 0
  // A page that tilts the box needs a grid that holds it at every tilt.
  // Cells as wide as the largest particle plus the margin, so that 3 × 3 × 3 of them hold every
  // particle that can touch (decision 023). With sizes the margin follows the smallest particle,
  // half its radius as with one size.
  const listMargin = () => (MIXED ? margin() / Math.max(settings.sizes, settings.fine) : margin())
  const cellWidth = () => (query.has('narrow') ? CELL : DIAMETER + listMargin())
  const gridOf = (cell: number) =>
    document.body.dataset.tilt !== undefined
      ? gridAround(MAX_TILT, cell, half)
      : levelGrid(cell, half, height)
  // ?slots=8 in the address: slots of the table per particle, at least; 2 without it.
  const slotsEach = Math.max(Number(query.get('slots')) || 2, 1)
  let switching = false
  let fitBallSlider = () => {} // set when the panel is made
  const note = document.createElement('p')
  note.style.cssText = 'position:fixed;left:16px;bottom:16px;margin:0;max-width:60ch'
  document.body.append(note)
  let simulation: Simulation | undefined
  // The colors of the lightest and of the heaviest particle, which the panel can change.
  const massColors = [new Color(settings.light), new Color(settings.heavy)] as const
  let view: ParticleView | undefined
  let caster: ParticleView | undefined // the same particles as the light sees them
  let clothViews: ClothView[] = [] // the cloths drawn as surfaces, slabs or wires
  let meshView: MeshClothView | undefined // a model's cloth drawn as the model
  let ropeView: RopeView | undefined // the ropes drawn as boxes, cylinders or ribbons
  /**
   * Whether this frame is drawn in the stage's passes, whether with shadows, and whether with
   * shadows but straight to the screen, each sphere reading the shadow map itself.
   */
  const deferred = () => settings.draw === 'deferred'
  const shadowed = () => (deferred() || settings.draw === 'spheres') && settings.shadows !== 'off'
  const forward = () => shadowed() && !deferred()
  let paused = false
  let owed = 0 // simulated time the steps still owe to real time

  /** The lightest and the heaviest particle, in kg: with sizes, a small one of the lightest stuff. */
  const massRange = (): readonly [number, number] => {
    const [lightest, heaviest] = MASSES[settings.masses]
    return MIXED ? [lightest / settings.sizes ** 3, heaviest] : [lightest, heaviest]
  }
  /** Draws the same simulation again, in the way the panel asks. */
  function redraw() {
    for (const each of [view, caster]) {
      if (!each) continue
      scene.remove(each.mesh)
      each.dispose()
    }
    view = caster = undefined
    for (const each of clothViews) {
      scene.remove(each.mesh)
      each.dispose()
    }
    clothViews = []
    if (meshView) {
      scene.remove(meshView.mesh)
      meshView.dispose()
      meshView = undefined
    }
    if (ropeView) {
      scene.remove(ropeView.mesh)
      ropeView.dispose()
      ropeView = undefined
    }
    // With shadows the ball takes its light from the stage, like the spheres: from its last pass,
    // or in its own shader. So does the floor, which without the stage is not drawn at all.
    ballMesh.material = deferred() ? ballShadowed : forward() ? ballForward : ballLit
    ballMesh.layers.set(deferred() ? SURFACES : 0)
    floor.material = forward() ? floorForward : floorDeferred
    floor.layers.set(forward() ? 0 : SURFACES)
    stage.shadows = shadowed()
    floorLines = deferred() || forward()
    lines[0].visible = !floorLines && !WELL
    if (!simulation || settings.draw === 'none') return
    // A cloth as a surface or as its wires, in place of its particles.
    // Several cloths have a color each; one alone has the color of the particles.
    const sim = simulation
    const { cloths, registerBuffer } = sim
    // A model's cloth as the model: its triangles, on the particles.
    if (MODEL && settings.cloth !== 'particles' && registerBuffer) {
      meshView = new MeshClothView(
        renderer,
        { ...sim, registerBuffer, triangles: MODEL.cloth.triangles },
        massColors[0],
      )
      scene.add(meshView.mesh)
      return
    }
    if (settings.cloth !== 'particles' && cloths && registerBuffer) {
      clothViews = cloths.map((patch, k) => {
        const each = new ClothView(
          renderer,
          { ...sim, ...patch, registerBuffer },
          // a net has a color of its own, to tell it from the particles on it
          cloths.length > 1
            ? CATCH && k === cloths.length - 1
              ? CATCH_COLOR
              : CLOTH_COLORS[k % CLOTH_COLORS.length]
            : NET
              ? NET_COLOR
              : massColors[0],
          settings.cloth as 'surface' | 'wires' | 'slab',
        )
        each.thickness.value = settings.thickness
        scene.add(each.mesh)
        return each
      })
      // loose particles are drawn too, as particles
      if (!NET && !LOOSE && !DROP) return
    }
    // The ropes as solids, in place of their particles.
    if (settings.rope !== 'particles' && sim.ropeLength && registerBuffer) {
      ropeView = new RopeView(
        renderer,
        { ...sim, registerBuffer, length: sim.ropeLength },
        massColors[0],
        settings.rope as RopeLook,
        settings.ropeWires,
      )
      ropeView.thickness.value = settings.thickness
      scene.add(ropeView.mesh)
      return
    }
    view = new ParticleView(renderer, simulation, {
      massRange: massRange(),
      massColors,
      // several cloths, all of one size: a color each, the same as their surfaces have
      groups:
        cloths && cloths.length > 1
          ? { size: cloths[0].columns * cloths[0].rows, colors: CLOTH_COLORS }
          : undefined,
      // with a net drawn as a surface, only the particles that lie on it
      loose: clothViews.length > 0,
      // and with a net drawn as particles, the net in the color its surface has
      bodyColor: NET ? NET_COLOR : undefined,
      look: settings.draw === 'flat' ? 'flat' : deferred() ? 'surface' : 'sphere',
      shape: settings.shape,
      segments: settings.segments,
      lighting: forward() ? (...surface) => stage.lightOn(...surface) : undefined,
    })
    scene.add(view.mesh)
    if (deferred()) view.mesh.layers.set(SURFACES)
    if (!shadowed()) return
    caster = new ParticleView(renderer, simulation, {
      loose: clothViews.length > 0,
      look: settings.shadows === 'flat' ? 'caster-flat' : 'caster',
      shape: settings.shape,
      segments: settings.segments,
    })
    caster.mesh.layers.set(CASTERS)
    scene.add(caster.mesh)
  }

  // On the trial of the cloth's surface the cloth is drawn as thick as it is to the particles.
  if (SURFACE && settings.surface !== 'today')
    settings.thickness = Math.max(settings.clothThickness / 100, 0.01)
  function restart() {
    if (switching) return // the menu was only told of the change below
    letGo()
    // In a pile the panel says how many cloths and how large: the count of particles follows.
    if (PILE) {
      PATCH_COLUMNS = PATCH_ROWS = settings.side
      if (CATCH) FINE = settings.fine
      settings.particles = settings.cloths * settings.side ** 2 + catchSide() ** 2 + PROPS.length
    }
    if (NET) FINE = settings.fine
    simulation?.destroy()
    fitBox(halfFor(settings.particles), heightFor(settings.particles))
    fitBallSlider()
    // A grid has a slot per cell, and a shader with a thread per cell: beyond what the device
    // can dispatch or bind, the cells go into the table, which has no such limit (decision 024).
    note.textContent = ''
    if (settings.cells !== 'table') {
      const cellCount = gridOf(cellWidth()).size.reduce((a, b) => a * b)
      const perCell = 4 // bytes
      const most = Math.min(
        device.limits.maxComputeWorkgroupsPerDimension * 64,
        device.limits.maxStorageBufferBindingSize / perCell,
      )
      if (cellCount > most) {
        note.textContent = `A grid for this box has ${cellCount.toLocaleString('en')} cells, more than the ${most.toLocaleString('en')} this device takes: switched to the table.`
        settings.cells = 'table'
        switching = true
        cellsMenu.refresh()
        switching = false
      }
    }
    const masses = MASSES[settings.masses]
    simulation = makeSimulation(
      device,
      kit,
      pointerBuffer,
      CLOTH ? clothFit(settings.particles) : settings.particles,
      masses,
      gridOf(cellWidth()),
      world.matrixWorld,
      settings.cells,
      listMargin(),
      cellWidth(),
      slotsEach,
      IN_ORDER,
      half,
      height,
      handPath,
      settings.sizes,
      settings.links,
      meeting,
    )
    crates?.restart()
    simulation.setBox(world.quaternion)
    applySolver()
    redraw()
    owed = 0
  }
  // The box as it is turned now, in degrees. It follows the sliders at TILT_SPEED, not at once: a
  // floor that jumped by one degree would move 21 cm at its edge, more than a particle's radius.
  const tilt = { x: settings.tiltX, z: settings.tiltZ }
  const turnBox = () => {
    world.rotation.set(MathUtils.degToRad(tilt.x), 0, MathUtils.degToRad(tilt.z))
    world.updateMatrixWorld()
    simulation?.setBox(world.quaternion)
  }
  turnBox()
  /** Moves the box toward the tilt the sliders ask, for a frame that lasted dt seconds. */
  const followTilt = (dt: number) => {
    if (tilt.x === settings.tiltX && tilt.z === settings.tiltZ) return
    const most = ((TILT_SPEED * HALF) / half) * dt
    tilt.x += MathUtils.clamp(settings.tiltX - tilt.x, -most, most)
    tilt.z += MathUtils.clamp(settings.tiltZ - tilt.z, -most, most)
    turnBox()
  }
  // Rest (decision 064): the part of g × h² under which a particle stays where it was. From the
  // friction: µ / √(1 + µ²), the sine of the steepest slope that friction holds, so that what
  // friction would let slide still slides. With no friction, none. ?still=0.5 sets another.
  // 0.3 at most, as for µ = 0.31: with more, the block the particles start in, stacked one
  // exactly over the other, stood as it was and did not fall into a pile.
  const STILL_MOST = 0.3
  const stillPart = () => {
    if (!settings.stays) return 0
    if (query.has('still')) return Number(query.get('still')) || 0
    return Math.min(settings.friction / Math.hypot(1, settings.friction), STILL_MOST)
  }
  const applySolver = () => {
    simulation?.setSolver(solverAlpha(), solverLevels(), settings.substeps, maxSpeed())
    simulation?.setRounds(settings.rounds)
    simulation?.setFriction(settings.friction)
    simulation?.setSprings(
      settings.springRounds,
      settings.give / 1000,
      settings.damping,
      settings.bendGive / 1000,
    )
    simulation?.setDrag(settings.drag)
    simulation?.setStill(stillPart(), settings.stays ? settings.clothRest : 0)
    simulation?.setCloth(
      settings.tethers ? settings.slack : 0,
      settings.taut,
      settings.byNormal,
      settings.clothThickness / 200,
    )
    crates?.setSoftLanding(settings.softLanding)
    simulation?.setSurface(
      settings.surface,
      settings.clothThickness / 200,
      settings.large,
      settings.rounded,
    )
    simulation?.setSurfaced(settings.surfaceOf)
  }

  const pane = new Pane({ title: 'FORCE on the GPU', expanded: window.innerWidth >= 600 })
  pane.registerPlugin(EssentialsPlugin)
  // The trial of the cloth's surface: how a loose particle on the net is pushed. The cloth is
  // drawn as thick as it is to the particles.
  const surfaceFolder = pane.addFolder({ title: 'Cloth surface', hidden: !SURFACE })
  const drawThickness = () => {
    if (!SURFACE || settings.surface === 'today') return
    settings.thickness = Math.max(settings.clothThickness / 100, 0.01)
    for (const each of clothViews) each.thickness.value = settings.thickness
    pane.refresh()
  }
  surfaceFolder
    .addBinding(settings, 'surface', {
      label: 'push',
      options: {
        'as today, between centers': 'today',
        'normal, of the nearest': 'deepest',
        'normal, blended with neighbours': 'blended',
        'large sphere': 'large',
      },
    })
    .on('change', () => {
      thick.disabled = settings.surface === 'today'
      largeSlider.disabled = settings.surface !== 'large'
      rounded.disabled = settings.surface !== 'deepest' && settings.surface !== 'blended'
      applySolver()
      drawThickness()
    })
  const thick = surfaceFolder
    .addBinding(settings, 'clothThickness', {
      label: 'thickness, cm',
      min: 0,
      max: 16,
      step: 0.5,
      disabled: settings.surface === 'today',
    })
    .on('change', () => {
      applySolver()
      drawThickness()
    })
  const largeSlider = surfaceFolder
    .addBinding(settings, 'large', {
      label: 'sphere, radii',
      min: 1,
      max: 8,
      step: 0.5,
      disabled: settings.surface !== 'large',
    })
    .on('change', applySolver)
  surfaceFolder
    .addBinding(settings, 'surfaceOf', {
      label: 'surface of',
      options: { 'the net only': 'net', 'every cloth': 'all' },
      hidden: !CATCH,
    })
    .on('change', applySolver)
  const rounded = surfaceFolder
    .addBinding(settings, 'rounded', {
      label: 'rounded edge',
      disabled: settings.surface !== 'deepest' && settings.surface !== 'blended',
    })
    .on('change', applySolver)
  // The debug-viewer page keeps the solver as decided, and does not show it.
  const solver = pane.addFolder({ title: 'Solver', hidden: renderPage })
  // FORCE or FORCE+: with FORCE, α and c do not apply, and their sliders rest.
  const method = solver
    .addBinding(settings, 'method', { options: { 'FORCE+': 'plus', FORCE: 'force' } })
    .on('change', () => {
      alpha.disabled = levels.disabled = settings.method !== 'plus'
      applySolver()
    })
  const alpha = solver
    .addBinding(settings, 'alpha', { label: 'α', min: 0, max: 1, step: 0.05 })
    .on('change', applySolver)
  const levels = solver
    .addBinding(settings, 'levels', { label: 'c', min: 0, max: 4, step: 0.25 })
    .on('change', applySolver)
  // Each substep has its own rounds, so a step costs about as many times more.
  const substeps = solver
    .addBinding(settings, 'substeps', { min: MIN_SUBSTEPS, max: MAX_SUBSTEPS, step: 1 })
    .on('change', applySolver)
  // The rounds of pushes between particles in a substep: fewer cost less, and leave the
  // particles more inside each other. The reset below leaves them as they are.
  solver
    .addBinding(settings, 'rounds', { min: 1, max: MAX_ROUNDS, step: 1 })
    .on('change', applySolver)
  // The speed limit: 1.5 × the safe one by default, the safe one, one radius per substep, or any
  // speed in m/s, at the risk of splashes above the safe one (decisions 017 to 019).
  solver
    .addBinding(settings, 'maxSpeed', {
      label: 'max speed',
      options: { 'default, safe': 'safe', '1.5 × safe': 'auto', 'in m/s': 'custom', off: 'off' },
    })
    .on('change', () => {
      speed.disabled = settings.maxSpeed !== 'custom'
      applySolver()
    })
  const speed = solver
    .addBinding(settings, 'speed', { label: 'm/s', min: 1, max: 60, step: 1, disabled: true })
    .on('change', applySolver)
  // The limit in use, and the safe one, read again by the panel a few times per second.
  const cap = {
    get value() {
      const now = maxSpeed()
      const short = (v: number) => String(Number(v.toFixed(1))) // 7.5, not 7.50; 9, not 9.0
      return `${now ? `${short(now)} m/s` : 'none'}, safe ${short(safeSpeed(settings.substeps))}`
    },
  }
  solver.addBinding(cap, 'value', { label: 'limit', readonly: true })
  solver
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', applySolver)
  solver.addBinding(settings, 'stays', { label: 'rest' }).on('change', applySolver)
  solver.addButton({ title: 'as decision 015' }).on('click', () => {
    Object.assign(settings, FORCE_PLUS, {
      method: 'plus',
      substeps: Math.max(FORCE_PLUS.substeps, MIN_SUBSTEPS),
    })
    alpha.disabled = levels.disabled = false
    method.refresh()
    alpha.refresh()
    levels.refresh()
    substeps.refresh()
    applySolver()
  })
  // The crates of a page that has them: how many, which starts the page again with that many in
  // its address, since they are made once with the device; and the friction between two of them.
  // A gravity toward a point: which of boxes, balls and particles are there, and how many boxes
  // and balls. The crates are made once with the device, so each change starts the page again
  // with it in its address. The particles have their own count below.
  if (WELL) {
    const wellPanel = {
      mix: MIX,
      gravity,
      boxes: Number(address.get('boxes') ?? 40),
      balls: Number(address.get('spheres') ?? 40),
    }
    const again = (name: string, value: string) => {
      const next = new URLSearchParams(location.search)
      next.set(name, value)
      location.search = next.toString()
    }
    const wellFolder = pane.addFolder({ title: 'Gravity toward a point' })
    wellFolder
      .addBinding(wellPanel, 'mix', {
        label: 'what',
        options: {
          boxes: 'b',
          balls: 's',
          particles: 'p',
          'boxes, balls': 'bs',
          'boxes, particles': 'bp',
          'balls, particles': 'sp',
          'all three': 'bsp',
        },
      })
      .on('change', () => again('mix', wellPanel.mix))
    // How strong the pull is: at once, with no new start. The address keeps it for the next one.
    wellFolder
      .addBinding(wellPanel, 'gravity', { label: 'gravity (m/s²)', min: 0, max: 40 })
      .on('change', (event) => {
        gravity = wellPanel.gravity
        simulation?.setGravity(gravity)
        crates?.setGravity(gravity)
        if (!event.last) return
        const next = new URLSearchParams(location.search)
        next.set('gravity', String(gravity))
        history.replaceState(null, '', `?${next}`)
      })
    wellFolder
      .addBinding(wellPanel, 'boxes', { min: 0, max: 1000, step: 1, hidden: !MIX.includes('b') })
      .on('change', (event) => {
        if (event.last) again('boxes', String(wellPanel.boxes))
      })
    wellFolder
      .addBinding(wellPanel, 'balls', { min: 0, max: 1000, step: 1, hidden: !MIX.includes('s') })
      .on('change', (event) => {
        if (event.last) again('spheres', String(wellPanel.balls))
      })
  }
  if (crates) {
    const cratesPanel = { count: CRATES, friction: 0.5, balls: BALLS, rolling: ROLLING }
    const cratesFolder = pane.addFolder({ title: 'Crates' })
    cratesFolder
      .addBinding(cratesPanel, 'count', {
        label: 'count',
        min: 1,
        max: Math.max(CRATES, Number(document.body.dataset.maxCrates) || 200),
        step: 1,
        hidden: WELL > 0, // there the folder above counts boxes and balls
      })
      .on('change', (event) => {
        if (!event.last || cratesPanel.count === CRATES) return
        const next = new URLSearchParams(location.search)
        next.set('crates', String(cratesPanel.count))
        location.search = next.toString()
      })
    // how many of them are balls: like the count, a new page
    cratesFolder
      .addBinding(cratesPanel, 'balls', {
        label: 'balls',
        min: 0,
        max: 1,
        step: 0.1,
        hidden: WELL > 0,
      })
      .on('change', (event) => {
        if (!event.last || cratesPanel.balls === BALLS) return
        const next = new URLSearchParams(location.search)
        next.set('balls', String(cratesPanel.balls))
        location.search = next.toString()
      })
    cratesFolder
      .addBinding(cratesPanel, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
      .on('change', () => crates.setFriction(cratesPanel.friction))
    cratesFolder
      .addBinding(cratesPanel, 'rolling', { label: 'rolling', min: 0, max: 0.2, step: 0.005 })
      .on('change', () => crates.setRolling(cratesPanel.rolling))
  }
  const particles = pane.addFolder({ title: 'Particles' })
  // A new count builds everything again, so only when the slider is let go.
  particles
    .addBinding(settings, 'particles', {
      label: 'count',
      min: 1000,
      max: MOST_PARTICLES,
      step: 1000,
      // a pile is sized by its cloths, below; a model by its own; and none where none are asked
      hidden: PILE || MESH || !WELL_GRAINS,
    })
    .on('change', (event) => {
      if (event.last) restart()
    })
  // The pile: its cloths, and the particles on a side of each. Built again when a slider is let go.
  for (const [key, label, min, max] of [
    ['cloths', 'cloths', 1, MAX_CLOTHS],
    ['side', 'particles a side', 4, MAX_SIDE],
  ] as const)
    particles
      .addBinding(settings, key, { label, min, max, step: 1, hidden: !PILE })
      .on('change', (event) => {
        if (event.last) restart()
      })
  particles.addBinding(settings, 'particles', {
    label: 'particles',
    readonly: true,
    hidden: !PILE,
    format: (v) => v.toFixed(0),
  })
  // The net: how small its particles are. Built again when the slider is let go.
  particles
    .addBinding(settings, 'fine', {
      label: 'net, times smaller',
      min: 1,
      max: MAX_SIZES,
      step: 0.5,
      hidden: !NET && !CATCH,
    })
    .on('change', (event) => {
      if (event.last) restart()
    })
  particles
    .addBinding(settings, 'masses', {
      label: MIXED ? 'made of' : 'masses',
      options: MIXED
        ? { 'one material': '1 kg', 'materials, 1 to 10 times as dense': '1 to 10 kg' }
        : Object.fromEntries(Object.keys(MASSES).map((label) => [label, label])),
      hidden: renderPage,
    })
    .on('change', restart)
  particles
    .addBinding(settings, 'sizes', {
      label: 'large / small',
      min: 1,
      max: MAX_SIZES,
      step: 0.1,
      hidden: !MIXED,
    })
    .on('change', restart)
  // A new way to keep the grid builds everything again.
  const cellsMenu = particles
    .addBinding(settings, 'cells', {
      label: 'grid',
      options: { 'address book': 'book', 'address book, table': 'table' },
      hidden: renderPage,
    })
    .on('change', restart)
  const buttons = particles.addBlade({
    view: 'buttongrid',
    size: [2, 1],
    cells: (x: number) => ({ title: ['pause', 'restart'][x] }),
  }) as ButtonGridApi
  const pause = (now: boolean) => {
    paused = now
    const cell = buttons.cell(0, 0)
    if (cell) cell.title = paused ? 'resume' : 'pause'
  }
  buttons.on('click', ({ index: [x] }) => {
    if (x === 1) return restart()
    pause(!paused)
  })
  // The T-shirt, on its page: first in the panel. How it is drawn, how large its particles are
  // and what its springs rest in; drop it, with the page's gravity, or let it float in slow
  // currents, with none. The numbers of its conversion below.
  if (MODEL) {
    const shirt = MODEL
    const pageGravity = gravity
    const shirtFolder = pane.addFolder({ title: 'T-shirt', index: 0 })
    const numbers = { ...shirt.numbers }
    const run = (mode: Mode) => {
      shirt.place(mode)
      gravity = mode === 'drop' ? pageGravity : 0
      settings.drift = mode === 'float' ? FLOAT_DRIFT : 0
      settings.driftScale = FLOAT_CURRENTS
      pane.refresh()
      restart()
      pause(false)
    }
    /** Builds the simulation again for a new cloth, running or paused as it was. */
    const rebuilt = () => {
      Object.assign(numbers, shirt.numbers)
      restart()
    }
    // Drawn as the model or as its particles: only the drawing changes, the simulation goes on.
    shirtFolder
      .addBinding(settings, 'cloth', {
        label: 'drawn as',
        options: { 'the model': 'surface', particles: 'particles' },
      })
      .on('change', redraw)
    // A new radius makes the T-shirt again, with a finer net or a coarser one, the same size.
    shirtFolder
      .addBinding(settings, 'shirtRadius', {
        label: 'particle radius, cm',
        min: 0.5,
        max: 2.5,
        step: 0.25,
      })
      .on('change', (event) => {
        if (!event.last) return
        setRadius(settings.shirtRadius / 100)
        shirt.remake(RADIUS)
        rebuilt()
      })
    shirtFolder
      .addBinding(settings, 'rest', {
        label: 'springs rest as',
        options: { 'the flat pattern': 'pattern', 'the 3D model': 'model' },
      })
      .on('change', () => {
        shirt.rest = settings.rest as RestShape
        shirt.convert()
        rebuilt()
      })
    const modes: Mode[] = ['drop', 'float']
    ;(
      shirtFolder.addBlade({
        view: 'buttongrid',
        size: [2, 1],
        cells: (x: number) => ({ title: modes[x] }),
      }) as ButtonGridApi
    ).on('click', ({ index: [x] }) => run(modes[x]))
    const cm = (m: number) => `${(m * 100).toFixed(2)} cm`
    for (const [key, label, format] of [
      ['particles', 'particles', (v: number) => v.toFixed(0)],
      ['edges', 'springs on edges', (v: number) => v.toFixed(0)],
      ['folds', 'against folding', (v: number) => v.toFixed(0)],
      ['groups', 'groups', (v: number) => v.toFixed(0)],
      ['typical', 'typical edge', cm],
      ['short', 'edges < a diameter', (v: number) => `${v.toFixed(1)}%`],
      ['freeFolds', 'free folds on seams', (v: number) => v.toFixed(0)],
    ] as const)
      shirtFolder.addBinding(numbers, key, { label, readonly: true, format })
  }
  if (document.body.dataset.tilt !== undefined) {
    const tiltFolder = pane.addFolder({ title: 'Tilt' })
    for (const [key, label] of [
      ['tiltX', 'around X'],
      ['tiltZ', 'around Z'],
    ] as const)
      tiltFolder.addBinding(settings, key, {
        label,
        min: -MAX_TILT,
        max: MAX_TILT,
        step: 1,
        format: (v) => `${v}°`,
      })
    tiltFolder.addButton({ title: 'level' }).on('click', () => {
      settings.tiltX = settings.tiltZ = 0
      pane.refresh()
    })
  }
  stage.darkness.value = settings.darkness
  // How the particles are drawn, their colors and their shadows: only on the debug-viewer page.
  if (renderPage) {
    const rendering = pane.addFolder({ title: 'Rendering' })
    const shadows = pane.addFolder({ title: 'Shadows' })
    rendering
      .addBinding(settings, 'draw', {
        options: {
          'spheres, deferred': 'deferred',
          'spheres, forward': 'spheres',
          'flat discs': 'flat',
          nothing: 'none',
        },
      })
      .on('change', () => {
        shadowsMenu.disabled = !deferred() && settings.draw !== 'spheres'
        shadowMapMenu.disabled = darknessSlider.disabled = !shadowed()
        redraw()
      })
    rendering
      .addBinding(settings, 'shape', { options: { impostors: 'impostors', cones: 'cones' } })
      .on('change', () => {
        segmentsSlider.disabled = settings.shape !== 'cones'
        redraw()
      })
    // Only the triangles change: the views stay, so the slider can be dragged.
    const segmentsSlider = rendering
      .addBinding(settings, 'segments', {
        min: SEGMENTS[0],
        max: SEGMENTS[1],
        step: 1,
        disabled: settings.shape !== 'cones',
      })
      .on('change', () => {
        if (view) view.segments = settings.segments
        if (caster) caster.segments = settings.segments
      })
    rendering.addBinding(settings, 'light', { label: 'color, light' }).on('change', () => {
      massColors[0].set(settings.light)
    })
    rendering.addBinding(settings, 'heavy', { label: 'color, heavy' }).on('change', () => {
      massColors[1].set(settings.heavy)
    })
    const shadowsMenu = shadows
      .addBinding(settings, 'shadows', {
        label: 'cast',
        options: { 'from spheres': 'sphere', 'from flat discs': 'flat', off: 'off' },
        disabled: !deferred() && settings.draw !== 'spheres',
      })
      .on('change', () => {
        shadowMapMenu.disabled = darknessSlider.disabled = !shadowed()
        redraw()
      })
    // A map this device cannot hold is not offered. One asked for in the address always is.
    const mapSizes = [512, 1024, 2048, 4096, 8192].filter(
      (size) => size <= device.limits.maxTextureDimension2D,
    )
    if (!mapSizes.includes(settings.shadowMap)) mapSizes.push(settings.shadowMap)
    const darknessSlider = shadows
      .addBinding(settings, 'darkness', {
        label: 'darkness',
        min: 0,
        max: 1,
        step: 0.05,
        disabled: !shadowed(),
      })
      .on('change', () => {
        stage.darkness.value = settings.darkness
      })
    const shadowMapMenu = shadows
      .addBinding(settings, 'shadowMap', {
        label: 'map',
        options: Object.fromEntries(
          mapSizes.sort((a, b) => a - b).map((size) => [`${size} px`, size]),
        ),
        disabled: !shadowed(),
      })
      .on('change', () => {
        stage.mapSize = settings.shadowMap
      })
  }
  // The trials of a cloth that must hold crates: on a page with a net, a surface and crates.
  const clothCrates = pane.addFolder({ title: 'Cloth and crates', hidden: !(SURFACE && crates) })
  clothCrates.addBinding(settings, 'byNormal', { label: 'by the normal' }).on('change', applySolver)
  clothCrates
    .addBinding(settings, 'softLanding', { label: 'soft landing' })
    .on('change', applySolver)
  clothCrates.addBinding(settings, 'tethers', { label: 'tethers' }).on('change', applySolver)
  clothCrates
    .addBinding(settings, 'slack', { label: 'slack', min: 1, max: 1.2, step: 0.01 })
    .on('change', applySolver)
  clothCrates
    .addBinding(settings, 'taut', { label: 'taut from', min: 0.8, max: 1, step: 0.01 })
    .on('change', applySolver)
  clothCrates
    .addBinding(settings, 'clothRest', { label: 'cloth rest', min: 0, max: 1, step: 0.05 })
    .on('change', applySolver)
  // The springs: only on a page with ropes.
  const springFolder = pane.addFolder({ title: 'Springs', hidden: !SPRINGS })
  springFolder
    .addBinding(settings, 'springRounds', {
      label: 'rounds',
      min: 1,
      max: MAX_SPRING_ROUNDS,
      step: 1,
    })
    .on('change', applySolver)
  springFolder
    .addBinding(settings, 'give', { label: 'give, mm/N', min: 0, max: 2, step: 0.01 })
    .on('change', applySolver)
  springFolder
    .addBinding(settings, 'damping', { label: 'damping ζ', min: 0, max: 1, step: 0.05 })
    .on('change', applySolver)
  springFolder
    .addBinding(settings, 'drag', { label: 'drag, 1/s', min: 0, max: 5, step: 0.1 })
    .on('change', applySolver)
  springFolder
    .addBinding(settings, 'links', {
      label: 'links',
      options: MESH
        ? { 'along the edges': 8, 'and against folding': 12 }
        : {
            'along the sides, 4': 4,
            'and the diagonals, 8': 8,
            'and against folding, 12': 12,
          },
      hidden: !CLOTH,
    })
    .on('change', restart)
  springFolder
    .addBinding(settings, 'bendGive', {
      label: 'fold give, mm/N',
      min: 0,
      max: 20 * SCALE,
      step: 0.1 * SCALE,
      hidden: !CLOTH,
    })
    .on('change', applySolver)
  springFolder
    .addBinding(settings, 'cloth', {
      label: 'drawn as',
      options: {
        particles: 'particles',
        'a surface': 'surface',
        'a slab, with a thickness': 'slab',
        wires: 'wires',
      },
      hidden: !CLOTH || MESH, // the T-shirt has its own, in its folder
    })
    .on('change', redraw)
  springFolder
    .addBinding(settings, 'rope', {
      label: 'drawn as',
      options: { particles: 'particles', boxes: 'box', cylinders: 'cylinder', planes: 'plane' },
      hidden: !ROPES,
    })
    .on('change', redraw)
  springFolder
    .addBinding(settings, 'ropeWires', { label: 'wires', hidden: !ROPES })
    .on('change', redraw)
  springFolder
    .addBinding(settings, 'thickness', {
      label: 'thickness, m',
      min: 0.01,
      max: 0.5,
      step: 0.01,
      hidden: (!CLOTH && !ROPES) || MESH,
    })
    .on('change', () => {
      for (const each of clothViews) each.thickness.value = settings.thickness
      if (ropeView) ropeView.thickness.value = settings.thickness
    })
  // The drift: only on a page with one.
  const driftFolder = pane.addFolder({ title: 'Drift', hidden: !DRIFT })
  driftFolder.addBinding(settings, 'drift', { label: 'push, m/s²', min: 0, max: 10, step: 0.1 })
  driftFolder.addBinding(settings, 'driftScale', {
    label: 'currents, rad/m',
    min: 0.05 / SCALE,
    max: 2 / SCALE,
    step: 0.05 / SCALE,
  })
  // What the pointer does: only on a page with cloths.
  const pointerFolder = pane.addFolder({ title: 'Pointer', hidden: !CLOTH })
  pointerFolder
    .addBinding(settings, 'pointer', {
      label: 'it',
      options: { 'pushes, with a ball': 'push', 'grabs and drags': 'grab' },
    })
    .on('change', () => {
      letGo()
      ballFolder.hidden = settings.pointer === 'grab'
      reach.hidden = pull.hidden = settings.pointer !== 'grab'
    })
  const reach = pointerFolder.addBinding(settings, 'reach', {
    label: 'reach, m',
    min: 0.2 * SCALE,
    max: 4 * SCALE,
    step: 0.1 * SCALE,
    hidden: settings.pointer !== 'grab',
  })
  const pull = pointerFolder.addBinding(settings, 'pull', {
    label: 'pull',
    min: 0.05,
    max: 1,
    step: 0.05,
    hidden: settings.pointer !== 'grab',
  })
  const ballFolder = pane.addFolder({ title: 'Ball', hidden: settings.pointer === 'grab' })
  const ballSlider = ballFolder.addBinding(settings, 'ball', {
    label: 'radius',
    min: 0.3,
    max: 3,
    step: 0.1,
  })
  // A large cloth wants a large ball: the slider goes up to a third of the cloth's height, 3 m at
  // least. Called at every restart, since the cloth changes size with the count of particles.
  fitBallSlider = () => {
    const most = CLOTH
      ? Math.max(3, Math.round((patchesOf(settings.particles)[0].rows * DIAMETER) / 3))
      : 3
    ;(ballSlider as unknown as { max: number }).max = most
    if (settings.ball > most) {
      settings.ball = most
      ballSlider.refresh()
    }
  }
  fitBallSlider()
  const numbers = pane.addFolder({ title: 'Numbers' })
  const fps = numbers.addBlade({ view: 'fpsgraph', label: 'fps', rows: 2 }) as FpsGraphBladeApi
  numbers.addBinding(stats, 'gpu', {
    label: 'GPU step',
    readonly: true,
    format: (v) => (Number.isNaN(v) ? 'n/a' : `${v.toFixed(2)} ms`),
  })
  // What three.js spends drawing a frame, all its passes added up, on the same clock.
  numbers.addBinding(stats, 'draw', {
    label: 'GPU draw',
    readonly: true,
    format: (v) => (Number.isNaN(v) ? 'n/a' : `${v.toFixed(2)} ms`),
  })
  // How much longer than at rest the springs are: all of them on average, and the worst one.
  numbers.addBinding(stats, 'stretch', {
    label: 'stretch',
    readonly: true,
    hidden: !SPRINGS,
    format: (v) => (Number.isNaN(v) ? '…' : `${v.toFixed(2)}%`),
  })
  numbers.addBinding(stats, 'worst', {
    label: 'worst',
    readonly: true,
    hidden: !SPRINGS,
    format: (v) => (Number.isNaN(v) ? '…' : `${v.toFixed(2)}%`),
  })
  // ---- the GPU's numbers ---------------------------------------------------------------------------
  // Every SAMPLE_EVERY frames one step, all its substeps, is timed on the GPU clock, into a buffer
  // JavaScript can read when the GPU is done.
  const stamps = hasClock ? device.createQuerySet({ type: 'timestamp', count: 2 }) : undefined
  const resolved = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
  })
  const readback = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  })
  let reading = false
  // The stretch of the springs: the positions and the properties, where the names are, copied at
  // the same moment, since the rows change from one substep to the next. A particle is found by
  // its name, and each spring's length measured against its rest length.
  let stretching = false
  async function readStretch(sim: Simulation) {
    if (stretching || !sim.propertiesBuffer || !sim.springs.length) return
    stretching = true
    const size = sim.particleCount * 16
    const back = device.createBuffer({
      size: 2 * size,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(sim.positionBuffer, 0, back, 0, size)
    encoder.copyBufferToBuffer(sim.propertiesBuffer, 0, back, size, size)
    device.queue.submit([encoder.finish()])
    await back.mapAsync(GPUMapMode.READ)
    const both = new Float32Array(back.getMappedRange().slice(0))
    back.destroy()
    stretching = false
    if (sim !== simulation) return // restarted meanwhile
    const rowOf = new Uint32Array(sim.particleCount)
    for (let row = 0; row < sim.particleCount; row++)
      rowOf[both[(sim.particleCount + row) * 4 + 1]] = row
    let sum = 0
    let worst = 0
    for (const [a, b, rest] of sim.springs) {
      const i = rowOf[a] * 4
      const j = rowOf[b] * 4
      const far = Math.hypot(
        both[i] - both[j],
        both[i + 1] - both[j + 1],
        both[i + 2] - both[j + 2],
      )
      const longer = (far / rest - 1) * 100
      sum += longer
      worst = Math.max(worst, longer)
    }
    stats.stretch = sum / sim.springs.length
    stats.worst = worst
  }
  // For a test with no screen: with ?fold=5 or ?drop=0.07, and &report=<address>, every 15 steps
  // (?every=1: at every step) the positions and the names are read back, as readStretch does,
  // and a line is sent there. About the particles of the cloths, in a grid of cells a diameter
  // wide: the closest two that no spring joins, and how many such pairs are closer than a radius.
  // The highest particle. And with ?drop=, over the cube: in each of 9 by 9 columns, how many
  // cloths lie there and how high the top one is, as a part of the height of as many layers of
  // touching spheres; the middle column's is sent.
  let foldSteps = 0
  let foldBusy = false
  let joined: Set<number> | undefined
  async function watchFold(sim: Simulation, steps: number) {
    const report = address.get('report')
    if (!(FOLD || DROP) || !report || !sim.propertiesBuffer) return
    foldSteps += steps
    const every = Number(address.get('every')) || 15
    if (foldBusy || foldSteps % every >= steps) return
    foldBusy = true
    const at = foldSteps
    const n = sim.particleCount
    const size = n * 16
    const back = device.createBuffer({
      size: 2 * size,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(sim.positionBuffer, 0, back, 0, size)
    encoder.copyBufferToBuffer(sim.propertiesBuffer, 0, back, size, size)
    device.queue.submit([encoder.finish()])
    await back.mapAsync(GPUMapMode.READ)
    const both = new Float32Array(back.getMappedRange().slice(0))
    back.destroy()
    joined ??= new Set(sim.springs.map(([a, b]) => Math.min(a, b) * n + Math.max(a, b)))
    const inCloths = n - PROPS.length // the names under this are particles of a cloth
    const nameOf = (row: number) => both[(n + row) * 4 + 1]
    const cells = new Map<number, number[]>()
    const cellOf = (row: number, dx = 0, dy = 0, dz = 0) =>
      (Math.floor(both[row * 4] / DIAMETER) + dx + 512) * 1048576 +
      (Math.floor(both[row * 4 + 1] / DIAMETER) + dy + 512) * 1024 +
      (Math.floor(both[row * 4 + 2] / DIAMETER) + dz + 512)
    let top = 0
    let bad = 0
    for (let row = 0; row < n; row++) {
      if (nameOf(row) >= inCloths) continue
      if (!Number.isFinite(both[row * 4] + both[row * 4 + 1] + both[row * 4 + 2])) {
        bad++
        continue
      }
      top = Math.max(top, both[row * 4 + 1])
      const key = cellOf(row)
      const list = cells.get(key)
      if (list) list.push(row)
      else cells.set(key, [row])
    }
    let closest = Number.POSITIVE_INFINITY
    let under = 0
    for (const [, list] of cells)
      for (const i of list)
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dz = -1; dz <= 1; dz++)
              for (const j of cells.get(cellOf(i, dx, dy, dz)) ?? []) {
                if (j <= i) continue
                const far = Math.hypot(
                  both[i * 4] - both[j * 4],
                  both[i * 4 + 1] - both[j * 4 + 1],
                  both[i * 4 + 2] - both[j * 4 + 2],
                )
                if (far >= DIAMETER) continue
                const [a, b] = [nameOf(i), nameOf(j)]
                if (joined.has(Math.min(a, b) * n + Math.max(a, b))) continue
                if (far < RADIUS) under++
                closest = Math.min(closest, far)
              }
    // Over the cube: the cloths in each column, and how high the top one is.
    let height: number | undefined
    let layers: number | undefined
    if (DROP) {
      const each = settings.side ** 2
      const cubeTop = DROP_CUBE.center[1] + DROP_CUBE.side / 2
      const inset = DROP_CUBE.side / 2 - RADIUS
      const columns: { lying: Set<number>; top: number }[] = []
      for (let a = 0; a < 9; a++)
        for (let b = 0; b < 9; b++) columns.push({ lying: new Set(), top: 0 })
      for (let row = 0; row < n; row++) {
        const name = nameOf(row)
        if (name >= inCloths) continue
        // the columns this particle is within three quarters of a diameter of
        const u = ((both[row * 4] - DROP_CUBE.center[0] + inset) / (2 * inset)) * 8
        const v = ((both[row * 4 + 2] - DROP_CUBE.center[2] + inset) / (2 * inset)) * 8
        const reach = ((0.75 * DIAMETER) / (2 * inset)) * 8
        for (let a = Math.max(Math.ceil(u - reach), 0); a <= Math.min(u + reach, 8); a++)
          for (let b = Math.max(Math.ceil(v - reach), 0); b <= Math.min(v + reach, 8); b++) {
            const column = columns[a * 9 + b]
            column.lying.add(Math.floor(name / each))
            column.top = Math.max(column.top, both[row * 4 + 1])
          }
      }
      const parts = columns
        .filter((column) => column.lying.size > 0)
        .map((column) => (column.top - cubeTop) / (RADIUS + (column.lying.size - 1) * DIAMETER))
        .sort((x, y) => x - y)
      height = parts[Math.floor(parts.length / 2)]
      layers = Math.max(...columns.map((column) => column.lying.size))
    }
    foldBusy = false
    await fetch(report, {
      method: 'POST',
      body: JSON.stringify({ step: at, radius: RADIUS, closest, under, top, bad, height, layers }),
    })
  }
  function read() {
    reading = true
    readback.mapAsync(GPUMapMode.READ).then(() => {
      const [begin, end] = new BigUint64Array(readback.getMappedRange(), 0, 2)
      readback.unmap()
      reading = false
      if (end > begin) {
        const ms = Number(end - begin) / 1e6
        stats.gpu = Number.isNaN(stats.gpu) ? ms : 0.7 * stats.gpu + 0.3 * ms
      }
    }, showError)
  }

  restart()
  // The page of the T-shirt opens on the model, and waits.
  if (MODEL) pause(true)

  // ?profile=120 in the address: once ?after=600 steps have run, time every shader of the next 120
  // steps on the GPU clock, each in a pass of its own, and write under the title how many ms of a
  // step each one takes, on average. Shaders with the same name are added up: the three of the
  // sum, the six rounds.
  const profileSteps = hasClock && query.has('profile') ? Number(query.get('profile')) || 120 : 0
  const profileAfter = Number(query.get('after')) || 600
  const profileClock = profileSteps
    ? device.createQuerySet({ type: 'timestamp', count: 2 * MAX_PASSES })
    : undefined
  const profileResolved = device.createBuffer({
    size: 16 * MAX_PASSES,
    usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
  })
  const profiled = {
    sent: 0,
    read: 0,
    ms: new Map<string, number>(),
    whole: Number.NaN, // a step in one pass, as the panel showed it just before
  }
  /** The positions as they are now, read back from the GPU: x, y, z and 1 / mass each. */
  async function positionsOf(sim: Simulation) {
    const size = sim.particleCount * 16
    const back = device.createBuffer({
      size,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(sim.positionBuffer, 0, back, 0, size)
    device.queue.submit([encoder.finish()])
    await back.mapAsync(GPUMapMode.READ)
    const p = new Float32Array(back.getMappedRange().slice(0))
    back.destroy()
    return p
  }

  /**
   * How still the particles are: how far each one goes in about a second, as a speed. Not with
   * the particles kept in order, which moves them to other rows between the two readings.
   */
  async function rest(sim: Simulation) {
    const from = sim.substepCount
    const before = await positionsOf(sim)
    while (sim.substepCount < from + 60 * settings.substeps)
      await new Promise((done) => setTimeout(done, 50))
    const after = await positionsOf(sim)
    const seconds = ((sim.substepCount - from) / settings.substeps) * STEP
    let fast = 0
    let slow = 0
    let fastest = 0
    let height = 0
    for (let i = 0; i < sim.particleCount; i++) {
      const speed =
        Math.hypot(
          after[i * 4] - before[i * 4],
          after[i * 4 + 1] - before[i * 4 + 1],
          after[i * 4 + 2] - before[i * 4 + 2],
        ) / seconds
      if (speed > 0.1) fast++
      if (speed > 0.01) slow++
      fastest = Math.max(fastest, speed)
      height += after[i * 4 + 1] / sim.particleCount
    }
    return (
      `rest: over ${seconds.toFixed(2)} s, ${fast} particles faster than 10 cm/s, ${slow} faster ` +
      `than 1 cm/s, the fastest at ${(100 * fastest).toFixed(1)} cm/s, mean height ${height.toFixed(4)} m`
    )
  }

  /**
   * How deep the particles are into each other now: the positions are read back, and every pair
   * closer than a diameter is measured in JavaScript, with a grid of its own.
   */
  async function overlaps(sim: Simulation) {
    // The positions and, with sizes, the properties, copied at the same moment: kept in order, the
    // particles change rows from one substep to the next.
    const size = sim.particleCount * 16
    const back = device.createBuffer({
      size: 2 * size,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(sim.positionBuffer, 0, back, 0, size)
    if (sim.propertiesBuffer) encoder.copyBufferToBuffer(sim.propertiesBuffer, 0, back, size, size)
    device.queue.submit([encoder.finish()])
    await back.mapAsync(GPUMapMode.READ)
    const both = new Float32Array(back.getMappedRange().slice(0))
    back.destroy()
    const p = both.subarray(0, sim.particleCount * 4)
    const sized = sim.propertiesBuffer !== undefined
    const radiusOf = (i: number) => (sized ? both[(sim.particleCount + i) * 4] : RADIUS)
    const cellOf = (i: number, a: number) => Math.floor(p[i * 4 + a] / DIAMETER) + 4096
    const key = (x: number, y: number, z: number) => (x * 8192 + y) * 8192 + z
    const grid = new Map<number, number[]>()
    for (let i = 0; i < sim.particleCount; i++) {
      const k = key(cellOf(i, 0), cellOf(i, 1), cellOf(i, 2))
      const cell = grid.get(k)
      if (cell) cell.push(i)
      else grid.set(k, [i])
    }
    let touching = 0
    let deep = 0
    let deepest = 0
    let half = 0 // pairs deeper than half the smaller radius
    let share = 0 // the deepest, as a share of the smaller radius
    for (let i = 0; i < sim.particleCount; i++)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++)
            for (const j of grid.get(
              key(cellOf(i, 0) + dx, cellOf(i, 1) + dy, cellOf(i, 2) + dz),
            ) ?? []) {
              if (j <= i) continue
              const depth =
                radiusOf(i) +
                radiusOf(j) -
                Math.hypot(
                  p[i * 4] - p[j * 4],
                  p[i * 4 + 1] - p[j * 4 + 1],
                  p[i * 4 + 2] - p[j * 4 + 2],
                )
              if (depth <= 0) continue
              touching++
              // deep: by more than a tenth of the smaller radius, 1 cm with one size
              const smaller = Math.min(radiusOf(i), radiusOf(j))
              if (depth > 0.1 * smaller) deep++
              if (depth > 0.5 * smaller) half++
              share = Math.max(share, depth / smaller)
              deepest = Math.max(deepest, depth)
            }
    return (
      `overlaps: ${touching} pairs closer than ${sized ? 'their two radii' : 'a diameter'}, ${deep} of them by more than ` +
      `${sized ? 'a tenth of the smaller radius' : `${RADIUS * 10} cm`}, the deepest by ${(deepest * 100).toFixed(1)} cm${sized ? `, ${half} by more than half of it, at most ${(share * 100).toFixed(0)}% of it` : ''}`
    )
  }

  /** Reads the clock entries of one step. */
  async function readProfile(back: GPUBuffer, names: string[]) {
    await back.mapAsync(GPUMapMode.READ)
    const data = back.getMappedRange()
    const times = new BigUint64Array(data, 0, 2 * names.length)
    names.forEach((name, k) => {
      const ms = Number(times[2 * k + 1] - times[2 * k]) / 1e6
      profiled.ms.set(name, (profiled.ms.get(name) ?? 0) + ms)
    })
    back.destroy()
    if (++profiled.read < profileSteps) return
    const total = [...profiled.ms.values()].reduce((a, b) => a + b, 0) / profileSteps
    const lines = [
      `profile ${settings.cells}: ${settings.particles} particles, ${profileSteps} steps after ` +
        `${profileAfter}, ${settings.substeps} substeps, margin ${margin()} m, cells of ${cellWidth()} m${query.has('hash') ? `, hash ${query.get('hash')}` : ''}${settings.cells === 'table' ? `, ${slotsEach} slots each` : ''}${IN_ORDER ? ', particles in order' : ''}`,
      ...[...profiled.ms].map(
        ([name, ms]) =>
          `${name.padEnd(8)} ${(ms / profileSteps).toFixed(3).padStart(7)} ms  ` +
          `${((100 * ms) / profileSteps / total).toFixed(0).padStart(3)}%`,
      ),
      `${'total'.padEnd(8)} ${total.toFixed(3).padStart(7)} ms`,
      `a step in one pass, just before: ${profiled.whole.toFixed(2)} ms`,
      simulation ? await overlaps(simulation) : '',
      simulation && !IN_ORDER ? await rest(simulation) : '',
    ]
    const note = document.createElement('pre')
    note.id = 'profile'
    note.textContent = lines.join('\n')
    document.querySelector('.crumb')?.append(note)
  }

  // ?drawtime=60 in the address: once ?after=600 steps have run, read 60 times how long a frame's
  // drawing takes on the GPU clock, and write under the title the middle one of them, with the
  // lowest and the highest. To compare the ways of drawing, one page load each.
  const drawReadings = hasClock && query.has('drawtime') ? Number(query.get('drawtime')) || 60 : 0
  const drawTimes: number[] = []
  function reportDrawTimes() {
    const sorted = [...drawTimes].sort((a, b) => a - b)
    const size = renderer.getDrawingBufferSize(new Vector2())
    const note = document.createElement('pre')
    note.id = 'drawtime'
    note.textContent =
      `drawtime: draw ${settings.draw}, shadows ${shadowed() ? `${settings.shadows}, map ${stage.mapSize}` : 'off'}, ` +
      `${settings.particles} particles, canvas ${size.x} × ${size.y}: ` +
      `median ${sorted[sorted.length >> 1].toFixed(2)} ms, from ${sorted[0].toFixed(2)} to ` +
      `${sorted[sorted.length - 1].toFixed(2)}, ${sorted.length} readings`
    document.querySelector('.crumb')?.append(note)
  }

  let last: number | undefined
  let frame = 0
  let drawn = 0
  let timing = false
  renderer.setAnimationLoop((now) => {
    fps.begin()
    const dt = last === undefined ? 0 : Math.min((now - last) / 1000, 0.1)
    last = now
    orbit.update()
    if (!paused) followTilt(dt)
    if (simulation) {
      const sim = simulation
      // A fixed step of 1/60 s: as many as real time asks, two per frame at most.
      if (!paused) owed += dt
      let steps = 0
      while (owed >= STEP && steps < MAX_STEPS_PER_FRAME) {
        owed -= STEP
        steps++
      }
      if (owed >= STEP) owed = 0 // the GPU cannot keep up: slow down rather than pile up
      moveBall(steps, sim.substeps, settings.ball)
      moveHand(steps, sim.substeps)
      if (DRIFT)
        sim.setDrift((sim.substepCount / sim.substeps) * STEP, settings.drift, settings.driftScale)
      const sample = steps > 0 && !reading && frame++ % SAMPLE_EVERY === 0
      // the first step of this frame is profiled, if ?profile asks and the wait is over
      const profile =
        profileClock &&
        steps > 0 &&
        profiled.sent < profileSteps &&
        sim.substepCount >= profileAfter * sim.substeps
          ? { clock: profileClock, names: [] as string[] }
          : undefined
      if (profile && profiled.sent++ === 0) profiled.whole = stats.gpu
      // On a page with crates the step is not timed by the GPU clock: with their passes between
      // the pass where the clock starts and the one where it stops, Chrome on a Mac lost the device
      // at the start about one time in two ("Metal command buffer failed: Insufficient Memory").
      // Without the clock, never in 12 starts. The panel then shows no GPU step.
      const encoder = device.createCommandEncoder()
      for (let s = 0; s < steps; s++)
        sim.encode(
          encoder,
          ballPath,
          s * sim.substeps,
          sample && s === 0 && !profile && !crates ? stamps : undefined,
          s === 0 ? profile : undefined,
        )
      let profileBack: GPUBuffer | undefined
      if (profile) {
        const size = 16 * profile.names.length
        profileBack = device.createBuffer({
          size,
          usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
        })
        encoder.resolveQuerySet(profile.clock, 0, 2 * profile.names.length, profileResolved, 0)
        encoder.copyBufferToBuffer(profileResolved, 0, profileBack, 0, size)
      }
      if (sample && stamps) {
        encoder.resolveQuerySet(stamps, 0, 2, resolved, 0)
        encoder.copyBufferToBuffer(resolved, 0, readback, 0, 16)
      }
      device.queue.submit([encoder.finish()])
      if (sample && stamps) read()
      if (crates && steps > 0) reportCrates(steps, sim)
      if (steps > 0) watchParticles(sim, steps)
      if (steps > 0) watchFold(sim, steps).catch(showError)
      if (sample) readStretch(sim).catch(showError)
      // the copy the hand picks from, while it holds nothing
      if (settings.pointer === 'grab' && holding === undefined) readCopy(sim).catch(showError)
      if (profile && profileBack) readProfile(profileBack, profile.names).catch(showError)
    }
    // Same queue, same order: the steps sent above run before this drawing reads the positions.
    if (deferred()) stage.render(camera)
    else if (forward()) stage.renderForward(camera)
    else renderer.render(scene, camera)
    // Every SAMPLE_EVERY frames, ask three.js how long its passes took on the GPU: all the passes
    // of the last frame, added up. With ?drawtime, once the wait is over, at every frame it can.
    const measuring =
      drawTimes.length < drawReadings &&
      simulation !== undefined &&
      simulation.substepCount >= profileAfter * simulation.substeps
    if (hasClock && !timing && (measuring || drawn++ % SAMPLE_EVERY === 0)) {
      timing = true
      renderer.resolveTimestampsAsync('render').then((ms) => {
        timing = false
        if (typeof ms !== 'number' || !(ms > 0)) return
        stats.draw = Number.isNaN(stats.draw) ? ms : 0.7 * stats.draw + 0.3 * ms
        if (measuring && drawTimes.push(ms) === drawReadings) reportDrawTimes()
      }, showError)
    }
    fps.end()
  })
}

start().catch(showError)
