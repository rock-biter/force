// Every joint in one place, a place to play in: each stand shows one type, and each type has its
// color. A ball joint holds the links of a chain, and the shoulders of the dolls; a distance is a
// rod, a rope or a spring; a hinge turns a wheel by itself and shuts two doors; a slider is a lift;
// a fixed joint is a weld, that breaks; and a rope of particles is tied to a seat.
//
// A `Joint` (decision 136) holds two bodies, or one and the world. It is told where it is once, in
// the world, as its bodies stand when it enters. Joints come and go while the world runs: the
// shelf that breaks is welded again, and the pointer holds a body with a joint of its own.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it. What is
// not physics (the three.js scene, how joints are drawn, which body the pointer is on, the test
// with no screen) is in ../kit.

import {
  Body,
  type BodyOptions,
  Compound,
  Ground,
  Joint,
  type JointOptions,
  Material,
  type Quat,
  Rope,
  requestGPUDevice,
  type Vec3,
  World,
} from 'force-gpu'
import {
  CanvasTexture,
  Color,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three/webgpu'
import { Pane } from 'tweakpane'
import { RopeView } from '../debug/rope.js'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { type Holding, holdWith } from '../kit/hold.js'
import { jointsView, type Mark, type Pose } from '../kit/joints-view.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage, type Stage } from '../kit/stage.js'

const ROPE = 0.03 // meters, the radius of a particle of the ropes
const COLORS = {
  ball: 0xf2b400,
  distance: 0x2f7de1,
  hinge: 0xe4572e,
  slider: 0x2f9e55,
  fixed: 0x9055d6,
  rope: 0xb98a55,
}
const settings = {
  wheel: 0.5, // how fast the wheel turns, in radians a second
  lift: 0.7, // how fast the lift goes, in meters a second
  dolls: 3,
  weld: 900, // newton meters: what a weld of the shelf holds, before it breaks
  joints: true, // drawn or not
}

// What things are made of, here only for their color: see `palette` in ../kit/bodies-view.ts. A
// world numbers its materials as they are given: its own is 0, that of its particles 1.
const [frame, iron, wood, skin] = [0, 0, 0, 0].map(() => new Material({ friction: 0.6 }))
const PALETTE = [
  [0.5, 0.5, 0.5],
  [0.5, 0.5, 0.5],
  [0.16, 0.18, 0.22], // the frames, that never move
  [0.05, 0.055, 0.07], // iron
  [0.62, 0.47, 0.31], // wood
  [0.82, 0.72, 0.62], // the dolls
] as const

const bar = (size: Vec3, position: Vec3, turn?: Quat) => ({ shape: { box: size }, position, turn })
const about = ([x, y, z]: Vec3, angle: number): Quat => {
  const s = Math.sin(angle / 2)
  return [x * s, y * s, z * s, Math.cos(angle / 2)]
}
/** A frame to hang things from: two posts `wide` apart along x or z, and a beam on top. */
const gantry = (wide: number, high: number, along: 'x' | 'z') => {
  const at = (far: number, y: number): Vec3 => (along === 'x' ? [far, y, 0] : [0, y, far])
  return new Compound([
    bar([0.12, high, 0.12], at(-wide / 2, high / 2)),
    bar([0.12, high, 0.12], at(wide / 2, high / 2)),
    bar(along === 'x' ? [wide + 0.12, 0.12, 0.12] : [0.12, 0.12, wide + 0.12], at(0, high + 0.06)),
  ])
}
const CRANE = gantry(2.6, 3.2, 'z')
const RAIL = gantry(2.6, 2.4, 'x')
const SWING = gantry(1.5, 2.4, 'x')
const DOOR = gantry(1.44, 1.5, 'x')
const LIFT = new Compound([
  bar([0.1, 3, 0.1], [0, 1.5, -0.62]),
  bar([1.2, 0.08, 0.5], [0, 0.04, -0.8]),
])
const SPOKES = 6
const WHEEL_RADIUS = 1.35
const WHEEL = new Compound(
  [0, 1, 2].map((k) =>
    bar([2 * WHEEL_RADIUS, 0.09, 0.09], [0, 0, 0], about([0, 0, 1], (k * Math.PI) / 3)),
  ),
)
const STAND = new Compound([
  bar([0.16, 2.3, 0.16], [0, 1.15, -0.4]),
  bar([1, 0.1, 0.8], [0, 0.05, -0.5]),
])
// a basket open above: a floor and four sides
const BASKET = new Compound([
  bar([0.5, 0.04, 0.36], [0, 0, 0]),
  bar([0.04, 0.2, 0.36], [-0.23, 0.12, 0]),
  bar([0.04, 0.2, 0.36], [0.23, 0.12, 0]),
  bar([0.42, 0.2, 0.04], [0, 0.12, -0.16]),
  bar([0.42, 0.2, 0.04], [0, 0.12, 0.16]),
])
const COMPOUNDS = [CRANE, RAIL, SWING, DOOR, LIFT, WHEEL, STAND, BASKET]

/** Where each stand is, on the floor, and what is written in front of it. */
const STANDS: Record<string, { at: Vec3; text: string; color: number }> = {
  chain: { at: [-4.4, 0, -2.6], text: 'ball', color: COLORS.ball },
  wheel: { at: [0.2, 0, -2.6], text: 'hinge, with a motor', color: COLORS.hinge },
  lift: { at: [4.2, 0, -2.6], text: 'slider', color: COLORS.slider },
  hung: { at: [-4.6, 0, 1.6], text: 'distance', color: COLORS.distance },
  swing: { at: [-1.7, 0, 1.6], text: 'rope', color: COLORS.rope },
  doors: { at: [0.9, 0, 1.6], text: 'hinge, with a spring', color: COLORS.hinge },
  shelf: { at: [3.3, 0, 1.6], text: 'fixed', color: COLORS.fixed },
}

/** What the scene keeps of itself, to move it on. */
interface Scene {
  marks: Mark[]
  /** The bodies that can be picked up. */
  loose: Body[]
  wheel: Joint
  lift: Joint
  shelf: Shelf
}

/** Puts everything in the world. */
function furnish(world: World): Scene {
  const marks: Mark[] = []
  const loose: Body[] = []

  /** A body, and how it stands: `at` is where it is, for a compound where its parts are given from. */
  const add = (options: BodyOptions & { position: Vec3 }): Pose => {
    let { position, turn } = options
    if ('compound' in options.shape) {
      const { center } = options.shape.compound
      position = position.map((v, k) => v + center[k]) as unknown as Vec3
      turn = options.shape.compound.turn
    }
    const body = world.add(new Body({ ...options, position, turn }))
    if (options.type !== 'fixed') loose.push(body)
    return { body, position, turn }
  }
  const stand = (compound: Compound, at: Vec3) =>
    add({ type: 'fixed', shape: { compound }, position: at, material: frame })
  /** A joint, and the mark that shows it, in the color of its type. */
  const join: Join = (options, a, b, look = {}) => {
    const joint = world.add(new Joint({ ...options, a: a.body, b: b.body } as JointOptions))
    marks.push(markOf(options, joint, a, b, look))
    return joint
  }
  const from = (name: keyof typeof STANDS, x: number, y: number, z: number): Vec3 => {
    const { at } = STANDS[name]
    return [at[0] + x, y, at[2] + z]
  }

  // Ball: a chain hung from a crane and let go level, with a weight that knocks down a wall. Each
  // link is held to the one before by a point; and a `distance` from the hook to the weight keeps
  // it from going farther than the chain is long, however heavy it is.
  const LINK = 0.2
  const LINKS = 10
  const crane = stand(CRANE, STANDS.chain.at)
  const hook = from('chain', 0, 3.2, 0)
  let before = crane
  for (let k = 0; k <= LINKS; k++) {
    const last = k === LINKS
    const at: Vec3 = [hook[0] + k * LINK, hook[1], hook[2]]
    const next = add({
      shape: last ? { ball: 0.28 } : { capsule: [0.035, LINK - 0.07] },
      position: [at[0] + (last ? 0.28 : LINK / 2), at[1], at[2]],
      turn: about([0, 0, 1], Math.PI / 2),
      mass: last ? 80 : 0.6,
      material: iron,
    })
    join({ type: 'ball', at }, before, next, { radius: 0.055 })
    before = next
  }
  world.add(
    new Joint({
      type: 'distance',
      a: crane.body,
      b: before.body,
      from: hook,
      to: before.position,
      limits: [0, LINKS * LINK + 0.28],
    }),
  )
  for (let k = 0; k < 15; k++) {
    const row = Math.floor(k / 3)
    add({
      shape: { box: [0.2, 0.24, 0.42] },
      position: from(
        'chain',
        -0.6,
        0.12 + row * 0.24,
        ((k % 3) - 1 + (row % 2 ? 0.2 : -0.2)) * 0.43,
      ),
      density: 400,
      material: wood,
    })
  }

  // Hinge: a wheel that a motor turns, and a basket at the end of each spoke, hung from a hinge with
  // some friction, so that it does not swing for long.
  const post = stand(STAND, STANDS.wheel.at)
  const axle = from('wheel', 0, 2.15, 0)
  const wheel = add({ shape: { compound: WHEEL }, position: axle, mass: 40, material: wood })
  const motor = join(
    {
      type: 'hinge',
      at: axle,
      axis: [0, 0, 1],
      motor: { speed: settings.wheel, maxForce: 600 },
    },
    post,
    wheel,
    { radius: 0.07, reach: 0.34 },
  )
  for (let k = 0; k < SPOKES; k++) {
    const angle = (k * 2 * Math.PI) / SPOKES
    const [x, y] = [Math.cos(angle) * WHEEL_RADIUS, Math.sin(angle) * WHEEL_RADIUS]
    // in front of the wheel, so that the spokes go past what it carries
    const at: Vec3 = [axle[0] + x, axle[1] + y, axle[2] + 0.3]
    const basket = add({
      shape: { compound: BASKET },
      position: [at[0], at[1] - 0.42, at[2]],
      mass: 3,
      material: iron,
    })
    join({ type: 'hinge', at, axis: [0, 0, 1], friction: 0.5 }, wheel, basket, {
      radius: 0.035,
      reach: 0.32,
    })
    add({
      shape: k % 2 ? { ball: 0.12 } : { box: [0.2, 0.2, 0.2] },
      position: [at[0], at[1] - 0.26, at[2]],
      mass: 2,
      material: skin,
    })
  }

  // Slider: a lift. Its motor goes to a place and stays there; the page tells it another one.
  const tower = stand(LIFT, STANDS.lift.at)
  const floor = from('lift', 0, 0.2, 0)
  const lift = add({ shape: { box: [1.1, 0.1, 1.1] }, position: floor, mass: 30, material: wood })
  const slider = join(
    {
      type: 'slider',
      at: from('lift', 0, 0.2, -0.56),
      axis: [0, 1, 0],
      limits: [0, 2.3],
      motor: { speed: settings.lift, to: 0, maxForce: 3000 },
    },
    tower,
    lift,
    { radius: 0.05, to: { at: from('lift', 0, 2.6, -0.56), on: tower } },
  )
  for (let k = 0; k < 4; k++) {
    add({
      shape: k === 3 ? { ball: 0.16 } : { box: [0.32, 0.32, 0.32] },
      position: from(
        'lift',
        k === 2 || k === 3 ? 0 : k * 0.44 - 0.22,
        k < 2 ? 0.42 : 0.42 + (k - 1) * 0.36,
        0,
      ),
      density: 250,
      material: k === 3 ? skin : wood,
    })
  }

  // Distance: the same weight three times, on a rod, which keeps its length; on a rope, which has
  // only a longest one; and on a spring.
  const rail = stand(RAIL, STANDS.hung.at)
  const weights = [
    { x: -0.8, start: [0.5, 1.21], look: 'tube' as const, more: {} },
    { x: 0, start: [0.35, 2.2], look: 'tube' as const, more: { limits: [0, 1.4] as const } },
    {
      x: 0.8,
      start: [0, 1.7],
      look: 'coil' as const,
      more: { spring: { frequency: 0.9, damping: 0.02, to: 0.9 } },
    },
  ]
  for (const { x, start, look, more } of weights) {
    const weight = add({
      shape: { ball: 0.17 },
      position: from('hung', x, start[1], start[0]),
      mass: 10,
      material: iron,
    })
    const top = from('hung', x, 2.4, 0)
    join({ type: 'distance', from: top, to: weight.position, ...more }, rail, weight, {
      as: look,
      radius: look === 'coil' ? 0.09 : 0.02,
    })
  }

  // Ropes of particles, tied to a seat: each pulls the other. The seat starts pushed back.
  const seatAt = from('swing', 0, 0.75, 0.7)
  const seat = add({ shape: { box: [0.9, 0.06, 0.36] }, position: seatAt, mass: 6, material: wood })
  stand(SWING, STANDS.swing.at)
  for (const x of [-0.4, 0.4]) {
    const tied: Vec3 = [seatAt[0] + x, seatAt[1] + 0.03, seatAt[2]]
    const rope = new Rope({ from: from('swing', x, 2.4, 0), to: tied, mass: 0.02 })
    world.add(rope.pinStart().pinEnd(seat.body))
  }

  // Hinges again: two doors with a spring that shuts them. They start open.
  const doorway = stand(DOOR, STANDS.doors.at)
  for (const side of [-1, 1]) {
    const at = from('doors', side * 0.63, 0.75, 0)
    const open = side * 1.3 // radians
    const middle: Vec3 = [
      at[0] - side * Math.cos(open) * 0.3,
      at[1],
      at[2] + Math.sin(open) * side * 0.3,
    ]
    const door = add({
      shape: { box: [0.58, 1.2, 0.05] },
      position: middle,
      turn: about([0, 1, 0], open),
      mass: 8,
      material: wood,
    })
    join(
      {
        type: 'hinge',
        at,
        axis: [0, 1, 0],
        limits: [-open - 1.6, -open + 1.6],
        spring: { frequency: 0.5, damping: 0.12, to: -open },
      },
      doorway,
      door,
      { radius: 0.035, reach: 0.62 },
    )
  }

  // Fixed: a shelf of pieces welded one to the other, and crates that fall on it until it breaks.
  const shelf = new Shelf(world, add, from('shelf', 0, 0, 0), marks)

  // Dolls, that fall in the space left in front, five to a layer.
  const across = Math.min(settings.dolls, 5)
  for (let k = 0; k < settings.dolls; k++) {
    const x = ((k % 5) - (across - 1) / 2) * 1.7
    doll(add, join, [x, 0.6 + (k % 3) * 0.5 + Math.floor(k / 5) * 2.4, 3.9], k)
  }
  return { marks, loose, wheel: motor, lift: slider, shelf }
}

/** The mark of a joint: two points on its bodies, and how it is drawn between them. */
function markOf(
  options: Hold,
  joint: Joint,
  a: Pose,
  b: Pose,
  { reach = 0.1, ...look }: Look,
): Mark {
  const mark = { radius: 0.04, color: COLORS[options.type], there: () => !joint.broken, ...look }
  if (options.type === 'distance') {
    const from = { at: options.from ?? a.position, on: a }
    return { as: 'tube', from, to: { at: options.to ?? b.position, on: b }, ...mark }
  }
  const at = options.at ?? b.position
  if (options.type === 'ball')
    return { as: 'ball', from: { at, on: b }, to: { at, on: b }, ...mark }
  // the others: a pin along the axis, as long as twice its reach
  const axis = 'axis' in options ? options.axis : ([0, 1, 0] as const)
  const end = (s: number) => at.map((v, k) => v + axis[k] * s * reach) as unknown as Vec3
  return { as: 'tube', from: { at: end(-1), on: a }, to: { at: end(1), on: a }, ...mark }
}

type Add = (options: BodyOptions & { position: Vec3 }) => Pose
/** The options of a joint but for its bodies. */
type Hold = JointOptions extends infer Each
  ? Each extends unknown
    ? Omit<Each, 'a' | 'b'>
    : never
  : never
type Look = Partial<Mark> & { reach?: number }
type Join = (options: Hold, a: Pose, b: Pose, look?: Look) => Joint

/**
 * A doll of 11 parts: hinges with an end at the elbows and the knees, and balls at the waist, the
 * neck, the shoulders and the hips, which let an arm turn within a cone and twist only so far.
 */
function doll(add: Add, join: Join, at: Vec3, seed: number): void {
  const axis = new Vector3(Math.cos(seed * 2), 0, Math.sin(seed * 2))
  const tip = new Quaternion().setFromAxisAngle(axis, 0.5 + seed * 0.4)
  const level = tip.clone().multiply(new Quaternion(...about([0, 0, 1], Math.PI / 2))) // an arm lies along x
  const turned = (...v: Vec3) => new Vector3(...v).applyQuaternion(tip)
  const put = (x: number, y: number) =>
    turned(x, y, 0)
      .add(new Vector3(...at))
      .toArray()
  const part = (shape: BodyOptions['shape'], position: Vec3, mass: number, turn = tip) =>
    add({ shape, position, turn: turn.toArray(), mass, material: skin })
  const friction = 1.5 // newton meters: stiff enough not to flop
  const ball = (a: Pose, b: Pose, at: Vec3, axis: Vec3, cone: number, twist: number) =>
    join(
      { type: 'ball', at, axis: turned(...axis).toArray(), cone, twist: [-twist, twist], friction },
      a,
      b,
      { radius: 0.06 },
    )
  const hinge = (a: Pose, b: Pose, at: Vec3, axis: Vec3, limits: readonly [number, number]) =>
    join({ type: 'hinge', at, axis: turned(...axis).toArray(), limits, friction }, a, b, {
      radius: 0.03,
      reach: 0.09,
    })
  const pelvis = part({ box: [0.32, 0.2, 0.2] }, put(0, 1), 14)
  const chest = part({ box: [0.36, 0.36, 0.22] }, put(0, 1.32), 24)
  const head = part({ ball: 0.13 }, put(0, 1.67), 5)
  ball(pelvis, chest, put(0, 1.12), [0, 1, 0], 0.4, 0.4)
  ball(chest, head, put(0, 1.52), [0, 1, 0], 0.6, 0.8)
  for (const s of [-1, 1]) {
    const arm = part({ capsule: [0.05, 0.2] }, put(s * 0.35, 1.44), 2.5, level)
    const fore = part({ capsule: [0.045, 0.2] }, put(s * 0.65, 1.44), 1.8, level)
    const thigh = part({ capsule: [0.075, 0.28] }, put(s * 0.1, 0.7), 8)
    const shin = part({ capsule: [0.06, 0.28] }, put(s * 0.1, 0.28), 4)
    ball(chest, arm, put(s * 0.2, 1.44), [s, 0, 0], 1.4, 0.8)
    hinge(arm, fore, put(s * 0.5, 1.44), [0, s, 0], [-2.4, 0])
    ball(pelvis, thigh, put(s * 0.1, 0.92), [0, -1, 0], 0.9, 0.4)
    hinge(thigh, shin, put(s * 0.1, 0.49), [1, 0, 0], [0, 2.4])
  }
}

/** A shelf welded piece to piece, crates that fall on it, and a new start when it has broken. */
class Shelf {
  private static readonly PIECES = 4
  private readonly wall: Pose
  private readonly pieces: Pose[] = []
  private readonly crates: Pose[] = []
  private readonly welds: (Joint | undefined)[] = []
  private clock = 0
  private fallen = 0 // crates let go so far
  private broke = 0 // when, by the clock

  constructor(
    private readonly world: World,
    add: Add,
    private readonly at: Vec3,
    marks: Mark[],
  ) {
    this.wall = add({
      type: 'fixed',
      shape: { box: [0.2, 1.4, 0.7] },
      position: this.put(0, 0.7),
      material: frame,
    })
    for (let k = 0; k < Shelf.PIECES; k++) {
      this.pieces.push(
        add({
          shape: { box: [0.5, 0.1, 0.6] },
          position: this.put(0.35 + k * 0.5, 1.2),
          mass: 6,
          material: wood,
        }),
      )
      const at = this.put(0.1 + k * 0.5, 1.2)
      const on = this.pieces[k]
      // two bolts, that go when their weld breaks
      for (const z of [-0.2, 0.2]) {
        const bolt = (x: number): Vec3 => [at[0] + x, at[1], at[2] + z]
        marks.push({
          as: 'tube',
          from: { at: bolt(-0.07), on },
          to: { at: bolt(0.07), on },
          radius: 0.065,
          color: COLORS.fixed,
          there: () => this.welds[k] !== undefined && !this.welds[k]?.broken,
        })
      }
    }
    for (let k = 0; k < 3; k++) {
      this.crates.push(
        add({
          shape: { box: [0.34, 0.34, 0.34] },
          position: this.waiting(k),
          mass: 18,
          material: iron,
        }),
      )
    }
    this.weld()
  }

  private put(x: number, y: number): Vec3 {
    return [this.at[0] + x, y, this.at[2]]
  }
  /** Where crate k waits on the floor, behind the shelf, until its turn. */
  private waiting(k: number): Vec3 {
    return [this.at[0] + 0.5 + k * 0.5, 0.17, this.at[2] - 0.75]
  }

  /** Welds the pieces, one to the next and the first to the wall, where they are now. */
  private weld(): void {
    for (let k = 0; k < Shelf.PIECES; k++) {
      this.welds[k] = this.world.add(
        new Joint({
          type: 'fixed',
          a: (this.pieces[k - 1] ?? this.wall).body,
          b: this.pieces[k].body,
          at: this.put(0.1 + k * 0.5, 1.2),
          breakTorque: settings.weld,
        }),
      )
    }
  }

  /** Makes the welds hold so much, in newton meters. */
  hold(breakTorque: number): void {
    for (const weld of this.welds) weld?.set({ breakTorque })
  }

  /** A crate every two seconds; five seconds after a weld broke, all of it as at the start. */
  move(seconds: number): void {
    this.clock += seconds
    if (this.broke === 0) {
      if (this.welds.some((weld) => weld?.broken)) this.broke = this.clock
      else if (this.fallen < this.crates.length && this.clock > 2 + this.fallen * 2) {
        const crate = this.crates[this.fallen++]
        crate.body.place([this.at[0] + 1.75 - (this.fallen - 1) * 0.42, 1.9, this.at[2]])
      }
      return
    }
    if (this.clock < this.broke + 5) return
    for (const weld of this.welds) if (weld) this.world.remove(weld)
    for (const { body, position } of this.pieces) body.place(position)
    this.crates.forEach(({ body }, k) => {
      body.place(this.waiting(k))
    })
    this.weld()
    this.clock = 0
    this.fallen = 0
    this.broke = 0
  }
}

/** The name of a type of joint, painted on the floor in front of its stand. */
function sign(text: string, color: number): Mesh {
  const font = '700 92px ui-monospace, Menlo, monospace'
  const canvas = document.createElement('canvas')
  const draw = canvas.getContext('2d') as CanvasRenderingContext2D
  draw.font = font
  canvas.width = Math.ceil(draw.measureText(text).width) + 16
  canvas.height = 128
  draw.font = font // a canvas of another size forgets it
  draw.textAlign = 'center'
  draw.textBaseline = 'middle'
  draw.fillStyle = `#${new Color(color).multiplyScalar(0.75).getHexString()}`
  draw.fillText(text, canvas.width / 2, 64)
  const map = new CanvasTexture(canvas)
  map.anisotropy = 8
  const look = new MeshBasicNodeMaterial({ map, transparent: true, depthWrite: false })
  const mesh = new Mesh(new PlaneGeometry((canvas.width / 128) * 0.36, 0.36), look)
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  // the ropes are particles, so the world has a radius for them
  const world = new World({
    device,
    ground: new Ground(),
    particles: { radius: ROPE },
    substeps: 3,
  })
  let scene: Scene
  let time = 0
  let up = false
  const build = async (holding?: Holding) => {
    world.clear()
    time = 0
    up = false
    scene = furnish(world)
    holding?.join(world)
    await world.init()
  }
  /** What the page does as time goes by: it sends the lift up and down, and feeds the shelf. */
  const move = (seconds: number) => {
    time += seconds
    const wanted = time % 10 > 5
    if (wanted !== up) {
      up = wanted
      scene.lift.set({ motor: { speed: settings.lift, to: up ? 2.2 : 0, maxForce: 3000 } })
    }
    scene.shelf.move(seconds)
  }
  await build()
  if (await checked(world, move)) return

  const stage: Stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(8, 0, { walls: false }).lines)
  for (const { at, text, color } of Object.values(STANDS)) {
    const mesh = sign(text, color)
    mesh.position.set(at[0] + (text === 'fixed' ? 1 : 0), 0.005, at[2] + 1.25)
    stage.view.add(mesh)
  }
  const bodies = bodiesView(stage.renderer, world, {
    hand: false,
    palette: PALETTE,
    compounds: COMPOUNDS,
  })
  stage.view.add(bodies.group)
  let drawn: ReturnType<typeof jointsView> | undefined
  let ropes: RopeView | undefined
  const redraw = () => {
    bodies.again()
    if (drawn) stage.view.remove(drawn.group)
    drawn = jointsView(stage.renderer, world, scene.marks)
    drawn.group.visible = settings.joints
    stage.view.add(drawn.group)
    if (ropes) {
      stage.view.remove(ropes.mesh)
      ropes.dispose()
    }
    const { count = 0, buffer, registerBuffer } = world.particles ?? {}
    if (!buffer || !registerBuffer) return
    ropes = new RopeView(
      stage.renderer,
      { particleCount: count, positionBuffer: buffer, registerBuffer, length: count / 2 },
      new Color(COLORS.rope),
      'cylinder',
    )
    ropes.thickness.value = 2 * ROPE
    stage.view.add(ropes.mesh)
  }
  const holding = holdWith(stage, world, () => scene.loose)
  const narrow = window.innerWidth < window.innerHeight
  stage.look([0.4, 0.4, 0.2], narrow ? [0, 14, 20] : [0.4, 6.6, 10.6])
  const again = oneAtATime(async () => {
    await build(holding)
    redraw()
  }, showError)
  await again() // again, with what the pointer moves

  const pane = new Pane({ title: 'Joints', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'wheel', { label: 'wheel (rad/s)', min: -3, max: 3, step: 0.1 })
    .on('change', () => scene.wheel.set({ motor: { speed: settings.wheel, maxForce: 600 } }))
  pane.addBinding(settings, 'lift', { label: 'lift (m/s)', min: 0.1, max: 3, step: 0.1 })
  pane
    .addBinding(settings, 'weld', { label: 'weld (N·m)', min: 200, max: 3000, step: 50 })
    .on('change', () => scene.shelf.hold(settings.weld))
  pane.addBinding(settings, 'dolls', { min: 0, max: 20, step: 1 }).on('change', (event) => {
    if (event.last) again()
  })
  pane.addBinding(settings, 'joints', { label: 'show joints' }).on('change', () => {
    if (drawn) drawn.group.visible = settings.joints
  })
  pane.addButton({ title: 'restart' }).on('click', again)

  stage.start((seconds) => {
    if (world.isStarted) {
      holding.move()
      move(seconds)
    }
    world.update(seconds)
    bodies.draw()
    drawn?.draw()
  })
}

start().catch(showError)
