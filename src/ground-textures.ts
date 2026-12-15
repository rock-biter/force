// The heights of a ground with hills on the GPU (decision 105): two textures of one float a
// point, which the shaders of the particles and of the bodies read with textureLoad. The world
// makes them when it starts and gives them to both, and writes them again when the ground is
// given other heights (decision 108).

import topsCode from './shaders/particles/ground-tops.wgsl?raw'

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

/** The two textures of a ground, and how to give them heights. */
export interface GroundTextures {
  heights: GPUTexture
  tops: GPUTexture
  /**
   * Gives the heights, `rows × columns` numbers, row after row: they are written in the first
   * texture, and a compute pass works out the second from it, on the GPU.
   */
  write(heights: Float32Array): void
  destroy(): void
}

// The pipeline that works out the tops, made once for each device.
const pipelines = new WeakMap<GPUDevice, GPUComputePipeline>()

/**
 * Makes the two textures of a grid of `columns × rows` heights, with nothing in them yet. The
 * first can also be written by a compute shader of one's own, as a storage texture.
 */
export function makeGroundTextures(
  device: GPUDevice,
  columns: number,
  rows: number,
): GroundTextures {
  const texture = () =>
    device.createTexture({
      size: [columns, rows],
      format: 'r32float',
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.STORAGE_BINDING |
        GPUTextureUsage.COPY_DST,
    })
  const heights = texture()
  const tops = texture()
  let pipeline = pipelines.get(device)
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: topsCode }) },
    })
    pipelines.set(device, pipeline)
  }
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: heights.createView() },
      { binding: 1, resource: tops.createView() },
    ],
  })
  const highest = pipeline
  return {
    heights,
    tops,
    write(data) {
      if (data.length !== columns * rows) {
        throw new RangeError(
          `a ground of ${columns} × ${rows} has ${columns * rows} heights, got ${data.length}`,
        )
      }
      device.queue.writeTexture(
        { texture: heights },
        data as Float32Array<ArrayBuffer>,
        { bytesPerRow: columns * 4 },
        [columns, rows],
      )
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginComputePass()
      pass.setPipeline(highest)
      pass.setBindGroup(0, group)
      pass.dispatchWorkgroups(Math.ceil(columns / 8), Math.ceil(rows / 8))
      pass.end()
      device.queue.submit([encoder.finish()])
    },
    destroy() {
      heights.destroy()
      tops.destroy()
    },
  }
}
