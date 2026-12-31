// The rigid bodies as who uses the engine describes them, and as the GPU holds them: a table with a
// row of 96 bytes for each (decision 066). Pure arithmetic, no GPU: what runs the steps takes the
// rows from here and writes them in its buffer.

import type { Compound } from './compound.js'
import type { Hull } from './hull.js'
import type { Material } from './material.js'
import { farFrom } from './shape-distance.js'
import type { Carrier } from './soft-passes.js'

export type Vec3 = readonly [number, number, number]
/** A turn, as a quaternion: x, y, z, w. */
export type Quat = readonly [number, number, number, number]

/**
 * How a body moves (decision 069).
 *
 * - `dynamic`: the simulation moves it, by gravity, contacts and pushes.
 * - `fixed`: it never moves, as if its mass had no end.
 * - `kinematic`: who uses the engine moves it, nothing in the simulation does, and the other
 *   bodies feel it as a body that moves and never gives way.
 */
export type BodyType = 'dynamic' | 'fixed' | 'kinematic'

/**
 * The shape of a body, in meters. A box by its three sizes, whole and not half, as three.js's
 * `BoxGeometry`; a ball by its radius, as `SphereGeometry`; a capsule by its radius and the
 * length of its straight part, along its own y axis, as `CapsuleGeometry(radius, height)`
 * (decision 092); a convex hull, made once with `new Hull(points)` and given to as many bodies as
 * one likes (decision 115); a compound, several of those shapes placed together, made once with
 * `new Compound(parts)` (decision 118).
 */
export type BodyShape =
  | { readonly box: Vec3 }
  | { readonly ball: number }
  | { readonly capsule: readonly [radius: number, length: number] }
  | { readonly hull: Hull }
  | { readonly compound: Compound }

export interface BodyOptions {
  /** Default: `dynamic`. */
  type?: BodyType
  shape: BodyShape
  /** Where its center is, in meters. Default: the origin. */
  position?: Vec3
  /** How it is turned. Any length: it is made of length 1. Default: not turned. */
  turn?: Quat
  /** In m/s. Default: at rest. */
  velocity?: Vec3
  /** How fast it turns, in radians a second, around the direction of the vector. Default: none. */
  spin?: Vec3
  /** In kg/m³: its mass is this times its volume. Default: 1000, as water. */
  density?: number
  /** In kg, in place of a density. A body that is not dynamic has none. */
  mass?: number
  /**
   * What gravity is multiplied by for this body: 0 is none, 2 is twice, less than 0 makes it fall
   * the other way. Default: 1.
   */
  gravityScale?: number
  /**
   * What it is made of: how much it grips and bounces where it touches another thing. Default:
   * the material of the world it is in, `world.material`.
   */
  material?: Material
}

/** Numbers in a row of the table: six sets of four, 96 bytes. */
export const BODY_FLOATS = 24
/**
 * A row of the table as a WGSL struct, for the shader of who draws the bodies from
 * `world.bodyBuffer`: paste it in the shader's text, then
 * `@group(0) @binding(0) var<storage, read> bodies: array<Body>;`. The engine's own shaders have
 * the same struct, and a test holds the two together.
 */
export const BODY_WGSL = /* wgsl */ `struct Body {
  position: vec3f, // of its center, in meters
  mass: f32, // in kg; 0 for a body that is fixed or kinematic
  turn: vec4f, // a quaternion, x y z w
  velocity: vec3f, // in m/s
  fall: f32, // the engine's
  spin: vec3f, // radians a second, around the direction of the vector
  moved: f32, // the engine's
  half: vec3f, // its half sizes, in meters
  asleep: f32, // 0 awake; 1 or 2 asleep
  shape: f32, // 0 a box, 1 a ball, 2 a capsule; 3 or more a convex hull; below 0 a body of several parts
  row: f32, // its material, as the engine numbers it
  kinematic: f32, // 1 for a kinematic body
  gravityScale: f32, // what gravity is multiplied by for this body
}
`
/** The shapes, as the shaders name them. */
export const SHAPE_BOX = 0
export const SHAPE_BALL = 1
export const SHAPE_CAPSULE = 2
/** A hull: in a row, this plus the texel where the hull starts in the world's texture of hulls. */
export const SHAPE_HULL = 3
/**
 * A compound: in a row, a number below 0, −1 less the texel where the compound starts in the
 * world's texture of hulls.
 */
export const SHAPE_COMPOUND = -1

// Where each thing is in a row: see the struct of a body in the shader.
const POSITION = 0
const MASS = 3
const TURN = 4
const VELOCITY = 8
const FALL = 11
const SPIN = 12
const HALF = 16
const SHAPE = 20
const ROW = 21
const KINEMATIC = 22
const GRAVITY_SCALE = 23

const DENSITY = 1000 // kg/m³

/** Half the sizes of a shape along x, y and z, and the number the shaders know it by. */
function measure(shape: BodyShape): { half: Vec3; code: number; volume: number } {
  if ('ball' in shape) {
    const r = shape.ball
    if (!(r > 0 && Number.isFinite(r))) {
      throw new RangeError(`the radius of a ball must be more than 0 meters, got ${r}`)
    }
    return { half: [r, r, r], code: SHAPE_BALL, volume: (4 / 3) * Math.PI * r ** 3 }
  }
  if ('capsule' in shape) {
    // Its half sizes are those of the box around it (decision 092): the shaders find the half
    // length of its straight part as the second less the first.
    const [r, length] = shape.capsule
    if (!(r > 0 && Number.isFinite(r))) {
      throw new RangeError(`the radius of a capsule must be more than 0 meters, got ${r}`)
    }
    if (!(length >= 0 && Number.isFinite(length))) {
      throw new RangeError(`the length of a capsule must be 0 meters or more, got ${length}`)
    }
    const volume = Math.PI * r ** 2 * length + (4 / 3) * Math.PI * r ** 3
    return { half: [r, length / 2 + r, r], code: SHAPE_CAPSULE, volume }
  }
  if ('hull' in shape) {
    // the box around it, measured from its center of mass along its own axes
    return { half: shape.hull.half, code: SHAPE_HULL, volume: shape.hull.volume }
  }
  if ('compound' in shape) {
    return { half: shape.compound.half, code: SHAPE_COMPOUND, volume: shape.compound.volume }
  }
  const [x, y, z] = shape.box
  if (!(x > 0 && y > 0 && z > 0 && Number.isFinite(x + y + z))) {
    throw new RangeError(`the sizes of a box must be more than 0 meters, got ${shape.box}`)
  }
  return { half: [x / 2, y / 2, z / 2], code: SHAPE_BOX, volume: x * y * z }
}

/**
 * The half sizes of a body, the number of its shape and its mass: 0 for a body nothing moves,
 * which the shaders read as a mass with no end.
 */
function sized(options: BodyOptions): { half: Vec3; code: number; mass: number } {
  const { half, code, volume } = measure(options.shape)
  let mass = 0
  if ((options.type ?? 'dynamic') === 'dynamic') {
    mass = options.mass ?? (options.density ?? DENSITY) * volume
    if (!(mass > 0 && Number.isFinite(mass))) {
      throw new RangeError(`the mass of a dynamic body must be more than 0 kg, got ${mass}`)
    }
  }
  return { half, code, mass }
}

/** A place, copied, so that who gave it can go on changing theirs. */
function point(position: Vec3): Vec3 {
  const [x, y, z] = position
  if (!Number.isFinite(x + y + z)) {
    throw new RangeError(`a position must be three numbers, got ${[x, y, z]}`)
  }
  return [x, y, z]
}

/** A turn, copied and made of length 1. */
function unit(turn: Quat): Quat {
  const [x, y, z, w] = turn
  const length = Math.hypot(x, y, z, w)
  if (!(length > 0 && Number.isFinite(length))) {
    throw new RangeError(`a turn must be four numbers, not all 0, got ${[x, y, z, w]}`)
  }
  return [x / length, y / length, z / length, w / length]
}

/**
 * The spin that takes one turn to another in so many seconds, the short way: in radians a second,
 * around the direction of the vector.
 */
function spinTo(from: Quat, to: Quat, seconds: number): Vec3 {
  const [x, y, z, w] = from
  const [a, b, c, d] = to
  // `to` after undoing `from`: how far there is to turn
  const way = [
    a * w - d * x - b * z + c * y,
    b * w - d * y - c * x + a * z,
    c * w - d * z - a * y + b * x,
  ]
  const along = d * w + a * x + b * y + c * z
  const across = Math.hypot(...way)
  if (across < 1e-9) return [0, 0, 0]
  const angle = 2 * Math.atan2(across, Math.abs(along))
  const speed = (angle / across / seconds) * (along < 0 ? -1 : 1)
  return [way[0] * speed, way[1] * speed, way[2] * speed]
}

/** A turn after turning on by a spin, in radians a second, for so many seconds. */
function spunBy(turn: Quat, spin: Vec3, seconds: number): Quat {
  const speed = Math.hypot(...spin)
  if (speed * seconds < 1e-12) return turn
  const half = (speed * seconds) / 2
  const [a, b, c] = spin.map((v) => (v / speed) * Math.sin(half))
  const d = Math.cos(half)
  const [x, y, z, w] = turn
  return unit([
    d * x + a * w + b * z - c * y,
    d * y - a * z + b * w + c * x,
    d * z + a * y - b * x + c * w,
    d * w - a * x - b * y - c * z,
  ])
}

/** A row to write a body in before it is taken as said: what cannot be is refused there. */
const TRIAL = new Float32Array(BODY_FLOATS)

/**
 * Writes a body in `row`, as the GPU holds it. What a step works out and keeps in the row (how it
 * fell, whether it moved, whether it sleeps) starts at 0.
 *
 * @throws {RangeError} If a size, the mass or the density is not a number more than 0, or the
 * position or the turn is not made of numbers.
 */
export function writeBody(row: Float32Array, options: BodyOptions): void {
  const { position = [0, 0, 0], turn = [0, 0, 0, 1] } = options
  const { type = 'dynamic' } = options
  const { half, code, mass } = sized(options)
  const facing = unit(turn) // refuses what says no direction
  row.fill(0, 0, BODY_FLOATS)
  row.set(point(position), POSITION)
  row[MASS] = mass
  row.set(facing, TURN)
  row.set(options.velocity ?? [0, 0, 0], VELOCITY)
  // how fast it went up a substep ago: as now, so that a body thrown is not taken for one at rest
  row[FALL] = options.velocity?.[1] ?? 0
  row.set(options.spin ?? [0, 0, 0], SPIN)
  row.set(half, HALF)
  row[SHAPE] = code
  row[KINEMATIC] = type === 'kinematic' ? 1 : 0
  const scale = options.gravityScale ?? 1
  if (!Number.isFinite(scale)) {
    throw new RangeError(`the gravity scale of a body must be a number, got ${scale}`)
  }
  row[GRAVITY_SCALE] = scale
}

/** Where the holes bodies leave wait: far above the scene, 10 m apart along x. */
const HOLES = 5000

/**
 * Writes a hole in `row`, for the row of a body that left (decision 087): a body with no size and
 * no mass, so nothing meets it and it is drawn as nothing, far above the scene and from the other
 * holes, so that the grid of the bodies finds nothing near it.
 */
function writeHole(row: Float32Array, index: number): void {
  row.fill(0, 0, BODY_FLOATS)
  row.set([index * 10, HOLES, 0], POSITION)
  row[TURN + 3] = 1
  row[SHAPE] = SHAPE_BOX
}

/**
 * A rigid body, made with `new` and given to a world with `world.add` or `world.prepare` (decision
 * 081). Once it is in, it is commanded through here; a command does nothing at once: it is written
 * on the GPU before the next steps. Before it is in, a command changes how it will enter.
 */
export class Body {
  readonly type: BodyType
  /** Its row in the table, once in a world; -1 before. */
  private slot = -1
  /** Its part of the table's numbers, once in a world; a row of its own before, for the checks. */
  private row: Float32Array = new Float32Array(BODY_FLOATS)
  /** Where a kinematic body is after the steps sent so far. */
  private at: Vec3
  /** Where it goes, if it was told and is not there yet. */
  private target: Vec3 | undefined
  /** How it is turned after the steps sent so far, and how it must be when it is there. */
  private facing: Quat
  private turning: Quat | undefined
  /** In how many seconds from the steps sent so far it must be there, and turned so; nothing if told
   * just now. */
  private due: number | undefined
  private turnDue: number | undefined
  /** Whether the row on the GPU still holds a speed, which the next steps must not keep. */
  private moving = false
  /** Whether the whole row must be written again. */
  private changed = true
  /** Whether its gravity scale changed, and nothing else: only that number is written. */
  private scaled = false
  /**
   * Whether the shape of a dynamic body changed, and nothing else: only its sizes, its shape and
   * its mass are written, since where it is and how fast it goes are the GPU's to know.
   */
  private reshaped = false
  /** Its material, as the world it is in numbers it: a row of the table of pairs. */
  private materialRow = 0
  /** Where the world it is in keeps a hull: the texel it starts at in the texture of hulls. */
  private hullStart: ((shape: Hull | Compound) => number) | undefined
  /** The mass of what it holds of soft bodies, in kg: in the row it counts as its own. */
  private held = 0
  private readonly options: BodyOptions

  /**
   * @throws {RangeError} If a size, the mass, the density, the turn or the gravity scale cannot be.
   */
  constructor(options: BodyOptions) {
    this.options = { ...options }
    this.type = options.type ?? 'dynamic'
    this.at = point(options.position ?? [0, 0, 0])
    this.facing = unit(options.turn ?? [0, 0, 0, 1])
    writeBody(this.row, this.options) // refuses at once what cannot be
  }

  /** Its row in the table of the world it is in, -1 while it is in none. */
  get index(): number {
    return this.slot
  }

  /** Its shape, as it was last given. */
  get shape(): BodyShape {
    return this.options.shape
  }

  /** What it is made of, as it was made; nothing for the material of the world it is in. */
  get material(): Material | undefined {
    return this.options.material
  }

  /**
   * Tells the body how the world it is about to enter numbers a hull: the texel where it starts
   * in the world's texture of hulls. For `World`.
   *
   * @internal
   */
  hullsOf(start: (shape: Hull | Compound) => number): void {
    this.hullStart = start
  }

  /**
   * What the soft bodies it holds a part of have to know of it when the world starts (decision 135).
   *
   * @internal
   */
  carrier(): Carrier {
    const [x, y, z, w] = this.row.subarray(TURN, TURN + 4)
    const [px, py, pz] = this.row.subarray(POSITION, POSITION + 3)
    const [hx, hy, hz] = this.row.subarray(HALF, HALF + 3)
    const mass = this.row[MASS] > 0 ? this.row[MASS] - this.held : 0
    return {
      index: this.slot,
      position: [px, py, pz],
      turn: [x, y, z, w],
      mass,
      half: [hx, hy, hz],
      far: (point) => farFrom(this.options.shape, point),
    }
  }

  /**
   * Adds the mass of a part of a soft body to its own: it holds it. For `World`.
   *
   * @internal
   */
  holds(kg: number): void {
    if (this.type !== 'dynamic') return
    this.held += kg
    this.changed = true
  }

  /** The number of its shape as the row holds it: for a hull, with where the hull starts. */
  private shapeCode(): number {
    const { shape } = this.options
    if ('compound' in shape) {
      if (!this.hullStart)
        throw new Error('a body with a compound goes in a world: give it with add')
      return SHAPE_COMPOUND - this.hullStart(shape.compound)
    }
    if (!('hull' in shape)) return this.row[SHAPE]
    if (!this.hullStart) throw new Error('a body with a hull goes in a world: give it with add')
    return SHAPE_HULL + this.hullStart(shape.hull)
  }

  /**
   * Tells the body the number its material has in the world it is about to enter: written in
   * its row. For `World`.
   *
   * @internal
   */
  madeOf(row: number): void {
    this.materialRow = row
  }

  /**
   * Gives the body its row in a table, and writes it there whole before the next steps. For
   * `Bodies.add`.
   *
   * @internal
   */
  enter(index: number, row: Float32Array): void {
    this.slot = index
    this.row = row
    this.target = undefined
    this.turning = undefined
    this.moving = false
    this.scaled = false
    this.reshaped = false
    this.changed = true
    writeBody(row, { ...this.options, position: this.at, turn: this.facing })
    if (row[MASS] > 0) row[MASS] += this.held
    row[ROW] = this.materialRow
    row[SHAPE] = this.shapeCode()
  }

  /**
   * Takes the body out of its table: it keeps how it was last told to be, and can enter again.
   * For `Bodies.clear`.
   *
   * @internal
   */
  leave(): void {
    this.slot = -1
    this.held = 0
    this.row = new Float32Array(BODY_FLOATS)
    this.at = this.target ?? this.at
    this.facing = this.turning ?? this.facing
    this.target = undefined
    this.turning = undefined
    this.moving = false
  }

  /**
   * For a kinematic body: where it must be now, at the moment of the frame. It travels there, at
   * the speed that takes it there, so what it meets on the way is pushed as by a body that comes at
   * it, and what lies on it is carried.
   *
   * @throws {TypeError} If the body is not kinematic.
   * @throws {RangeError} If the position is not made of numbers.
   */
  moveTo(position: Vec3): void {
    if (this.type !== 'kinematic') {
      throw new TypeError(`only a kinematic body can be moved, and this one is ${this.type}`)
    }
    this.target = point(position)
    this.due = undefined
    if (this.slot < 0) this.at = this.target // how it will enter
  }

  /**
   * For a kinematic body: how it must be turned now, at the moment of the frame, as a quaternion of
   * any length (decision 138). It turns there about its center, the short way, at the speed that
   * takes it there, so what it meets on the way is pushed, and what lies on it is carried. It goes
   * with `moveTo`, and each of the two leaves the other as it was.
   *
   * @throws {TypeError} If the body is not kinematic.
   * @throws {RangeError} If the turn has no length, or is not made of numbers.
   */
  turnTo(turn: Quat): void {
    if (this.type !== 'kinematic') {
      throw new TypeError(`only a kinematic body can be turned, and this one is ${this.type}`)
    }
    this.turning = unit(turn)
    this.turnDue = undefined
    if (this.slot < 0) this.facing = this.turning // how it will enter
  }

  /**
   * Puts the body somewhere at once, at rest, without travelling: a teleport. What is there finds
   * the body inside it, and is not pushed by how fast it came. For a start, not for a move. A
   * kinematic body told to turn in the same frame is turned so at once too.
   *
   * @throws {RangeError} If the position is not made of numbers.
   */
  place(position: Vec3): void {
    this.at = point(position)
    this.facing = this.turning ?? this.facing
    this.target = undefined
    this.turning = undefined
    this.options.position = this.at
    this.options.velocity = undefined
    this.options.spin = undefined
    this.changed = true
  }

  /** What gravity is multiplied by for this body: see `BodyOptions.gravityScale`. */
  get gravityScale(): number {
    return this.options.gravityScale ?? 1
  }

  /** Changes it while the world runs: the body goes on from where it is, and wakes if it slept. */
  set gravityScale(scale: number) {
    if (!Number.isFinite(scale)) {
      throw new RangeError(`the gravity scale of a body must be a number, got ${scale}`)
    }
    this.options.gravityScale = scale
    this.row[GRAVITY_SCALE] = scale
    this.scaled = true
  }

  /**
   * The numbers of the row that changed by themselves since the last time, where the whole row
   * is not to be written: the gravity scale, and for a dynamic body that changed shape its mass,
   * its half sizes and its shape. For `Bodies.changes`, after `prepare`.
   *
   * @internal
   */
  takeParts(): { offset: number; length: number; reshaped?: true }[] {
    const parts: { offset: number; length: number; reshaped?: true }[] = []
    if (this.reshaped) {
      parts.push(
        { offset: MASS, length: 1, reshaped: true },
        { offset: HALF, length: 3 },
        { offset: SHAPE, length: 1 },
      )
    }
    if (this.scaled) parts.push({ offset: GRAVITY_SCALE, length: 1 })
    this.scaled = false
    this.reshaped = false
    return parts
  }

  /**
   * Makes the body again, with what is given in place of what it had: where it is, how it is
   * turned, its shape, its mass, its speed. At rest unless a velocity or a spin is given, and
   * where it was last put unless a position is. For a body that is used again, as a ball that is
   * shot a second time.
   *
   * @throws {RangeError} If a size, the mass, the density, the turn or the gravity scale cannot
   * be: then the body stays as it was.
   */
  reset(options: Partial<Omit<BodyOptions, 'type' | 'material'>>): void {
    const next = { ...this.options, velocity: undefined, spin: undefined, ...options }
    writeBody(TRIAL, next) // refuses at once what cannot be
    Object.assign(this.options, next)
    // where it was last told to be, unless it is told now
    this.at = options.position ? point(options.position) : (this.target ?? this.at)
    this.facing = options.turn ? unit(options.turn) : (this.turning ?? this.facing)
    this.target = undefined
    this.turning = undefined
    this.changed = true
  }

  /**
   * Changes its shape. The contacts see a body that is larger or smaller at once, not a surface
   * that comes at a speed. A dynamic body goes on from where it is, as fast as it went, with the
   * mass of its new shape if it was made with a density, and wakes if it slept.
   *
   * @throws {RangeError} If a size cannot be: then the body keeps the shape it had.
   */
  reshape(shape: BodyShape): void {
    const { half, code, mass } = sized({ ...this.options, shape }) // refuses at once what cannot be
    this.options.shape = shape
    if (this.type !== 'dynamic' || this.slot < 0 || this.changed) {
      this.changed = true
      return
    }
    // In a world, and moved by it: only what the shape decides is written.
    this.row[MASS] = mass + this.held
    this.row.set(half, HALF)
    this.row[SHAPE] = code
    this.row[SHAPE] = this.shapeCode() // for a hull, with where it starts
    this.reshaped = true
  }

  /**
   * Makes the row ready for steps that last `seconds`, and end `rest` before the moment a
   * kinematic body was told for: it goes on at one speed whether a frame has a step, none or two.
   * Until chapter 207 it covered the whole way in the steps of its frame, and on a screen at 90 Hz
   * went now at two thirds of its speed and now at four, too rough for what lay on it.
   *
   * Says whether it must be written on the GPU: `anew` for a body added, placed or made again,
   * which is then another body to its contacts and to its sleep, `moved` for a kinematic body on
   * its way. For `Bodies.changes`.
   *
   * @internal
   */
  prepare(seconds: number, rest: number): false | 'anew' | 'moved' {
    const anew = this.changed
    const told = this.target !== undefined || this.turning !== undefined
    const written = this.changed || told || this.moving
    if (this.changed) {
      this.reshaped = false // the whole row says the shape too
      writeBody(this.row, { ...this.options, position: this.at, turn: this.facing })
      if (this.row[MASS] > 0) this.row[MASS] += this.held
      this.row[ROW] = this.materialRow
      this.row[SHAPE] = this.shapeCode()
      this.changed = false
    }
    if (this.type === 'kinematic' && written) {
      // Where it is, written again each time so that the GPU's small errors do not add up, and
      // the speed that takes it to where it must be: none, once it is there.
      const [to, turned] = [this.target ?? this.at, this.turning ?? this.facing]
      const time = Math.max(this.due ?? seconds + rest, seconds)
      const turnTime = Math.max(this.turnDue ?? seconds + rest, seconds)
      const [x, y, z] = this.at
      const velocity: Vec3 = [(to[0] - x) / time, (to[1] - y) / time, (to[2] - z) / time]
      const spin = spinTo(this.facing, turned, turnTime)
      this.row.set(this.at, POSITION)
      this.row.set(this.facing, TURN)
      this.row.set(velocity, VELOCITY)
      this.row.set(spin, SPIN)
      this.moving = told
      // Where the steps end before the moment it was told for, it goes the part of the way they
      // cover, and the rest with the next.
      const [u, v, w] = velocity
      const there = time - seconds < 1e-9
      this.at = there ? to : [x + u * seconds, y + v * seconds, z + w * seconds]
      this.due = there ? undefined : time - seconds
      if (there) this.target = undefined
      const so = turnTime - seconds < 1e-9
      this.facing = so ? turned : spunBy(this.facing, spin, seconds)
      this.turnDue = so ? undefined : turnTime - seconds
      if (so) this.turning = undefined
    }
    if (!written) return false
    return anew ? 'anew' : 'moved'
  }
}

/** A row of the table to write on the GPU, whole or in part: see `Bodies.changes`. */
export interface BodyChange {
  index: number
  row: Float32Array
  part?: { offset: number; length: number }
  anew?: true
}

/**
 * The table of the bodies: room for so many, a row each, and the bodies added to it. It does not
 * know the GPU: `changes` says which rows to write there before the next steps.
 */
export class Bodies {
  /** The rows, one after the other, `BODY_FLOATS` numbers each. */
  readonly data: Float32Array<ArrayBuffer>
  /** How many bodies the table has room for. */
  readonly capacity: number
  /** The body of each row in use, or nothing for a hole a body left (decision 087). */
  private readonly bodies: (Body | undefined)[] = []
  /** Holes not yet written on the GPU. */
  private holesToWrite: number[] = []

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(`capacity must be a whole number of at least 1, got ${capacity}`)
    }
    this.capacity = capacity
    this.data = new Float32Array(capacity * BODY_FLOATS)
  }

  /**
   * How many rows are in use: those of the bodies, and the holes among them that bodies left,
   * which a row with no size fills until another body takes it (decision 087).
   */
  get count(): number {
    return this.bodies.length
  }

  /** How many bodies there are, holes left out. */
  get bodyCount(): number {
    return this.bodies.filter((body) => body !== undefined).length
  }

  /**
   * Puts a body in the first row that is free, and gives it back.
   *
   * @throws {RangeError} If the table is full.
   * @throws {Error} If the body is already in a table.
   */
  add(body: Body): Body {
    if (body.index >= 0) throw new Error('this body is already in a world')
    // the first hole a body left, or the first row never used
    const hole = this.bodies.indexOf(undefined)
    const index = hole >= 0 ? hole : this.bodies.length
    if (index >= this.capacity) {
      throw new RangeError(`the table has room for ${this.capacity} bodies, and is full`)
    }
    body.enter(index, this.data.subarray(index * BODY_FLOATS, (index + 1) * BODY_FLOATS))
    this.bodies[index] = body
    this.holesToWrite = this.holesToWrite.filter((k) => k !== index)
    return body
  }

  /**
   * Takes a body out, and leaves a hole in its row: a body with no size and no mass, far from the
   * scene and from the other holes, that nothing meets and a renderer draws as nothing. The next
   * body added takes it. The body can be added again.
   *
   * @throws {Error} If the body is not in this table.
   */
  remove(body: Body): void {
    const index = body.index
    if (index < 0 || this.bodies[index] !== body) throw new Error('this body is not in this world')
    body.leave()
    this.bodies[index] = undefined
    writeHole(this.data.subarray(index * BODY_FLOATS, (index + 1) * BODY_FLOATS), index)
    this.holesToWrite.push(index)
  }

  /** Whether a body is in this table. */
  has(body: Body): boolean {
    return body.index >= 0 && this.bodies[body.index] === body
  }

  /** Takes every body away: the table is empty, and each body can enter a table again. */
  clear(): void {
    for (const body of this.bodies) body?.leave()
    this.holesToWrite = []
    this.bodies.length = 0
    this.data.fill(0)
  }

  /**
   * The rows to write on the GPU before steps that last `seconds` in all: those of the bodies
   * added or changed since the last time, and of the kinematic bodies that move or have just
   * stopped. Each as its index and its part of `data`. With `part`, only those numbers of the row
   * changed, and the rest is the GPU's to keep: where a dynamic body is, and how fast. With
   * `anew`, the row is another body from now on, or one of another shape: it must wake, and its
   * contacts be found again. `rest`: how long after the end of those steps is the moment the page
   * is at, which is when a kinematic body must be where it was told.
   */
  changes(seconds: number, rest = 0): BodyChange[] {
    if (!(seconds > 0)) {
      throw new RangeError(`seconds must be more than 0, got ${seconds}`)
    }
    const rows: BodyChange[] = this.holesToWrite.map((index) => ({
      index,
      row: this.data.subarray(index * BODY_FLOATS, (index + 1) * BODY_FLOATS),
    }))
    this.holesToWrite = []
    for (const body of this.bodies) {
      if (!body) continue
      const at = body.index * BODY_FLOATS
      const row = this.data.subarray(at, at + BODY_FLOATS)
      const whole = body.prepare(seconds, rest)
      const parts = body.takeParts()
      if (whole === 'anew') rows.push({ index: body.index, row, anew: true })
      else if (whole) rows.push({ index: body.index, row })
      else
        for (const { offset, length, reshaped } of parts) {
          const change: BodyChange = { index: body.index, row, part: { offset, length } }
          if (reshaped) change.anew = true
          rows.push(change)
        }
    }
    return rows
  }
}
