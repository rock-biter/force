// A wall: a plane with no end that bodies and particles meet (decision 084), said as three.js
// says a `Plane`. Given to a world with `world.add`, and moved by changing its fields: the world
// reads them before every step, and wakes every body when they changed.

import type { Vec3 } from './bodies.js'

export interface WallOptions {
  /** The way out of the wall, toward where things are. Any length: it is made of length 1. */
  normal: Vec3
  /**
   * Where the plane is, as three.js's `Plane` says it: a point p is on the wall where
   * normal · p + constant = 0. A wall at x = −12 that faces +x has a constant of 12. Default: 0,
   * a wall through the center of the world.
   */
  constant?: number
}

/** A plane with no end that bodies and particles meet. */
export class Wall {
  /** The way out of the wall, toward where things are. Change it to turn the wall. */
  normal: Vec3
  /** Where the plane is: normal · p + constant = 0 on it. Change it to move the wall. */
  constant: number

  /** @throws {RangeError} If the normal has no length, or a number is not finite. */
  constructor(options: WallOptions) {
    this.normal = options.normal
    this.constant = options.constant ?? 0
    this.plane()
  }

  /**
   * The wall as four numbers, the normal made of length 1 and the constant with it: as the
   * shaders read it. A normal already of length 1, to a millionth, is kept as it is.
   *
   * @throws {RangeError} If the normal has no length, or a number is not finite.
   */
  plane(): [number, number, number, number] {
    const [x, y, z] = this.normal
    const length = Math.hypot(x, y, z)
    if (!(length > 0) || !Number.isFinite(length)) {
      throw new RangeError(`the normal of a wall must have a length, got ${this.normal}`)
    }
    if (!Number.isFinite(this.constant)) {
      throw new RangeError(`the constant of a wall must be a number, got ${this.constant}`)
    }
    const scale = Math.abs(length - 1) > 1e-6 ? 1 / length : 1
    return [x * scale, y * scale, z * scale, this.constant * scale]
  }
}
