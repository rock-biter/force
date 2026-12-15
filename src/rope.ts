// A rope: a chain of particles one diameter apart, each joined to the next by a spring (decision
// 082). Made with `new` and added to a world (decision 081): the world lays out its particles when
// it starts, since only then does it know their radius. The springs, and the groups the GPU solves
// them in, are the rope's to make, not who uses the engine's.

import type { Quat, Vec3 } from './bodies.js'
import type { Material } from './material.js'
import type { Link } from './particle-passes.js'

/** What a rope or a cloth gives a world when it starts: its particles, and its springs, numbered from 0. */
export interface Woven {
  /** Four numbers for each particle: where it starts, and 1 / its mass, 0 for one that is held. */
  positions: Float32Array
  links: Link[]
}

export interface RopeOptions {
  /**
   * What it is made of: how much it grips where it touches another thing (decision 101).
   * Default: the material of the world's particles, `world.particles.material`.
   */
  material?: Material
  /** How many particles. Or give `length`, or `from` and `to`. */
  particles?: number
  /**
   * How long, in meters: as many particles as fit one diameter apart, so the rope is a whole
   * number of diameters long, up to half a diameter shorter or longer than asked.
   */
  length?: number
  /** Where its middle is, in meters: the rope lies along Z, turned by `turn`. Default: the origin. */
  position?: Vec3
  /** How it is turned, as a quaternion. Default: not turned. */
  turn?: Quat
  /** From where to where, in meters, in place of a length, a position and a turn. */
  from?: Vec3
  to?: Vec3
  /** How much a spring gives, in millimeters per newton: 0 is a rod. Default: 0. */
  give?: number
  /** How fast a spring's own swing dies, a damping ratio: 0 never, 1 with no bounce. Default: 0. */
  damping?: number
  /** The mass of a particle, in kg, or the mass of particle k. Default: 1. */
  mass?: number | ((k: number) => number)
}

/** A rope of particles joined by springs. */
export class Rope {
  /** What it is made of, as it was made; nothing for the material of the world's particles. */
  readonly material: Material | undefined
  private readonly options: RopeOptions
  private readonly held = new Set<number>()
  private heldEnds = { start: false, end: false }
  /** The name of its first particle in the world it is in, once the world has started; -1 before. */
  first = -1
  /** How many particles it has, once the world has started; 0 before. */
  count = 0

  /** @throws {RangeError} If it is said both by a length and by two ends, or by neither, or a number cannot be. */
  constructor(options: RopeOptions) {
    const ends = options.from !== undefined || options.to !== undefined
    const sizes = [options.particles, options.length].filter((v) => v !== undefined).length
    if (ends ? sizes > 0 || !options.from || !options.to : sizes !== 1) {
      throw new RangeError('a rope is said by `particles`, by `length`, or by `from` and `to`')
    }
    if (
      options.particles !== undefined &&
      !(Number.isInteger(options.particles) && options.particles >= 2)
    ) {
      throw new RangeError(`a rope has 2 particles at least, got ${options.particles}`)
    }
    if (options.length !== undefined && !(options.length > 0)) {
      throw new RangeError(`the length of a rope must be more than 0, got ${options.length}`)
    }
    if (!((options.give ?? 0) >= 0) || !((options.damping ?? 0) >= 0)) {
      throw new RangeError('the give and the damping of a rope must be 0 or more')
    }
    // a mass for each particle, given as a function, is asked when the world starts
    if (typeof options.mass === 'number' && !(options.mass > 0)) {
      throw new RangeError(
        `the mass of a particle of a rope must be more than 0, got ${options.mass}`,
      )
    }
    this.options = { ...options }
    this.material = options.material
  }

  /**
   * Holds particles where they start, as if their mass had no end: k from 0, its first.
   *
   * @throws {RangeError} If the rope has no such particle. A rope said by its length, or by its
   * two ends, knows how many it has only when the world starts: then `init` throws it.
   */
  pin(...particles: number[]): this {
    const count = this.options.particles ?? Number.POSITIVE_INFINITY
    for (const k of particles) {
      if (!(Number.isInteger(k) && k >= 0)) throw new RangeError(`no particle ${k} in a rope`)
      if (k >= count) throw new RangeError(`a rope of ${count} particles has no particle ${k}`)
      this.held.add(k)
    }
    return this
  }

  /** Holds its first particle. */
  pinStart(): this {
    this.heldEnds.start = true
    return this
  }

  /** Holds its last particle. */
  pinEnd(): this {
    this.heldEnds.end = true
    return this
  }

  /**
   * Its particles and springs, for particles of `radius`, one diameter apart: for the world, when
   * it starts.
   *
   * @internal
   */
  weave(radius: number): Woven {
    const { options } = this
    const gap = 2 * radius
    let start: Vec3
    let along: Vec3
    let count: number
    if (options.from && options.to) {
      const way = options.to.map((v, i) => v - (options.from as Vec3)[i]) as unknown as Vec3
      const far = Math.hypot(...way)
      count = Math.max(Math.round(far / gap) + 1, 2)
      along = (far > 0 ? way.map((v) => v / far) : [0, 0, 1]) as unknown as Vec3
      start = options.from
    } else {
      count = options.particles ?? Math.max(Math.round((options.length ?? 0) / gap) + 1, 2)
      // along Z, turned by the quaternion, its middle at `position`
      along = rotate(options.turn ?? [0, 0, 0, 1], [0, 0, 1])
      const middle = options.position ?? [0, 0, 0]
      const half = ((count - 1) / 2) * gap
      start = middle.map((v, i) => v - along[i] * half) as unknown as Vec3
    }
    for (const k of this.held) {
      if (k >= count) throw new RangeError(`a rope of ${count} particles has no particle ${k}`)
    }
    this.count = count
    const positions = new Float32Array(count * 4)
    const compliance = (options.give ?? 0) / 1000
    const damping = options.damping ?? 0
    const links: Link[] = []
    for (let k = 0; k < count; k++) {
      const mass = typeof options.mass === 'function' ? options.mass(k) : (options.mass ?? 1)
      if (!(mass > 0))
        throw new RangeError(`the mass of particle ${k} of a rope must be more than 0`)
      const held =
        this.held.has(k) ||
        (this.heldEnds.start && k === 0) ||
        (this.heldEnds.end && k === count - 1)
      positions.set(
        [
          start[0] + along[0] * gap * k,
          start[1] + along[1] * gap * k,
          start[2] + along[2] * gap * k,
        ],
        k * 4,
      )
      positions[k * 4 + 3] = held ? 0 : 1 / mass
      // each to the next; one in two in a group, so that no two of a group share a particle
      if (k > 0) links.push([k - 1, k, k % 2, gap, false, compliance, damping])
    }
    return { positions, links }
  }
}

/** v turned by the quaternion q. */
export function rotate(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q
  const length = Math.hypot(x, y, z, w) || 1
  const [qx, qy, qz, qw] = [x / length, y / length, z / length, w / length]
  // v + 2 q × (q × v + w v)
  const cx = qy * v[2] - qz * v[1] + qw * v[0]
  const cy = qz * v[0] - qx * v[2] + qw * v[1]
  const cz = qx * v[1] - qy * v[0] + qw * v[2]
  return [
    v[0] + 2 * (qy * cz - qz * cy),
    v[1] + 2 * (qz * cx - qx * cz),
    v[2] + 2 * (qx * cy - qy * cx),
  ]
}
