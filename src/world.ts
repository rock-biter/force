import { BODY_FLOATS, Bodies } from './bodies.js'
import { type BodyPasses, makeBodyPasses } from './body-passes.js'
import { FixedTimestep } from './fixed-timestep.js'
import { requestGPUDevice } from './gpu/device.js'
import { EARTH, type Gravity, gravityTable } from './gravity.js'
import type { Ground } from './ground.js'
import { makeParticlePasses, type ParticlePasses } from './particle-passes.js'
import { makeParticlePipelines, type ParticlePipelines } from './particle-pipelines.js'

/** What the particles of a world are, said before any of them is given. */
export interface WorldParticlesOptions {
  /** The radius of a particle, in meters; with `sizes`, of the largest. */
  radius: number
  /**
   * Particles of different sizes: a scene then gives a radius for each. Default: all of `radius`.
   * Said here, since only the shaders for one case are compiled (decision 075).
   */
  sizes?: boolean
  /** µ between two particles, and between a particle and a body. Default: 0.5. */
  friction?: number
}

export interface WorldOptions {
  /**
   * The GPU device to simulate on. Give the device your renderer draws with: buffers cannot move
   * between devices, so sharing one keeps the simulation on the GPU (decision 010).
   * Default: FORCE requests a device of its own.
   */
  device?: GPUDevice
  /** How many rigid bodies the world has room for, fixed from here on. Default: 1. */
  bodies?: number
  /** With it the world has particles too: see `world.particles`. Default: rigid bodies alone. */
  particles?: WorldParticlesOptions
  /**
   * Gravity (decision 078): a vector in m/s², the same everywhere, or up to 8 sources whose pulls
   * add up: vectors, and pulls toward a point (`PointGravity`). `[0, 0, 0]`, or no source, is no
   * gravity. Default: 9.81 m/s² down the Y axis (decision 009).
   */
  gravity?: Gravity
  /**
   * The ground (decision 079): bodies and particles rest on it. Default: none, and what nothing
   * holds falls for ever.
   */
  ground?: Ground
  /** µ between two bodies, and between a body and the ground. Default: 0.5. */
  friction?: number
  /** Seconds of simulated time per step. Default: 1/60 (decision 007). */
  step?: number
  /** Steps per frame at most, with the time beyond them thrown away. Default: 4 (decision 007). */
  maxStepsPerFrame?: number
  /** Steps of calm after which a body sleeps, 0 for never. Default: 45 (decision 060). */
  sleepAfter?: number
  /** How much a ball resists rolling: 0 is not at all. Default: 0.03, about a ball on a carpet. */
  rolling?: number
  /**
   * Equal parts each step is split into. Default: 3 (decision 059), or 2 in a world with
   * particles (decision 029).
   */
  substeps?: number
  /** Times every body is solved in a substep. Default: 3. */
  iterations?: number
  /** Places for contacts, for each body on average: a brick in a thick wall uses 18. Default: 16. */
  contactsPerBody?: number
  /** Groups of bodies solved at once, at most (the colors). Default: 10. */
  colors?: number
}

/** What `World.set` changes while the world runs. */
export interface WorldSettings {
  /** µ between two bodies, and between a body and the floor. */
  friction?: number
  /** How much a ball resists rolling. */
  rolling?: number
  /** Gravity, in place of the one the world had: a vector, or sources whose pulls add up. */
  gravity?: Gravity
}

/** The particles of a scene, as numbers: all of them at once. */
export interface ParticleScene {
  /** Four numbers for each particle: where it starts, in meters, and 1 / its mass, 0 for one that never moves. */
  positions: Float32Array
  /** The radius of each particle, in meters: in a world made with `sizes`, and only there. */
  sizes?: Float32Array
  /**
   * Walls, as planes: a normal that points to where the particles are, and how far the plane is
   * from the origin along it. 6 at most, with the ground of the world, which is one. Default:
   * none. Only the particles meet them: the rigid bodies do not, yet.
   */
  walls?: readonly (readonly [number, number, number, number])[]
}

/** The particles of a world: given all at once with `set`, read from `buffer`. */
export interface WorldParticles {
  /**
   * Gives the particles of the scene, in place of those there were. Before a step or between two:
   * the buffers are made again, of the size of the scene.
   */
  set(scene: ParticleScene): void
  /** How many particles there are. */
  readonly count: number
  /**
   * The particles on the GPU, for a renderer on the same device to draw from with no copy
   * (decision 012): a vec4f each, xyz where it is, in meters. Their order changes at every step
   * (decision 033). Undefined until a scene is given, and another buffer after each `set`.
   */
  readonly buffer: GPUBuffer | undefined
  /** With sizes: a vec4f for each particle, in the same order, x its radius in meters. */
  readonly sizesBuffer: GPUBuffer | undefined
}

/** The sources of a gravity as one text: two gravities with the same text are the same. */
const gravityKey = (gravity: Gravity): string => {
  const { count, sources } = gravityTable(gravity)
  return `${count}:${sources.join(',')}`
}

/** α and c of the solver (decisions 015 and 028): c as the demos with bodies have it. */
const ALPHA = 0.5
const LEVELS = 0.5
/** No particle goes farther than this many radii in a substep (decision 019). */
const SPEED_SHARE = 1.5
/** Cells of the grid where particles find the bodies, for each body: a large one covers many. */
const COVER_CELLS_EACH = 64
const COVER_CELLS_LEAST = 16384

/**
 * A world of rigid bodies and particles that move on the GPU, one fixed step at a time (decision
 * 076), on a ground if it is given one. Bodies are added to `bodies`, and commanded through what `add`
 * gives back; particles are given as a scene to `particles`. Nothing acts on the simulation that
 * is not one of them (decision 074).
 */
export class World {
  readonly device: GPUDevice
  /** The table of the rigid bodies: add them here. */
  readonly bodies: Bodies
  /** The particles, in a world made with them. */
  readonly particles: WorldParticles | undefined
  private readonly clock: FixedTimestep
  private readonly bodyPasses: BodyPasses
  private particlePasses: ParticlePasses | undefined
  /** A buffer the passes of the particles ask for, for a hand on a cloth: not used yet. */
  private readonly handPath: GPUBuffer | undefined
  /** Whether FORCE requested the device itself, and so must destroy it. */
  private readonly ownsDevice: boolean
  /** The gravity of the world, and its sources as they were last written on the GPU. */
  private gravity: Gravity
  private gravityWritten = ''
  /** How many bodies the passes were last told there are. */
  private told = -1
  private steps = 0

  /**
   * Creates a world on the given device, or on a new one when none is given. It waits for the
   * shaders to compile.
   *
   * @throws {WebGPUUnavailableError} If no device is given and WebGPU is not available.
   */
  static async create(options: WorldOptions = {}): Promise<World> {
    // The table and the clock first: they refuse numbers that cannot be before the GPU is asked.
    const bodies = new Bodies(options.bodies ?? 1)
    const clock = new FixedTimestep(options.step, options.maxStepsPerFrame)
    gravityTable(options.gravity ?? EARTH)
    const grains = options.particles
    if (grains) {
      const { radius, friction = 0.5 } = grains
      if (!(radius > 0))
        throw new RangeError(`the radius of a particle must be more than 0, got ${radius}`)
      if (!(friction >= 0)) throw new RangeError(`friction must be 0 or more, got ${friction}`)
    }
    const { substeps } = options
    if (substeps !== undefined && (!Number.isInteger(substeps) || substeps < 1)) {
      throw new RangeError(`substeps must be a whole number of at least 1, got ${substeps}`)
    }
    const device = options.device ?? (await requestGPUDevice())
    const bodyPasses = await makeBodyPasses(device, {
      capacity: bodies.capacity,
      step: clock.step,
      gravity: options.gravity ?? EARTH,
      floor: options.ground !== undefined,
      friction: options.friction,
      sleepAfter: options.sleepAfter,
      rolling: options.rolling,
      substeps: options.substeps,
      iterations: options.iterations,
      pool: options.contactsPerBody,
      colors: options.colors,
      // with particles, the bodies keep a second grid where a particle finds those near it
      ...(grains && {
        grain: 2 * grains.radius,
        coverCells: Math.max(COVER_CELLS_LEAST, COVER_CELLS_EACH * bodies.capacity),
      }),
    })
    const kit = grains
      ? await makeParticlePipelines(device, { sizes: grains.sizes, meeting: true })
      : undefined
    return new World(device, !options.device, options, bodies, clock, bodyPasses, kit)
  }

  private constructor(
    device: GPUDevice,
    ownsDevice: boolean,
    options: WorldOptions,
    bodies: Bodies,
    clock: FixedTimestep,
    bodyPasses: BodyPasses,
    kit: ParticlePipelines | undefined,
  ) {
    this.device = device
    this.ownsDevice = ownsDevice
    this.bodies = bodies
    this.clock = clock
    this.bodyPasses = bodyPasses
    this.gravity = options.gravity ?? EARTH
    this.gravityWritten = gravityKey(this.gravity)
    const grains = options.particles
    if (!grains || !kit) return
    const { radius, friction = 0.5 } = grains
    const substeps = options.substeps ?? 2
    const handPath = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_SRC })
    this.handPath = handPath
    // A cell half a radius wider than a particle (decision 034): the 27 around a particle then
    // hold every other that can touch it.
    const margin = radius / 2
    const world = this
    this.particles = {
      set(scene) {
        const { positions, sizes } = scene
        // the ground of the world, for the particles a plane like the walls, then the walls
        const walls = [...(options.ground ? [[0, 1, 0, 0]] : []), ...(scene.walls ?? [])]
        if (walls.length > 6) {
          throw new RangeError(
            `particles have room for 6 walls, with the ground, got ${walls.length}`,
          )
        }
        if (positions.length % 4 !== 0) {
          throw new RangeError(
            `positions must hold four numbers for each particle, got ${positions.length}`,
          )
        }
        if (sizes && sizes.length !== positions.length / 4) {
          throw new RangeError(
            `sizes must hold a radius for each of the ${positions.length / 4} particles, got ${sizes.length}`,
          )
        }
        world.particlePasses?.destroy()
        const passes = makeParticlePasses(device, kit, {
          handPath,
          start: positions,
          sizes,
          walls,
          cell: 2 * radius + margin,
          margin,
          radius,
          step: clock.step,
          gravity: world.gravity,
          alpha: ALPHA,
          levelStrength: LEVELS,
          // where particles and bodies push each other, with no box around: the walls are planes
          // a height below 0 says there is no floor (meeting.wgsl)
          meeting: { crates: bodyPasses, box: [1e6, options.ground ? 1e6 : -1e6] },
        })
        passes.setSolver(ALPHA, LEVELS, substeps, (SPEED_SHARE * radius * substeps) / clock.step)
        passes.setFriction(friction)
        world.particlePasses = passes
      },
      get count() {
        return world.particlePasses?.particleCount ?? 0
      },
      get buffer() {
        return world.particlePasses?.positionBuffer
      },
      get sizesBuffer() {
        return world.particlePasses?.propertiesBuffer
      },
    }
  }

  /**
   * The bodies on the GPU, for a renderer on the same device to draw from with no copy
   * (decision 012): a row of 96 bytes each, six vec4f (decision 066). In the first, xyz is where
   * the center is, in meters; the second is the turn, a quaternion; in the fifth, xyz is half the
   * sizes. Only the first `bodies.count` rows hold a body. Read it, never write it.
   */
  get bodyBuffer(): GPUBuffer {
    return this.bodyPasses.buffer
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

  /** Changes how the world behaves, from the next step on: only what is given. */
  set(settings: WorldSettings): void {
    if (settings.friction !== undefined) this.bodyPasses.setFriction(settings.friction)
    if (settings.rolling !== undefined) this.bodyPasses.setRolling(settings.rolling)
    // written before the next steps, with the sources that changed by themselves: see `run`
    if (settings.gravity !== undefined) this.gravity = settings.gravity
  }

  /**
   * Takes every body away, and what the contacts remembered: for a scene that starts again. The
   * particles stay as they are.
   */
  clear(): void {
    this.bodies.clear()
    this.bodyPasses.write(this.bodies.data)
    this.bodyPasses.clear()
    this.told = -1
  }

  /**
   * Before a scene starts, lets its contacts learn the forces they must hold: so many steps run,
   * and after each the bodies are put back where they were added, at rest, while the contacts
   * keep what they learned. Without it a tower built with its crates touching sinks for a moment,
   * since no contact yet holds the weight above it. Call it once the scene is added. The steps
   * are not counted.
   */
  rehearse(steps = 20): void {
    if (!Number.isInteger(steps) || steps < 0) {
      throw new RangeError(`steps must be a whole number of at least 0, got ${steps}`)
    }
    const rows = this.bodies.data.subarray(0, this.bodies.count * BODY_FLOATS)
    for (let k = 0; k < steps; k++) {
      this.run(1)
      this.bodyPasses.write(rows)
    }
    this.steps -= steps
  }

  /** Runs so many whole steps now, whatever the time: for a test, or a world with its own clock. */
  run(steps: number): void {
    if (!Number.isInteger(steps) || steps < 1) {
      throw new RangeError(`steps must be a whole number of at least 1, got ${steps}`)
    }
    // Gravity, if it is another or one of its sources changed: then every body that sleeps
    // wakes, since what held it still may no longer do.
    const key = gravityKey(this.gravity)
    if (key !== this.gravityWritten) {
      this.gravityWritten = key
      this.bodyPasses.setGravity(this.gravity)
      this.particlePasses?.setGravity(this.gravity)
      this.bodyPasses.wake()
    }
    // What was added or commanded since the last steps, then the steps. A body of which only a
    // few numbers changed keeps the rest as the GPU has it, and wakes.
    for (const { index, row, part } of this.bodies.changes(steps * this.clock.step)) {
      if (part) {
        this.bodyPasses.patch(
          index,
          part.offset,
          row.subarray(part.offset, part.offset + part.length),
        )
        this.bodyPasses.wake(index)
      } else {
        this.bodyPasses.write(row, index)
      }
    }
    if (this.told !== this.bodies.count) {
      this.told = this.bodies.count
      this.bodyPasses.setCount(this.told)
    }
    const particles = this.particlePasses
    if (particles) {
      // The passes of the particles, with those of the bodies taking their turns among them.
      const encoder = this.device.createCommandEncoder()
      for (let s = 0; s < steps; s++) particles.encode(encoder, 0)
      this.device.queue.submit([encoder.finish()])
    } else {
      this.bodyPasses.run(steps)
    }
    this.steps += steps
  }

  /**
   * Frees the GPU memory, and the device too if FORCE created it: a device that was given stays
   * with its owner. The world cannot be used after this.
   */
  destroy(): void {
    this.particlePasses?.destroy()
    this.handPath?.destroy()
    this.bodyPasses.destroy()
    if (this.ownsDevice) {
      this.device.destroy()
    }
  }
}
