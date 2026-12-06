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
  /** Equal parts each step is split into: in a world with particles, where it can change. */
  substeps?: number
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

/** How the particles are solved: what `world.particles.set` changes while the world runs. */
export interface ParticleSettings {
  /** µ between two particles, and between a particle and a body. */
  friction?: number
  /**
   * Rest (decision 064): a particle that friction would hold still stays where it is, and a heap
   * stops creeping. Default: on.
   */
  rest?: boolean
  /** Rounds of pushes in a substep, 1 to 8. Default: 3. */
  rounds?: number
  /** c, how much harder a particle with others above it pushes (decision 028); 0: no levels. Default: 0.5. */
  levels?: number
  /** α: the solver sees a mass as m^α, 1 is the real mass (decision 015). Default: 0.5. */
  alpha?: number
  /**
   * The most a particle can go, in m/s; 0 for no limit. Default: a radius in a substep, 12 m/s
   * with particles of 10 cm and 2 substeps (decision 027).
   */
  maxSpeed?: number
}

/** The particles of a world: given all at once with `reset`, read from `buffer`. */
export interface WorldParticles {
  /**
   * Gives the particles of the scene, in place of those there were. Before a step or between two:
   * the buffers are made again, of the size of the scene.
   */
  reset(scene: ParticleScene): void
  /** Changes how the particles are solved, from the next step on: only what is given. */
  set(settings: ParticleSettings): void
  /**
   * Gives the walls again, in place of those of the scene: for a box that turns. The ground of
   * the world, if it has one, stays.
   */
  setWalls(walls: NonNullable<ParticleScene['walls']>): void
  /** How many particles there are. */
  readonly count: number
  /**
   * The particles on the GPU, for a renderer on the same device to draw from with no copy
   * (decision 012): a vec4f each, xyz where it is, in meters. Their order changes at every step
   * (decision 033). Undefined until a scene is given, and another buffer after each `reset`.
   */
  readonly buffer: GPUBuffer | undefined
  /** With sizes: a vec4f for each particle, in the same order, x its radius in meters. */
  readonly sizesBuffer: GPUBuffer | undefined
  /** How fast each particle goes, in the same order: a vec4f each, xyz in m/s. */
  readonly velocityBuffer: GPUBuffer | undefined
}

/** The sources of a gravity as one text: two gravities with the same text are the same. */
const gravityKey = (gravity: Gravity): string => {
  const { count, sources } = gravityTable(gravity)
  return `${count}:${sources.join(',')}`
}

/** α and c of the solver (decisions 015 and 028): c as the demos with bodies have it. */
const ALPHA = 0.5
const LEVELS = 0.5
/** No particle goes farther than this many radii in a substep (decision 027). */
const SPEED_SHARE = 1
/** The most of g × h² under which a particle at rest stays where it is (decision 064). */
const REST_MOST = 0.3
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
  /** Equal parts a step is split into, in a world with particles. */
  private substeps = 0
  /** Writes how the particles are solved on the GPU again: after the substeps changed. */
  private applyParticles: (() => void) | undefined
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
    const { radius } = grains
    const handPath = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_SRC })
    this.handPath = handPath
    this.substeps = options.substeps ?? 2
    // How the particles are solved: what `particles.set` changes, kept from a scene to the next.
    const solver: Required<ParticleSettings> = {
      friction: grains.friction ?? 0.5,
      rest: true,
      rounds: 3,
      levels: LEVELS,
      alpha: ALPHA,
      maxSpeed: Number.NaN,
    }
    const world = this
    /** Writes on the GPU how the particles are solved, for the passes there are now. */
    const apply = () => {
      const passes = world.particlePasses
      if (!passes) return
      const { substeps } = world
      // No particle farther than a radius in a substep, three quarters of one from 3 substeps on
      // (decisions 027 and 045), unless a speed is given.
      const safe = ((substeps >= 3 ? 0.75 : 1) * radius * substeps) / clock.step
      const maxSpeed = Number.isNaN(solver.maxSpeed) ? SPEED_SHARE * safe : solver.maxSpeed
      passes.setSolver(solver.alpha, solver.levels, substeps, maxSpeed)
      passes.setRounds(solver.rounds)
      passes.setFriction(solver.friction)
      // Rest (decision 064): the sine of the steepest slope that friction holds, 0.3 at most.
      const still = Math.min(solver.friction / Math.hypot(1, solver.friction), REST_MOST)
      passes.setStill(solver.rest ? still : 0)
    }
    this.applyParticles = apply
    /** The walls a scene gave, with the ground of the world first: for the particles a plane too. */
    const planesOf = (walls: ParticleScene['walls'] = []) => {
      const planes = [...(options.ground ? [[0, 1, 0, 0]] : []), ...walls]
      if (planes.length > 6) {
        throw new RangeError(
          `particles have room for 6 walls, with the ground, got ${planes.length}`,
        )
      }
      return planes
    }
    this.particles = {
      reset(scene) {
        const { positions, sizes } = scene
        const walls = planesOf(scene.walls)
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
        // A cell wider than the largest particle by half the radius of the smallest (decision
        // 034): the 27 cells around a particle then hold every other that can touch it.
        const smallest = sizes ? sizes.reduce((least, r) => Math.min(least, r), radius) : radius
        const margin = smallest / 2
        world.particlePasses?.destroy()
        world.particlePasses = makeParticlePasses(device, kit, {
          handPath,
          start: positions,
          sizes,
          walls,
          cell: 2 * radius + margin,
          margin,
          radius,
          step: clock.step,
          gravity: world.gravity,
          alpha: solver.alpha,
          levelStrength: solver.levels,
          // Where particles and bodies push each other, with no box around: the walls are planes.
          // A height below 0 says there is no floor (meeting.wgsl). That floor keeps a particle
          // under a body from going through the ground, at the height of the largest radius: so
          // not with sizes, where a small particle lies lower than that.
          meeting: { crates: bodyPasses, box: [1e6, options.ground && !sizes ? 1e6 : -1e6] },
        })
        apply()
      },
      set(settings) {
        for (const [name, value] of Object.entries(settings)) {
          if (value === undefined) continue
          if (typeof value === 'number' && !(value >= 0)) {
            throw new RangeError(`${name} must be 0 or more, got ${value}`)
          }
        }
        Object.assign(solver, settings)
        apply()
      },
      setWalls(walls) {
        world.particlePasses?.setWalls(planesOf(walls))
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
      get velocityBuffer() {
        return world.particlePasses?.velocityBuffer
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
    if (settings.substeps !== undefined) {
      if (!Number.isInteger(settings.substeps) || settings.substeps < 1) {
        throw new RangeError(
          `substeps must be a whole number of at least 1, got ${settings.substeps}`,
        )
      }
      if (!this.applyParticles) {
        throw new Error('the substeps of a world with no particles are fixed when it is made')
      }
      this.substeps = settings.substeps
      this.applyParticles()
    }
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
