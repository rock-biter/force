// A soft body of one's own: the particles and the springs that join them, as whoever uses the
// engine wants them (decision 089). A rope and a cloth are soft bodies laid out for the user; this one is
// laid out by the user, in any shape: a net with knots, a sack, a body from a 3D model. Each spring
// rests at the distance its two particles have at the start, so the body starts at rest in the
// shape it is given. The groups the GPU solves the springs in are the engine's to find.

import type { Material } from './material.js'
import type { Link } from './particle-passes.js'
import type { Woven } from './rope.js'
import { SpringGroups } from './spring-groups.js'

export interface SoftBodyOptions {
  /**
   * What it is made of: how much it grips where it touches another thing (decision 101).
   * Default: the material of the world's particles, `world.particles.material`.
   */
  material?: Material
  /**
   * Four numbers for each particle, as `Particles` takes them: where it starts, in meters, and
   * 1 / its mass, 0 for one that is held.
   */
  positions: Float32Array
  /**
   * The springs: two particle numbers for each, one pair after the other, as the index of a
   * three.js `LineSegments`. Each rests at the distance between its two particles at the start.
   */
  springs?: ArrayLike<number>
  /** How much a spring gives, in millimeters per newton: 0 is a rod. Default: 0. */
  give?: number
  /** How fast a spring's own swing dies, a damping ratio: 0 never, 1 with no bounce. Default: 0. */
  damping?: number
}

/** What one spring may have of its own. */
export interface SpringOptions {
  /** Its length at rest, in meters. Default: the distance between its particles at the start. */
  rest?: number
  /** How much it gives, in millimeters per newton. Default: the body's. */
  give?: number
  /** How fast its own swing dies. Default: the body's. */
  damping?: number
}

/** A body of particles joined by springs, as it is given. */
export class SoftBody {
  private readonly positions: Float32Array
  private readonly springs: { a: number; b: number; options: SpringOptions }[] = []
  private readonly held = new Set<number>()
  /** What it is made of, as it was made; nothing for the material of the world's particles. */
  readonly material: Material | undefined
  private readonly give: number
  private readonly damping: number
  /** The name of its first particle in its world, once the world has started; -1 before. */
  first = -1

  /** @throws {RangeError} If a position, a spring or a number cannot be. */
  constructor(options: SoftBodyOptions) {
    const { positions, springs = [], give = 0, damping = 0 } = options
    if (positions.length === 0 || positions.length % 4 !== 0) {
      throw new RangeError(
        'a soft body has four numbers for each particle, and one particle at least',
      )
    }
    for (let i = 0; i < positions.length; i++) {
      if (!Number.isFinite(positions[i]) || (i % 4 === 3 && positions[i] < 0)) {
        throw new RangeError(`position ${i >> 2} of a soft body is not a number, or 1 / mass < 0`)
      }
    }
    if (!(give >= 0) || !(damping >= 0)) {
      throw new RangeError('the give and the damping of a soft body must be 0 or more')
    }
    if (springs.length % 2 !== 0) throw new RangeError('springs come in pairs of particle numbers')
    this.positions = Float32Array.from(positions)
    this.give = give
    this.material = options.material
    this.damping = damping
    for (let k = 0; k < springs.length; k += 2) this.spring(springs[k], springs[k + 1])
  }

  /** How many particles it has. */
  get count(): number {
    return this.positions.length / 4
  }

  /** Adds a spring between particles `a` and `b`, with its own values if given. */
  spring(a: number, b: number, options: SpringOptions = {}): this {
    for (const k of [a, b]) {
      if (!(Number.isInteger(k) && k >= 0 && k < this.count)) {
        throw new RangeError(`no particle ${k} in a soft body of ${this.count}`)
      }
    }
    if (a === b) throw new RangeError('a spring joins two particles, not one')
    const { rest, give, damping } = options
    if (
      (rest !== undefined && !(rest > 0)) ||
      (give !== undefined && !(give >= 0)) ||
      (damping !== undefined && !(damping >= 0))
    ) {
      throw new RangeError(
        'the rest length of a spring is more than 0, its give and damping 0 or more',
      )
    }
    this.springs.push({ a, b, options })
    return this
  }

  /** Holds particles where they start, as if their mass had no end. */
  pin(...particles: number[]): this {
    for (const k of particles) {
      if (!(Number.isInteger(k) && k >= 0 && k < this.count)) {
        throw new RangeError(`no particle ${k} in a soft body of ${this.count}`)
      }
      this.held.add(k)
    }
    return this
  }

  /**
   * Its particles and springs, for the world when it starts. The radius is the world's: the
   * particles are where they were given.
   *
   * @internal
   */
  weave(_radius: number): Woven {
    const positions = Float32Array.from(this.positions)
    for (const k of this.held) positions[k * 4 + 3] = 0
    const groups = new SpringGroups()
    const links: Link[] = this.springs.map(({ a, b, options }) => {
      const far = Math.hypot(
        positions[a * 4] - positions[b * 4],
        positions[a * 4 + 1] - positions[b * 4 + 1],
        positions[a * 4 + 2] - positions[b * 4 + 2],
      )
      const rest = options.rest ?? far
      if (!(rest > 0)) {
        throw new RangeError(
          `particles ${a} and ${b} of a soft body start in one place: give their spring a rest`,
        )
      }
      return [
        a,
        b,
        groups.take(a, b),
        rest,
        false,
        (options.give ?? this.give) / 1000,
        options.damping ?? this.damping,
      ]
    })
    return { positions, links }
  }
}
