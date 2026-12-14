// A wall: a plane with no end that bodies and particles meet (decision 084), said as three.js
// says a `Plane`. Given to a world with `world.add`, it stays where it was made (decision 086):
// walls set the limits of a scene, and what moves is a body.

import type { Vec3 } from './bodies.js'
import type { Material } from './material.js'

export interface WallOptions {
  /** The way out of the wall, toward where things are. Any length: it is made of length 1. */
  normal: Vec3
  /**
   * Where the plane is, as three.js's `Plane` says it: a point p is on the wall where
   * normal · p + constant = 0. A wall at x = −12 that faces +x has a constant of 12. Default: 0,
   * a wall through the center of the world.
   */
  constant?: number
  /** What it is made of, for the bodies that touch it. Default: the material of the world. */
  material?: Material
}

/** A plane with no end that bodies and particles meet. */
export class Wall {
  /** The way out of the wall, toward where things are. */
  readonly normal: Vec3
  /** Where the plane is: normal · p + constant = 0 on it. */
  readonly constant: number
  /** What it is made of, as it was made; nothing for the material of the world it is in. */
  readonly material: Material | undefined

  /** @throws {RangeError} If the normal has no length, or a number is not finite. */
  constructor(options: WallOptions) {
    this.normal = options.normal
    this.constant = options.constant ?? 0
    this.material = options.material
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
