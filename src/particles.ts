// A set of loose particles, joined to nothing: made with `new` and given to a world with
// `world.add` (decision 081). It holds how they start; the world puts them in its buffers when it
// starts, next to those of every other set.

import type { Material } from './material.js'

export interface ParticlesOptions {
  /**
   * What it is made of: how much it grips where it touches another thing (decision 101).
   * Default: the material of the world's particles, `world.particles.material`.
   */
  material?: Material
  /**
   * Four numbers for each particle: where it starts, in meters, and 1 / its mass, 0 for one that
   * never moves.
   */
  positions: Float32Array
  /**
   * The radius of each particle, in meters: in a world made with `sizes`, and only there. Default:
   * all of the world's radius.
   */
  sizes?: Float32Array
  /** Three numbers for each particle: how fast it goes when the world starts, in m/s. Default: at rest. */
  velocities?: Float32Array
}

/** A set of loose particles. */
export class Particles {
  /** Where each starts and 1 / its mass: four numbers each. */
  readonly positions: Float32Array
  /** What it is made of, as it was made; nothing for the material of the world's particles. */
  readonly material: Material | undefined
  /** The radius of each, when it was given. */
  readonly sizes: Float32Array | undefined
  /** How fast each goes at the start, three numbers each, when it was given. */
  readonly velocities: Float32Array | undefined

  /**
   * @throws {RangeError} If the positions are not four numbers each, one of them is not a number or
   * a 1 / mass is less than 0, the sizes are not one for each particle and more than 0, or the
   * velocities not three numbers each.
   */
  constructor(options: ParticlesOptions) {
    const { positions, sizes, velocities } = options
    this.material = options.material
    if (positions.length === 0 || positions.length % 4 !== 0) {
      throw new RangeError(
        `positions must hold four numbers for each particle, got ${positions.length}`,
      )
    }
    // Three numbers each in place of four, x, y and z alone, often come to a length that fits: then
    // coordinates are read as 1 / mass, and one below 0 sends the particle, and all it touches, off.
    for (let i = 0; i < positions.length; i++) {
      if (!Number.isFinite(positions[i]) || (i % 4 === 3 && positions[i] < 0)) {
        const what = ['x', 'y', 'z', '1 / mass'][i % 4]
        throw new RangeError(
          `particle ${i >> 2} has ${positions[i]} as its ${what}: positions are four numbers for each particle, x, y, z and 1 / mass, 0 or more`,
        )
      }
    }
    if (sizes) {
      if (sizes.length !== positions.length / 4) {
        throw new RangeError(
          `sizes must hold a radius for each of the ${positions.length / 4} particles, got ${sizes.length}`,
        )
      }
      if (!sizes.every((r) => r > 0)) throw new RangeError('every radius must be more than 0')
    }
    if (velocities) {
      if (velocities.length !== (positions.length / 4) * 3) {
        throw new RangeError(
          `velocities must hold three numbers for each of the ${positions.length / 4} particles, got ${velocities.length}`,
        )
      }
      if (!velocities.every(Number.isFinite))
        throw new RangeError('every velocity must be a number')
    }
    this.positions = positions
    this.sizes = sizes
    this.velocities = velocities
  }

  /** How many particles the set has. */
  get count(): number {
    return this.positions.length / 4
  }
}
