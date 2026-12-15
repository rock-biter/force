import type { Material } from './material.js'
import { Wall } from './wall.js'

/** The grid of heights of a ground with hills: what `new Ground` and `ground.update` take. */
export interface GroundHeights {
  /**
   * A height for each point of a grid, in meters, row after row, `rows × columns` numbers. Laid
   * out as the vertices of a three.js `PlaneGeometry(size[0], size[1], columns − 1, rows − 1)`
   * turned to lie flat with `rotateX(−π / 2)`: the first row is the one farthest along −z, and
   * each row goes from −x to +x, around the origin. Height k is the y of vertex k.
   */
  heights: ArrayLike<number>
  /** Points of the grid along z, 2 at least. */
  rows: number
  /** Points of the grid along x, 2 at least. */
  columns: number
  /** How wide the ground is along x and along z, in meters. */
  size: readonly [x: number, z: number]
}

export interface GroundOptions extends Partial<GroundHeights> {
  /** What it is made of, for what touches it. Default: the material of the world. */
  material?: Material
}

/** The most points a ground with hills has along x or along z: as many as a texture is wide. */
export const GROUND_POINTS = 8192

/**
 * The ground of a world (decision 079): a world has none unless it is given one, and then things
 * rest on it. With no numbers it is flat and level, at y = 0: a wall that faces up (decision
 * 084), one of the 6 a world can have. With `heights` it has hills (decision 104): a grid of
 * heights, each square of it two triangles, cut as three.js cuts a plane. Particles, ropes,
 * cloths, soft bodies and rigid bodies meet a ground with hills. It does not move by itself, and
 * `update` gives it other heights while the world runs (decision 108).
 */
export class Ground {
  /** How high a level ground is, in meters: 0, the only height there is for one. */
  readonly height = 0
  /** The wall a level ground is; a ground with hills is no wall, and has none. */
  readonly wall: Wall | undefined
  /** What it is made of, as it was made; nothing for the material of the world. */
  readonly material: Material | undefined
  private grid:
    | { heights: Float32Array; rows: number; columns: number; size: readonly [number, number] }
    | undefined
  /** How many times the heights were given: the world writes them again when it changes. */
  private given = 0
  /** How narrow a square may be, in meters: the radius of the particles of the world it is in. */
  private narrowest = 0

  /**
   * @throws {RangeError} If the heights are not `rows × columns` numbers, the grid has fewer than
   * 2 points along a side or more than 8192, or the size is not more than 0.
   */
  constructor(options: GroundOptions = {}) {
    this.material = options.material
    if (options.heights === undefined) {
      if (options.rows !== undefined || options.columns !== undefined || options.size) {
        throw new RangeError('rows, columns and size say a ground with hills: give its heights too')
      }
      this.wall = new Wall({ normal: [0, 1, 0], constant: 0, material: options.material })
      return
    }
    this.grid = checked(options, 0)
  }

  /** The heights of a ground with hills, row after row; nothing for a level one. */
  get heights(): Float32Array | undefined {
    return this.grid?.heights
  }

  /** Points of the grid along z; 0 for a level ground. */
  get rows(): number {
    return this.grid?.rows ?? 0
  }

  /** Points of the grid along x; 0 for a level ground. */
  get columns(): number {
    return this.grid?.columns ?? 0
  }

  /** How wide a ground with hills is along x and along z, in meters. */
  get size(): readonly [x: number, z: number] {
    return this.grid?.size ?? [0, 0]
  }

  /** Meters between two points of the grid, along x and along z; 0 for a level ground. */
  get cell(): readonly [x: number, z: number] {
    if (!this.grid) return [0, 0]
    return [this.size[0] / (this.columns - 1), this.size[1] / (this.rows - 1)]
  }

  /** The x and the z of the first height: the corner at −x and −z. */
  get origin(): readonly [x: number, z: number] {
    return [-this.size[0] / 2, -this.size[1] / 2]
  }

  /**
   * Gives a ground with hills other heights, and another grid or another size if they are said
   * (decision 108): only what is given changes. It can be called while the world runs: the world
   * writes the heights on the GPU before its next steps, wakes the bodies that sleep, and finds
   * their contacts with the ground again. What ends up under the new ground is put back on it.
   * The ground does not carry what lies on it: to the engine it has moved all at once.
   *
   * @throws {Error} For a level ground: its world was made with no shader that reads heights.
   * @throws {RangeError} If the grid cannot be, or its squares are narrower than the radius of
   * the particles of the world it is in: then the ground stays as it was.
   */
  update(change: Partial<GroundHeights>): void {
    const { grid } = this
    if (!grid) {
      throw new Error(
        'a level ground has no heights to change: make the world with a ground with hills',
      )
    }
    this.grid = checked({ ...grid, ...change }, this.narrowest)
    this.given++
  }

  /**
   * How many times the heights were given, for the world: it writes them when this changes.
   *
   * @internal
   */
  get version(): number {
    return this.given
  }

  /**
   * Tells the ground the least a square of it may be wide, in meters: the radius of the
   * particles of the world it is in. For `World`.
   *
   * @internal
   * @throws {RangeError} If its squares are narrower already.
   */
  atLeast(meters: number): void {
    if (this.grid && Math.min(...this.cell) < meters) {
      throw new RangeError(
        `the squares of the ground, ${this.cell.join(' × ')} m, must be as wide as the radius of the particles at least, ${meters} m`,
      )
    }
    this.narrowest = meters
  }

  /**
   * How high the ground is at x and z, in meters: on the triangle the engine and three.js have
   * there, not a blend of the four heights around. Nothing where the ground does not reach. For
   * putting things on the ground: nothing is read from the GPU.
   */
  heightAt(x: number, z: number): number | undefined {
    const { grid } = this
    if (!grid) return 0
    const { heights, columns, rows } = grid
    const [cellX, cellZ] = this.cell
    const [x0, z0] = this.origin
    const u = (x - x0) / cellX
    const v = (z - z0) / cellZ
    if (!(u >= 0 && v >= 0 && u <= columns - 1 && v <= rows - 1)) return undefined
    // the square, and how far along it: the last square takes its far edge too
    const column = Math.min(Math.floor(u), columns - 2)
    const row = Math.min(Math.floor(v), rows - 2)
    const s = u - column
    const t = v - row
    const at = (c: number, r: number) => heights[c + r * columns]
    const a = at(column, row)
    const b = at(column, row + 1)
    const c = at(column + 1, row + 1)
    const d = at(column + 1, row)
    // cut from b to d: the triangle a b d on the side of a, the triangle b c d on that of c
    if (s + t <= 1) return a + (d - a) * s + (b - a) * t
    return c + (b - c) * (1 - s) + (d - c) * (1 - t)
  }
}

/** A grid of heights as the ground keeps it, or an error that says why it cannot be. */
function checked(
  options: Partial<GroundHeights>,
  narrowest: number,
): { heights: Float32Array; rows: number; columns: number; size: readonly [number, number] } {
  const { heights, rows = 0, columns = 0, size = [0, 0] } = options
  for (const [name, count] of [
    ['rows', rows],
    ['columns', columns],
  ] as const) {
    if (!(Number.isInteger(count) && count >= 2 && count <= GROUND_POINTS)) {
      throw new RangeError(
        `the ${name} of a ground are a whole number from 2 to ${GROUND_POINTS}, got ${count}`,
      )
    }
  }
  if (!heights || heights.length !== rows * columns) {
    throw new RangeError(
      `a ground of ${rows} rows and ${columns} columns has ${rows * columns} heights, got ${heights?.length}`,
    )
  }
  if (!(size[0] > 0 && size[1] > 0 && Number.isFinite(size[0] + size[1]))) {
    throw new RangeError(`the size of a ground must be more than 0 meters each way, got ${size}`)
  }
  const cell = [size[0] / (columns - 1), size[1] / (rows - 1)]
  if (Math.min(...cell) < narrowest) {
    throw new RangeError(
      `the squares of the ground, ${cell.join(' × ')} m, must be as wide as the radius of the particles at least, ${narrowest} m`,
    )
  }
  const copy = Float32Array.from(heights) // its own: what was given can change after
  if (!copy.every(Number.isFinite)) {
    throw new RangeError('every height of a ground must be a number')
  }
  return { heights: copy, rows, columns, size: [size[0], size[1]] }
}
