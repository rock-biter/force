// A set of loose particles, joined to nothing: made with `new` and given to a world with
// `world.add` (decision 081). It holds how they start; the world puts them in its buffers when it
// starts, next to those of every other set.

export interface ParticlesOptions {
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
}

/** A set of loose particles. */
export class Particles {
  /** Where each starts and 1 / its mass: four numbers each. */
  readonly positions: Float32Array
  /** The radius of each, when it was given. */
  readonly sizes: Float32Array | undefined

  /**
   * @throws {RangeError} If the positions are not four numbers each, or the sizes are not one for
   * each particle and more than 0.
   */
  constructor(options: ParticlesOptions) {
    const { positions, sizes } = options
    if (positions.length === 0 || positions.length % 4 !== 0) {
      throw new RangeError(
        `positions must hold four numbers for each particle, got ${positions.length}`,
      )
    }
    if (sizes) {
      if (sizes.length !== positions.length / 4) {
        throw new RangeError(
          `sizes must hold a radius for each of the ${positions.length / 4} particles, got ${sizes.length}`,
        )
      }
      if (!sizes.every((r) => r > 0)) throw new RangeError('every radius must be more than 0')
    }
    this.positions = positions
    this.sizes = sizes
  }

  /** How many particles the set has. */
  get count(): number {
    return this.positions.length / 4
  }
}
