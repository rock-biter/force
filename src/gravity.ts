// Gravity as who uses the engine says it (decision 078), and as the shaders read it: a small
// table of sources, whose pulls add up at every point. Pure arithmetic, no GPU.

import type { Vec3 } from './bodies.js'

/**
 * How the pull of a point changes with the distance from it.
 *
 * - `none`: the same at every distance.
 * - `linear`: full at the point, and less in a straight line down to nothing at `range`.
 * - `inverse-square`: `strength` at `radius` from the point and nearer; beyond, it falls with the
 *   square of the distance, as the pull of a planet: a quarter at twice the radius.
 */
export type Falloff = 'none' | 'linear' | 'inverse-square'

export interface PointGravityOptions {
  /** The point things fall toward, in meters. */
  position: Vec3
  /** How strong the pull is, in m/s². Less than 0 pushes away. Default: 9.81. */
  strength?: number
  /** Beyond this many meters from the point there is no pull. Default: no limit. */
  range?: number
  /** Default: `none`. */
  falloff?: Falloff
  /** For `inverse-square`: the distance at which the pull is `strength`, in meters. */
  radius?: number
}

/**
 * A gravity toward a point. Its fields can be changed while the world runs: the world reads them
 * before the next steps, and wakes the bodies that sleep.
 */
export class PointGravity {
  #position: Vec3 = [0, 0, 0]
  #strength = 9.81
  #range = Number.POSITIVE_INFINITY
  #falloff: Falloff = 'none'
  #radius = 0

  /**
   * @throws {RangeError} If a number cannot be, or the falloff lacks the range or the radius it
   * needs.
   */
  constructor(options: PointGravityOptions) {
    this.position = options.position
    if (options.strength !== undefined) this.strength = options.strength
    if (options.range !== undefined) this.range = options.range
    if (options.radius !== undefined) this.radius = options.radius
    if (options.falloff !== undefined) this.falloff = options.falloff
    gravityTable([this]) // what one field alone cannot say: a falloff with no range or radius
  }

  // Each field refuses at once a value that cannot be. What two fields say together, a falloff
  // and the range or the radius it needs, is checked when the source is made and before each step.

  get position(): Vec3 {
    return this.#position
  }
  set position(position: Vec3) {
    if (!(position?.length === 3 && position.every(Number.isFinite))) {
      throw new RangeError(`the position of a gravity must be three numbers, got ${position}`)
    }
    this.#position = position
  }

  get strength(): number {
    return this.#strength
  }
  set strength(strength: number) {
    if (!Number.isFinite(strength)) {
      throw new RangeError(`the strength of a gravity must be a number, got ${strength}`)
    }
    this.#strength = strength
  }

  get range(): number {
    return this.#range
  }
  set range(range: number) {
    if (!(range > 0)) {
      throw new RangeError(`the range of a gravity must be more than 0 meters, got ${range}`)
    }
    this.#range = range
  }

  get falloff(): Falloff {
    return this.#falloff
  }
  set falloff(falloff: Falloff) {
    if (!(falloff in FALLOFFS)) {
      throw new RangeError(`a gravity falls as none, linear or inverse-square, got ${falloff}`)
    }
    this.#falloff = falloff
  }

  get radius(): number {
    return this.#radius
  }
  set radius(radius: number) {
    if (!(radius >= 0 && Number.isFinite(radius))) {
      throw new RangeError(`the radius of a gravity must be 0 meters or more, got ${radius}`)
    }
    this.#radius = radius
  }
}

/** One source of gravity: a vector in m/s², the same everywhere, or a pull toward a point. */
export type GravitySource = Vec3 | PointGravity
/** The gravity of a world: one vector, or sources whose pulls add up. None is no gravity. */
export type Gravity = Vec3 | readonly GravitySource[]

/** Sources a world can have at once. */
export const MAX_GRAVITY_SOURCES = 8
/** The gravity of a world when none is given: 9.81 m/s² down the Y axis (decision 009). */
export const EARTH: Vec3 = [0, -9.81, 0]

// The kinds and the falloffs, as gravity.wgsl names them.
const UNIFORM = 0
const POINT = 1
const FALLOFFS: Record<Falloff, number> = { none: 0, linear: 1, 'inverse-square': 2 }
/** A range with no limit, as a number a shader can compare with. */
const NO_LIMIT = 1e30

const isVector = (gravity: Gravity | GravitySource): gravity is Vec3 =>
  Array.isArray(gravity) && gravity.length === 3 && gravity.every((v) => typeof v === 'number')

/**
 * The sources as the shaders read them: how many, and eight numbers for each. In the first four,
 * the vector, or the point and its strength; in the others the kind, the range, the falloff and
 * the radius.
 *
 * @throws {RangeError} If there are too many sources, or a number of one cannot be.
 */
export function gravityTable(gravity: Gravity): { count: number; sources: Float32Array } {
  const list: readonly GravitySource[] = isVector(gravity) ? [gravity] : gravity
  if (list.length > MAX_GRAVITY_SOURCES) {
    throw new RangeError(
      `a world has room for ${MAX_GRAVITY_SOURCES} sources of gravity, got ${list.length}`,
    )
  }
  const sources = new Float32Array(MAX_GRAVITY_SOURCES * 8)
  list.forEach((source, k) => {
    if (isVector(source)) {
      if (!source.every(Number.isFinite)) {
        throw new RangeError(`a gravity must be three numbers, got ${source}`)
      }
      sources.set([...source, 0, UNIFORM], k * 8)
      return
    }
    const { position, strength, range, falloff, radius } = source
    if (!position.every(Number.isFinite) || !Number.isFinite(strength)) {
      throw new RangeError('the position and the strength of a gravity must be numbers')
    }
    if (!(range > 0)) {
      throw new RangeError(`the range of a gravity must be more than 0 meters, got ${range}`)
    }
    if (falloff === 'linear' && !Number.isFinite(range)) {
      throw new RangeError('a gravity that falls in a straight line needs a range to fall to')
    }
    if (falloff === 'inverse-square' && !(radius > 0 && Number.isFinite(radius))) {
      throw new RangeError(
        `a gravity that falls with the square of the distance needs a radius of more than 0 meters, got ${radius}`,
      )
    }
    sources.set(
      [
        ...position,
        strength,
        POINT,
        Number.isFinite(range) ? range : NO_LIMIT,
        FALLOFFS[falloff],
        radius,
      ],
      k * 8,
    )
  })
  return { count: list.length, sources }
}
