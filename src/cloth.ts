// A cloth: columns × rows particles one diameter apart, joined by springs (decision 082), and laid
// out as a three.js `PlaneGeometry` is: in its own XY plane, the first row on top, each row from
// left to right. So particle i of a cloth is vertex i of a PlaneGeometry with columns − 1 and
// rows − 1 segments, by its name: the rows of the particles change at every step, and a renderer
// finds a name's row in the world's register. Made with `new` and added to a world (decision 081):
// the world lays it out when it starts, when it knows the radius.

import type { Body, Quat, Vec3 } from './bodies.js'
import type { Material } from './material.js'
import type { Link } from './particle-passes.js'
import { rotate, tiedIn, type Woven } from './rope.js'

export interface ClothOptions {
  /**
   * What it is made of: how much it grips where it touches another thing (decision 101).
   * Default: the material of the world's particles, `world.particles.material`.
   */
  material?: Material
  /** Particles across, along x before it is turned. */
  columns: number
  /** Particles down, along y before it is turned. */
  rows: number
  /** Where its middle is, in meters. Default: the origin. */
  position?: Vec3
  /** How it is turned, as a quaternion: a PlaneGeometry faces +z before it is. Default: not turned. */
  turn?: Quat
  /**
   * Springs for each particle: 4, to its neighbours along its row and its column, which keep the
   * cloth from stretching; 8, with the diagonals too, which keep its squares from slanting; 12, with
   * links two places further along as well, which resist folding (decision 041). Default: 12.
   */
  links?: 4 | 8 | 12
  /** How much a spring gives, in millimeters per newton: 0 is a rod. Default: 0. */
  give?: number
  /** How much a link against folding gives, in millimeters per newton. Default: 1. */
  bendGive?: number
  /** How fast a spring's own swing dies, a damping ratio: 0 never, 1 with no bounce. Default: 0. */
  damping?: number
  /** The mass of a particle, in kg, or the mass of the particle in column a of row b. Default: 1. */
  mass?: number | ((column: number, row: number) => number)
  /**
   * In meters: rigid bodies and loose particles meet the cloth as a surface this thick, pushed
   * along its normal blended over its neighbours, not as its spheres (decision 094). Every cloth
   * of a world that has one has the same. Default: none, its spheres.
   */
  thickness?: number
}

/** A cloth of particles joined by springs. */
export class Cloth {
  readonly columns: number
  readonly rows: number
  private readonly options: ClothOptions
  /** What each particle that is held is held by: a body, or the world with none. */
  private readonly held = new Map<number, Body | undefined>()
  /** The name of its first particle in the world it is in, once the world has started; -1 before. */
  first = -1
  /** What it is made of, as it was made; nothing for the material of the world's particles. */
  readonly material: Material | undefined
  /** The thickness it was given, in meters, if any (decision 094). */
  readonly thickness: number | undefined

  /** @throws {RangeError} If a size or a number cannot be. */
  constructor(options: ClothOptions) {
    const { columns, rows, links = 12 } = options
    if (!(Number.isInteger(columns) && columns >= 2 && Number.isInteger(rows) && rows >= 2)) {
      throw new RangeError(`a cloth has 2 columns and 2 rows at least, got ${columns} × ${rows}`)
    }
    if (![4, 8, 12].includes(links))
      throw new RangeError(`a cloth has 4, 8 or 12 links, got ${links}`)
    if (
      !((options.give ?? 0) >= 0) ||
      !((options.bendGive ?? 1) >= 0) ||
      !((options.damping ?? 0) >= 0)
    ) {
      throw new RangeError('the give and the damping of a cloth must be 0 or more')
    }
    // a mass for each particle, given as a function, is asked when the world starts
    if (typeof options.mass === 'number' && !(options.mass > 0)) {
      throw new RangeError(
        `the mass of a particle of a cloth must be more than 0, got ${options.mass}`,
      )
    }
    const { thickness } = options
    if (thickness !== undefined && !(thickness > 0 && Number.isFinite(thickness))) {
      throw new RangeError(`the thickness of a cloth must be more than 0 meters, got ${thickness}`)
    }
    this.thickness = thickness
    this.material = options.material
    this.columns = columns
    this.rows = rows
    this.options = { ...options }
  }

  /** How many particles it has. */
  get count(): number {
    return this.columns * this.rows
  }

  /**
   * Holds the particle in column a of row b where it starts, as if its mass had no end. Or ties it
   * to a rigid body, where it is on it when the world starts: each then pulls the other.
   */
  pin(column: number, row: number, body?: Body): this {
    if (!(column >= 0 && column < this.columns && row >= 0 && row < this.rows)) {
      throw new RangeError(`no particle in column ${column} of row ${row}`)
    }
    this.held.set(column + row * this.columns, body)
    return this
  }

  /** Holds a whole row, or ties it to a rigid body: 0 is the top one. */
  pinRow(row: number, body?: Body): this {
    for (let a = 0; a < this.columns; a++) this.pin(a, row, body)
    return this
  }

  /** Holds a whole column, or ties it to a rigid body: 0 is the left one. */
  pinColumn(column: number, body?: Body): this {
    for (let b = 0; b < this.rows; b++) this.pin(column, b, body)
    return this
  }

  /** Holds its four corners, or ties them to a rigid body: `size` particles each way at each, 1 by default. */
  pinCorners(size = 1, body?: Body): this {
    for (let b = 0; b < this.rows; b++)
      for (let a = 0; a < this.columns; a++)
        if (Math.min(a, this.columns - 1 - a) < size && Math.min(b, this.rows - 1 - b) < size) {
          this.pin(a, b, body)
        }
    return this
  }

  /** The rigid bodies it is tied to, one as many times as it is. @internal */
  get tiedTo(): Body[] {
    return [...this.held.values()].filter((body) => body !== undefined)
  }

  /**
   * Its particles and springs, for particles of `radius`, one diameter apart: for the world, when
   * it starts. The groups: links along a row that start at an even column, at an odd one, the same
   * down the columns and for each diagonal; a link against folding from column a is in one group
   * when a / 2, rounded down, is even, in another when it is odd. No two of a group share a
   * particle, so the GPU solves a group at once; two cloths share none either.
   *
   * @internal
   */
  weave(radius: number): Woven {
    const { columns, rows, options } = this
    const gap = 2 * radius
    const linksEach = options.links ?? 12
    const turn = options.turn ?? [0, 0, 0, 1]
    const middle = options.position ?? [0, 0, 0]
    const compliance = (options.give ?? 0) / 1000
    const bend = (options.bendGive ?? 1) / 1000
    const damping = options.damping ?? 0
    const positions = new Float32Array(columns * rows * 4)
    const links: Link[] = []
    const name = (a: number, b: number) => a + b * columns
    const still = (i: number) => this.held.has(i) && !this.held.get(i)
    for (let b = 0; b < rows; b++)
      for (let a = 0; a < columns; a++) {
        const i = name(a, b)
        // as a PlaneGeometry: x across from the left, y down from the top, then turned and moved
        const local: Vec3 = [(a - (columns - 1) / 2) * gap, ((rows - 1) / 2 - b) * gap, 0]
        const [x, y, z] = rotate(turn, local)
        const mass = typeof options.mass === 'function' ? options.mass(a, b) : (options.mass ?? 1)
        if (!(mass > 0))
          throw new RangeError(`the mass of a particle of a cloth must be more than 0`)
        positions.set(
          // tied to a body it keeps its mass, which the body then carries
          [middle[0] + x, middle[1] + y, middle[2] + z, still(i) ? 0 : 1 / mass],
          i * 4,
        )
        const right = a + 1 < columns
        const below = b + 1 < rows
        if (right) links.push([i, i + 1, a % 2, gap, false, compliance, damping])
        if (below) links.push([i, name(a, b + 1), 2 + (b % 2), gap, false, compliance, damping])
        if (linksEach >= 12) {
          if (a + 2 < columns) {
            links.push([i, i + 2, 8 + (Math.floor(a / 2) % 2), 2 * gap, true, bend, damping])
          }
          if (b + 2 < rows) {
            links.push([
              i,
              name(a, b + 2),
              10 + (Math.floor(b / 2) % 2),
              2 * gap,
              true,
              bend,
              damping,
            ])
          }
        }
        if (linksEach < 8 || !right || !below) continue
        links.push([
          i,
          name(a + 1, b + 1),
          4 + (a % 2),
          gap * Math.SQRT2,
          false,
          compliance,
          damping,
        ])
        links.push([
          i + 1,
          name(a, b + 1),
          6 + (a % 2),
          gap * Math.SQRT2,
          false,
          compliance,
          damping,
        ])
      }
    return { positions, links, tied: tiedIn(this.held) }
  }
}
