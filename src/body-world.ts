import { Bodies } from './bodies.js'
import { type BodyPasses, makeBodyPasses } from './body-passes.js'
import { FixedTimestep } from './fixed-timestep.js'
import { requestGPUDevice } from './gpu/device.js'

export interface BodyWorldOptions {
  /**
   * The GPU device to simulate on. Give the device your renderer draws with: buffers cannot move
   * between devices, so sharing one keeps the bodies on the GPU (decision 010).
   * Default: FORCE requests a device of its own.
   */
  device?: GPUDevice
  /** How many bodies the world has room for: the size of its buffers, fixed from here on. */
  capacity: number
  /** How strong gravity is, in m/s², down the Y axis (decision 009). Default: 9.81. */
  gravity?: number
  /** µ between two bodies, and between a body and the floor. Default: 0.5. */
  friction?: number
  /** Seconds of simulated time per step. Default: 1/60 (decision 007). */
  step?: number
  /** Steps per frame at most, with the time beyond them thrown away. Default: 4 (decision 007). */
  maxStepsPerFrame?: number
  /** Equal parts each step is split into. Default: 3 (decision 059). */
  substeps?: number
  /** Steps of calm after which a body sleeps, 0 for never. Default: 45 (decision 060). */
  sleepAfter?: number
}

/**
 * A world of rigid bodies that move on the GPU, one fixed step at a time, on a flat floor at
 * y = 0. Bodies are added to `bodies`, and commanded through what `add` gives back; what is added
 * or commanded is written on the GPU before the next steps.
 */
export class BodyWorld {
  readonly device: GPUDevice
  /** The table of the bodies: add them here. */
  readonly bodies: Bodies
  private readonly clock: FixedTimestep
  private readonly passes: BodyPasses
  /** Whether FORCE requested the device itself, and so must destroy it. */
  private readonly ownsDevice: boolean
  /** How many bodies the passes were last told there are. */
  private told = -1
  private steps = 0

  /**
   * Creates a world on the given device, or on a new one when none is given. It waits for the
   * shaders to compile.
   *
   * @throws {WebGPUUnavailableError} If no device is given and WebGPU is not available.
   */
  static async create(options: BodyWorldOptions): Promise<BodyWorld> {
    // The table and the clock first: they refuse numbers that cannot be before the GPU is asked.
    const bodies = new Bodies(options.capacity)
    const clock = new FixedTimestep(options.step, options.maxStepsPerFrame)
    const device = options.device ?? (await requestGPUDevice())
    const passes = await makeBodyPasses(device, {
      capacity: options.capacity,
      step: clock.step,
      gravity: options.gravity,
      friction: options.friction,
      substeps: options.substeps,
      sleepAfter: options.sleepAfter,
    })
    return new BodyWorld(device, !options.device, bodies, clock, passes)
  }

  private constructor(
    device: GPUDevice,
    ownsDevice: boolean,
    bodies: Bodies,
    clock: FixedTimestep,
    passes: BodyPasses,
  ) {
    this.device = device
    this.ownsDevice = ownsDevice
    this.bodies = bodies
    this.clock = clock
    this.passes = passes
  }

  /**
   * The bodies on the GPU, for a renderer on the same device to draw from with no copy
   * (decision 012): a row of 96 bytes each, six vec4f (decision 066). In the first, xyz is where
   * the center is, in meters; the second is the turn, a quaternion; in the fifth, xyz is half the
   * sizes. Only the first `bodies.count` rows hold a body. Read it, never write it.
   */
  get buffer(): GPUBuffer {
    return this.passes.buffer
  }

  /** Steps run so far. */
  get stepCount(): number {
    return this.steps
  }

  /** Seconds of simulated time per step. */
  get step(): number {
    return this.clock.step
  }

  /** Seconds of simulated time so far. */
  get time(): number {
    return this.steps * this.clock.step
  }

  /**
   * Advances the world by the real time of one frame, in seconds, and returns the steps it ran.
   * The steps are sent to the GPU without waiting for them to finish.
   */
  update(frameTime: number): number {
    const steps = this.clock.advance(frameTime)
    if (steps > 0) {
      this.run(steps)
    }
    return steps
  }

  /** Runs so many whole steps now, whatever the time: for a test, or a world with its own clock. */
  run(steps: number): void {
    if (!Number.isInteger(steps) || steps < 1) {
      throw new RangeError(`steps must be a whole number of at least 1, got ${steps}`)
    }
    // What was added or commanded since the last steps, then the steps.
    for (const { index, row } of this.bodies.changes(steps * this.clock.step)) {
      this.passes.write(row, index)
    }
    if (this.told !== this.bodies.count) {
      this.told = this.bodies.count
      this.passes.setCount(this.told)
    }
    this.passes.run(steps)
    this.steps += steps
  }

  /**
   * Frees the GPU memory, and the device too if FORCE created it: a device that was given stays
   * with its owner. The world cannot be used after this.
   */
  destroy(): void {
    this.passes.destroy()
    if (this.ownsDevice) {
      this.device.destroy()
    }
  }
}
