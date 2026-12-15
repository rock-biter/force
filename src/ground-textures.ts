// The heights of a ground with hills on the GPU (decision 105): two textures of one float a
// point, which the shaders of the particles and of the bodies read with textureLoad. The world
// makes them when it starts and gives them to both.

/** A ground with hills as the passes take it: its grid, and its textures on the GPU. */
export interface GroundOnGpu {
  /** One height a point, in meters: `columns` wide and `rows` high. */
  heights: GPUTexture
  /** For each point, the highest of the points two rows and two columns around it. */
  tops: GPUTexture
  columns: number
  rows: number
  /** The x and the z of the first height, in meters. */
  origin: readonly [x: number, z: number]
  /** Meters between two heights, along x and along z. */
  cell: readonly [x: number, z: number]
}

/**
 * For each point of a grid of heights, the highest of the points two rows and two columns
 * around it: what ground.wgsl reads to tell a particle that it is above everything near it.
 * Two passes, along the rows and then along the columns.
 */
export function topsOf(heights: Float32Array, columns: number, rows: number): Float32Array {
  const REACH = 2
  const along = new Float32Array(heights.length)
  const tops = new Float32Array(heights.length)
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      let top = Number.NEGATIVE_INFINITY
      const last = Math.min(column + REACH, columns - 1)
      for (let c = Math.max(column - REACH, 0); c <= last; c++) {
        top = Math.max(top, heights[c + row * columns])
      }
      along[column + row * columns] = top
    }
  }
  for (let row = 0; row < rows; row++) {
    const last = Math.min(row + REACH, rows - 1)
    for (let column = 0; column < columns; column++) {
      let top = Number.NEGATIVE_INFINITY
      for (let r = Math.max(row - REACH, 0); r <= last; r++) {
        top = Math.max(top, along[column + r * columns])
      }
      tops[column + row * columns] = top
    }
  }
  return tops
}

/**
 * Makes the two textures of a grid of heights, `rows × columns` numbers, row after row.
 *
 * @throws {RangeError} If the heights are not as many as the grid has points.
 */
export function makeGroundTextures(
  device: GPUDevice,
  heights: Float32Array,
  columns: number,
  rows: number,
): { heights: GPUTexture; tops: GPUTexture } {
  if (heights.length !== columns * rows) {
    throw new RangeError(
      `a ground of ${columns} × ${rows} has ${columns * rows} heights, got ${heights.length}`,
    )
  }
  const texture = (data: Float32Array) => {
    const made = device.createTexture({
      size: [columns, rows],
      format: 'r32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    })
    device.queue.writeTexture(
      { texture: made },
      data as Float32Array<ArrayBuffer>,
      { bytesPerRow: columns * 4 },
      [columns, rows],
    )
    return made
  }
  return { heights: texture(heights), tops: texture(topsOf(heights, columns, rows)) }
}
