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
  position: Vec3
  strength: number
  range: number
  falloff: Falloff
  radius: number

  constructor(options: PointGravityOptions) {
    this.position = options.position
    this.strength = options.strength ?? 9.81
    this.range = options.range ?? Number.POSITIVE_INFINITY
    this.falloff = options.falloff ?? 'none'
    this.radius = options.radius ?? 0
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
