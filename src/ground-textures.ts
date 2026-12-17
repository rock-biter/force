// The heights of a ground with hills on the GPU (decision 105): two textures of one float a
// point, which the shaders of the particles and of the bodies read with textureLoad. The world
// makes them when it starts and gives them to both, and writes them again when the ground is
// given other heights (decision 108).

import animateCode from './shaders/particles/ground-animate.wgsl?raw'
import topsCode from './shaders/particles/ground-tops.wgsl?raw'

/** A ground with hills as the passes take it: its grid, and its textures on the GPU. */
export interface GroundOnGpu {
  /** One height a point, in meters: `columns` wide and `rows` high. */
  heights: GPUTexture
  /** For each point, the highest of the points two rows and two columns around it. */
  tops: GPUTexture
  /** The heights the ground had before those it has now: for a ground that moves (decision 110). */
  previous: GPUTexture
  columns: number
  rows: number
  /** The x and the z of the first height, in meters. */
  origin: readonly [x: number, z: number]
  /** Meters between two heights, along x and along z. */
  cell: readonly [x: number, z: number]
}

/**
 * What a pass of one's own that writes the ground is given, at each step (decision 111): the
 * textures, all of one 32-bit float a point (`r32float`), and where and when.
 */
export interface GroundStep {
  /** The heights to write: bind it as `texture_storage_2d<r32float, write>`. */
  heights: GPUTexture
  /** The heights as they were one step ago: to read, as `texture_2d<f32>`. */
  previous: GPUTexture
  /** The heights given as numbers, with `new Ground` or `update`: to read. */
  base: GPUTexture
  columns: number
  rows: number
  /** The x and the z of the first height, in meters. */
  origin: readonly [x: number, z: number]
  /** Meters between two heights, along x and along z. */
  cell: readonly [x: number, z: number]
  /** The seconds of simulated time at the step that follows, and how long a step lasts. */
  time: number
  step: number
}

/**
 * A pass of one's own that writes the heights: it adds its compute passes to the encoder. It
 * gives `false` for a step in which it writes nothing: the ground then stays, nothing is worked
 * out again and no body wakes, and what it added to the encoder is not sent.
 */
// biome-ignore lint/suspicious/noConfusingVoidType: a writer that returns nothing is the common case
export type GroundWriter = (encoder: GPUCommandEncoder, at: GroundStep) => boolean | void

/** The textures of a ground, and how to give them heights. */
export interface GroundTextures {
  heights: GPUTexture
  tops: GPUTexture
  /** The heights there were before the last ones given: see `write` and `drive`. */
  previous: GPUTexture
  /**
   * Gives the heights, `rows × columns` numbers, row after row: they are written in the first
   * texture, and a compute pass works out the second from it, on the GPU. Those there were are
   * kept in `previous`; unless `moved` is false, for a ground that is another, not the same one
   * gone elsewhere: then `previous` is given the new heights too.
   */
  write(heights: Float32Array, moved?: boolean): void
  /**
   * Has the heights written by a shader from now on (decision 109): WGSL with a function
   * `fn height(place: vec2f, base: f32, time: f32) -> f32`. The heights given with `write` are
   * then what the function reads as `base`. With nothing, the shader is taken away, and the
   * heights stay as it last wrote them. Resolves when the shader is compiled.
   *
   * @throws {Error} If the code does not compile: with what the compiler says, and where.
   */
  animate(code?: string): Promise<void>
  /**
   * Has the heights written by passes of one's own from now on (decision 111), in the place of
   * a shader given with `animate`; with nothing, by none.
   */
  compute(writer?: GroundWriter): void
  /** Whether a shader, or passes of one's own, write the heights before each step. */
  readonly animated: boolean
  /**
   * After a step in which the ground moved: the heights there are become those of before, for
   * the next time it moves.
   */
  settle(): void
  /**
   * Runs the shader that writes the heights, if there is one, and works out the tops again:
   * with where the grid is, the seconds of simulated time, and the eight numbers of the user.
   * Says whether the heights were written: not without a shader, and not when the passes of
   * one's own say they wrote nothing in this step.
   */
  drive(frame: {
    origin: readonly [number, number]
    cell: readonly [number, number]
    time: number
    step: number
    values: ArrayLike<number>
  }): boolean
  /** Reads the heights back from the GPU, row after row: as they are now. */
  read(): Promise<Float32Array>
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
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.COPY_SRC,
    })
  const heights = texture()
  const tops = texture()
  const previous = texture()
  let filled = false // whether the heights were ever given: before that, nothing was there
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
  /** Works out the tops from the heights: a compute pass, in an encoder of its own. */
  const encodeTops = (encoder: GPUCommandEncoder) => {
    const pass = encoder.beginComputePass()
    pass.setPipeline(highest)
    pass.setBindGroup(0, group)
    pass.dispatchWorkgroups(Math.ceil(columns / 8), Math.ceil(rows / 8))
    pass.end()
  }
  const upload = (target: GPUTexture, data: Float32Array) =>
    device.queue.writeTexture(
      { texture: target },
      data as Float32Array<ArrayBuffer>,
      { bytesPerRow: columns * 4 },
      [columns, rows],
    )
  // With a shader that writes the heights: the heights given as numbers, which it reads as
  // `base`; its pipeline, its uniform and its group.
  let base: GPUTexture | undefined
  let given: Float32Array | undefined
  let writer: { pipeline: GPUComputePipeline; group: GPUBindGroup; frame: GPUBuffer } | undefined
  // or passes of one's own in the place of that shader
  let custom: GroundWriter | undefined
  return {
    heights,
    tops,
    previous,
    write(data, moved = true) {
      if (data.length !== columns * rows) {
        throw new RangeError(
          `a ground of ${columns} × ${rows} has ${columns * rows} heights, got ${data.length}`,
        )
      }
      given = data
      // with a shader, the numbers are what it starts from, and it writes the heights itself
      if (base) upload(base, data)
      // Those of before are the heights as the last step left them (`settle`); for another
      // ground, or the first heights, they are the same as the new.
      const first = !moved || !filled
      if (first) upload(previous, data)
      filled = true
      // With a shader or passes of one's own the numbers are only what those start from: they
      // write the heights. But the first heights are written here too, for passes that read
      // the heights of before.
      if ((writer || custom) && !first) return
      upload(heights, data)
      const encoder = device.createCommandEncoder()
      encodeTops(encoder)
      device.queue.submit([encoder.finish()])
    },
    async animate(code) {
      if (code === undefined) {
        writer?.frame.destroy()
        writer = undefined
        return
      }
      const module = device.createShaderModule({ code: `${animateCode}\n${code}` })
      // a shader that does not compile says why here, with the line of the code that was given
      const before = animateCode.split('\n').length
      const { messages } = await module.getCompilationInfo()
      const errors = messages.filter((message) => message.type === 'error')
      if (errors.length > 0) {
        throw new Error(
          `the shader of the ground does not compile:\n${errors
            .map((e) => `line ${e.lineNum - before}, column ${e.linePos}: ${e.message}`)
            .join('\n')}`,
        )
      }
      const made = await device.createComputePipelineAsync({
        layout: 'auto',
        compute: { module, entryPoint: 'groundMain' },
      })
      if (!base) {
        base = texture()
        if (given) upload(base, given)
      }
      const frame = device.createBuffer({
        size: 64,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      })
      writer?.frame.destroy()
      custom = undefined
      writer = {
        pipeline: made,
        frame,
        group: device.createBindGroup({
          layout: made.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: frame } },
            { binding: 1, resource: base.createView() },
            { binding: 2, resource: heights.createView() },
          ],
        }),
      }
    },
    compute(passes) {
      custom = passes
      if (!passes) return
      writer?.frame.destroy()
      writer = undefined
      if (!base) {
        base = texture()
        if (given) upload(base, given)
      }
    },
    get animated() {
      return writer !== undefined || custom !== undefined
    },
    settle() {
      const encoder = device.createCommandEncoder()
      encoder.copyTextureToTexture({ texture: heights }, { texture: previous }, [columns, rows])
      device.queue.submit([encoder.finish()])
    },
    drive({ origin, cell, time, step, values }) {
      if (custom && base) {
        // passes of one's own: they write the heights, then the tops are worked out
        const encoder = device.createCommandEncoder()
        const at = { heights, previous, base, columns, rows, origin, cell, time, step }
        // a step they say they write nothing in: the ground stays, and the encoder is dropped
        if (custom(encoder, at) === false) return false
        encodeTops(encoder)
        device.queue.submit([encoder.finish()])
        filled = true
        return true
      }
      if (!writer) return false
      const data = new Float32Array(16)
      data.set([...origin, ...cell, time])
      for (let k = 0; k < 8; k++) data[8 + k] = values[k] ?? 0
      device.queue.writeBuffer(writer.frame, 0, data)
      const encoder = device.createCommandEncoder()
      filled = true
      const pass = encoder.beginComputePass()
      pass.setPipeline(writer.pipeline)
      pass.setBindGroup(0, writer.group)
      pass.dispatchWorkgroups(Math.ceil(columns / 8), Math.ceil(rows / 8))
      pass.end()
      encodeTops(encoder)
      device.queue.submit([encoder.finish()])
      return true
    },
    async read() {
      // a row of a texture is copied into a buffer in a whole number of 256 bytes
      const stride = Math.ceil((columns * 4) / 256) * 256
      const copy = device.createBuffer({
        size: stride * rows,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      })
      const encoder = device.createCommandEncoder()
      encoder.copyTextureToBuffer(
        { texture: heights },
        { buffer: copy, bytesPerRow: stride, rowsPerImage: rows },
        [columns, rows],
      )
      device.queue.submit([encoder.finish()])
      await copy.mapAsync(GPUMapMode.READ)
      const padded = new Float32Array(copy.getMappedRange())
      const data = new Float32Array(columns * rows)
      for (let row = 0; row < rows; row++) {
        data.set(padded.subarray((row * stride) / 4, (row * stride) / 4 + columns), row * columns)
      }
      copy.unmap()
      copy.destroy()
      return data
    },
    destroy() {
      heights.destroy()
      tops.destroy()
      previous.destroy()
      base?.destroy()
      writer?.frame.destroy()
    },
  }
}
