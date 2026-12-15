import type { GroundWriter } from './ground-textures.js'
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

/** What a ground asks of the world it is in: to compile its shader, and to read its heights back. */
interface GroundWorld {
  animate(code?: string): Promise<void>
  compute(write?: GroundWriter): void
  textures(): { heights: GPUTexture; previous: GPUTexture } | undefined
  read(): Promise<Float32Array>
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
  /** The shader that writes the heights, if any (decision 109), and how its world runs it. */
  private code: string | undefined
  private world: GroundWorld | undefined
  /** Passes of one's own that write the heights, if any (decision 111). */
  private passes: GroundWriter | undefined
  /** Whether the texture of the heights was written from outside since the last steps. */
  private written = false
  /**
   * Eight numbers for the shader that writes the heights, which reads them with `value(k)`:
   * change them at any time, they are sent before the next steps.
   */
  readonly values = new Float32Array(8)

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
   * their contacts with the ground again. The same grid and size at other heights is the same
   * ground gone there over the next step, and it carries what lies on it (decision 110); with
   * another grid or size it is another ground, and what ends up under it is put back on it.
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
   * Has the heights written by a shader, on the GPU, before every step of its world (decision
   * 109): for a ground that moves at every frame. `code` is WGSL with a
   * function that says how high a point is:
   *
   *     fn height(place: vec2f, base: f32, time: f32) -> f32
   *
   * `place` is the x and the z of the point, in meters; `base`, the height it has from the
   * numbers given with `new Ground` or `update`; `time`, the seconds of simulated time. The code
   * can read `ground.values` with `value(k)`, k from 0 to 7, and have functions of its own. With
   * no code the shader is taken away, and the ground stays as it last was.
   *
   * The heights are then on the GPU alone: `heights` and `heightAt` go on saying those last
   * given as numbers, until `read`. The shader runs before each step, and the ground carries
   * what lies on it from the heights of one step to those of the next (decision 110).
   *
   * Resolves when the shader is compiled: at once, before `init`, which compiles it.
   *
   * @throws {Error} For a level ground, or if the code does not compile: with what the compiler says.
   */
  async animate(code?: string): Promise<void> {
    if (!this.grid) {
      throw new Error(
        'a level ground has no heights to write: make the world with a ground with hills',
      )
    }
    await this.world?.animate(code) // first: code that does not compile changes nothing
    this.code = code
    if (code !== undefined) this.passes = undefined
  }

  /**
   * Has the heights written by compute passes of one's own, before every step of its world
   * (decision 111): for what a function of a place and a time cannot say, as a ground that is
   * dug where it was dug before, or that reads the bodies on it. `write` is called before each
   * step with an encoder and the textures: it adds its passes, which write `heights` and may
   * read `previous`, the heights of one step ago, and `base`, those given as numbers. The
   * engine then works out what it derives from the heights, and the ground carries what lies on
   * it from `previous` to `heights` (decision 110). With nothing, the passes are taken away.
   *
   * The textures are other ones after a change of grid: make bind groups for those given, each
   * time they are not the ones of the last call.
   *
   * @throws {Error} For a level ground.
   */
  compute(write?: GroundWriter): void {
    if (!this.grid) {
      throw new Error(
        'a level ground has no heights to write: make the world with a ground with hills',
      )
    }
    this.passes = write
    if (write) this.code = undefined
    this.world?.compute(write)
  }

  /** The passes of one's own that write the heights, as they were given, if any. */
  get writer(): GroundWriter | undefined {
    return this.passes
  }

  /**
   * The texture of the heights on the GPU, once the world has started: one 32-bit float a point
   * (`r32float`), which a compute shader can write as a storage texture, at any time between
   * two `update` of the world. After writing it, say so with `wrote`. Another texture after a
   * change of grid.
   */
  get texture(): GPUTexture | undefined {
    return this.world?.textures()?.heights
  }

  /** The heights as the last step left them: to read, for a shader that writes `texture`. */
  get before(): GPUTexture | undefined {
    return this.world?.textures()?.previous
  }

  /**
   * Says that `texture` was written from outside: before its next steps the world works out
   * what it derives from the heights, wakes the bodies, and carries what lies on the ground
   * from where it was to where it is.
   */
  wrote(): void {
    this.written = true
  }

  /**
   * Whether the texture was written from outside since this was last asked. For `World`.
   *
   * @internal
   */
  takeWritten(): boolean {
    const written = this.written
    this.written = false
    return written
  }

  /** The shader that writes the heights, as it was given, if any. */
  get shader(): string | undefined {
    return this.code
  }

  /**
   * Reads the heights back from the GPU, where a shader wrote them: `heights` and `heightAt`
   * then say the ground as it is now. Async: a frame or two. Before `init`, nothing to read.
   */
  async read(): Promise<void> {
    const { grid, world } = this
    if (!grid || !world) return
    const { columns, rows } = grid
    const heights = await world.read()
    // the grid may have changed while the answer was on its way: then it is of another ground
    if (this.grid === grid && heights.length === columns * rows) this.grid = { ...grid, heights }
  }

  /**
   * Ties the ground to the world it is in, which runs its shader and reads its heights. For
   * `World`, when it starts.
   *
   * @internal
   */
  attach(world: GroundWorld | undefined): void {
    this.world = world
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
