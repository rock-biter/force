// The rigid bodies as who uses the engine describes them, and as the GPU holds them: a table with a
// row of 96 bytes for each (decision 066). Pure arithmetic, no GPU: what runs the steps takes the
// rows from here and writes them in its buffer.

import type { Material } from './material.js'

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
 * (decision 092).
 */
export type BodyShape =
  | { readonly box: Vec3 }
  | { readonly ball: number }
  | { readonly capsule: readonly [radius: number, length: number] }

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
/** The shapes, as the shaders name them. */
export const SHAPE_BOX = 0
export const SHAPE_BALL = 1
export const SHAPE_CAPSULE = 2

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
  const [x, y, z] = shape.box
  if (!(x > 0 && y > 0 && z > 0 && Number.isFinite(x + y + z))) {
    throw new RangeError(`the sizes of a box must be more than 0 meters, got ${shape.box}`)
  }
  return { half: [x / 2, y / 2, z / 2], code: SHAPE_BOX, volume: x * y * z }
}

/**
 * Writes a body in `row`, as the GPU holds it. What a step works out and keeps in the row (how it
 * fell, whether it moved, whether it sleeps) starts at 0.
 *
 * @throws {RangeError} If a size, the mass or the density is not a number more than 0.
 */
export function writeBody(row: Float32Array, options: BodyOptions): void {
  const { type = 'dynamic', position = [0, 0, 0], turn = [0, 0, 0, 1] } = options
  const { half, code, volume } = measure(options.shape)
  let mass = 0 // a body nothing moves: the shaders read a mass of 0 as one with no end
  if (type === 'dynamic') {
    mass = options.mass ?? (options.density ?? DENSITY) * volume
    if (!(mass > 0 && Number.isFinite(mass))) {
      throw new RangeError(`the mass of a dynamic body must be more than 0 kg, got ${mass}`)
    }
  }
  const length = Math.hypot(...turn)
  if (!(length > 0)) {
    throw new RangeError('a turn of length 0 says no direction')
  }
  row.fill(0, 0, BODY_FLOATS)
  row.set(position, POSITION)
  row[MASS] = mass
  row.set(
    turn.map((v) => v / length),
    TURN,
  )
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
  /** Where it must be after the next steps, if it was told. */
  private target: Vec3 | undefined
  /** Whether the row on the GPU still holds a speed, which the next steps must not keep. */
  private moving = false
  /** Whether the whole row must be written again. */
  private changed = true
  /** Whether its gravity scale changed, and nothing else: only that number is written. */
  private scaled = false
  /** Its material, as the world it is in numbers it: a row of the table of pairs. */
  private materialRow = 0
  private readonly options: BodyOptions

  /**
   * @throws {RangeError} If a size, the mass, the density, the turn or the gravity scale cannot be.
   */
  constructor(options: BodyOptions) {
    this.options = { ...options }
    this.type = options.type ?? 'dynamic'
    this.at = options.position ?? [0, 0, 0]
    writeBody(this.row, this.options) // refuses at once what cannot be
  }

  /** Its row in the table of the world it is in, -1 while it is in none. */
  get index(): number {
    return this.slot
  }

  /** What it is made of, as it was made; nothing for the material of the world it is in. */
  get material(): Material | undefined {
    return this.options.material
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
    this.moving = false
    this.scaled = false
    this.changed = true
    writeBody(row, { ...this.options, position: this.at })
    row[ROW] = this.materialRow
  }

  /**
   * Takes the body out of its table: it keeps how it was last told to be, and can enter again.
   * For `Bodies.clear`.
   *
   * @internal
   */
  leave(): void {
    this.slot = -1
    this.row = new Float32Array(BODY_FLOATS)
    this.target = undefined
    this.moving = false
  }

  /**
   * For a kinematic body: where it must be after the next steps. It travels there, at the speed
   * that takes it there, so what it meets on the way is pushed as by a body that comes at it.
   *
   * @throws {TypeError} If the body is not kinematic.
   */
  moveTo(position: Vec3): void {
    if (this.type !== 'kinematic') {
      throw new TypeError(`only a kinematic body can be moved, and this one is ${this.type}`)
    }
    this.target = position
  }

  /**
   * Puts the body somewhere at once, at rest, without travelling: a teleport. What is there finds
   * the body inside it, and is not pushed by how fast it came. For a start, not for a move.
   */
  place(position: Vec3): void {
    this.at = position
    this.target = undefined
    this.options.position = position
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
   * Whether only the gravity scale changed since the last time, and so only that number of the
   * row is to be written. For `Bodies.changes`, after `prepare`.
   */
  takeScaled(): boolean {
    const scaled = this.scaled
    this.scaled = false
    return scaled
  }

  /**
   * Makes the body again, with what is given in place of what it had: where it is, how it is
   * turned, its shape, its mass, its speed. At rest unless a velocity or a spin is given, and
   * where it was last put unless a position is. For a body that is used again, as a ball that is
   * shot a second time.
   */
  reset(options: Partial<Omit<BodyOptions, 'type' | 'material'>>): void {
    Object.assign(this.options, { velocity: undefined, spin: undefined }, options)
    if (options.position) this.at = options.position
    this.target = undefined
    this.changed = true
  }

  /**
   * Changes its shape. The contacts see a body that is larger or smaller at once, not a surface
   * that comes at a speed.
   */
  reshape(shape: BodyShape): void {
    this.options.shape = shape
    this.changed = true
  }

  /**
   * Makes the row ready for steps that last `seconds`, and says whether it must be written on the
   * GPU. For `Bodies.changes`.
   */
  prepare(seconds: number): boolean {
    const written = this.changed || this.target !== undefined || this.moving
    if (this.changed) {
      writeBody(this.row, { ...this.options, position: this.at })
      this.row[ROW] = this.materialRow
      this.changed = false
    }
    if (this.type === 'kinematic' && written) {
      // Where it is, written again each time so that the GPU's small errors do not add up, and
      // the speed that takes it to where it must be: none, once it is there.
      const to = this.target ?? this.at
      this.row.set(this.at, POSITION)
      this.row.set(
        to.map((v, k) => (v - this.at[k]) / seconds),
        VELOCITY,
      )
      this.moving = this.target !== undefined
      this.at = to
      this.target = undefined
    }
    return written
  }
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
   * changed, and the rest is the GPU's to keep: where a dynamic body is, and how fast.
   */
  changes(
    seconds: number,
  ): { index: number; row: Float32Array; part?: { offset: number; length: number } }[] {
    if (!(seconds > 0)) {
      throw new RangeError(`seconds must be more than 0, got ${seconds}`)
    }
    const rows: { index: number; row: Float32Array; part?: { offset: number; length: number } }[] =
      this.holesToWrite.map((index) => ({
        index,
        row: this.data.subarray(index * BODY_FLOATS, (index + 1) * BODY_FLOATS),
      }))
    this.holesToWrite = []
    for (const body of this.bodies) {
      if (!body) continue
      const at = body.index * BODY_FLOATS
      const row = this.data.subarray(at, at + BODY_FLOATS)
      const whole = body.prepare(seconds)
      const scaled = body.takeScaled()
      if (whole) rows.push({ index: body.index, row })
      else if (scaled)
        rows.push({ index: body.index, row, part: { offset: GRAVITY_SCALE, length: 1 } })
    }
    return rows
  }
}
