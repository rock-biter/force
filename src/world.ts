import { BODY_FLOATS, Bodies, Body } from './bodies.js'
import { type BodyPasses, makeBodyPasses, WALLS } from './body-passes.js'
import { FixedTimestep } from './fixed-timestep.js'
import { requestGPUDevice } from './gpu/device.js'
import { EARTH, type Gravity, gravityTable } from './gravity.js'
import type { Ground } from './ground.js'
import { makeParticlePasses, type ParticlePasses } from './particle-passes.js'
import { makeParticlePipelines, type ParticlePipelines } from './particle-pipelines.js'
import { Particles } from './particles.js'
import { Wall } from './wall.js'

/** What the particles of a world are, said before any of them is given. */
export interface WorldParticlesOptions {
  /** The radius of a particle, in meters; with `sizes`, of the largest. */
  radius: number
  /**
   * Particles of different sizes: a set of particles then gives a radius for each. Default: all
   * of `radius`. Said here, since only the shaders for one case are compiled (decision 075).
   */
  sizes?: boolean
  /** µ between two particles, and between a particle and a body. Default: 0.5. */
  friction?: number
}

export interface WorldOptions {
  /**
   * The GPU device to simulate on. Give the device your renderer draws with: buffers cannot move
   * between devices, so sharing one keeps the simulation on the GPU (decision 010).
   * Default: FORCE requests a device of its own, when the world starts.
   */
  device?: GPUDevice
  /** With it the world can hold particles too: see `world.particles`. Default: rigid bodies alone. */
  particles?: WorldParticlesOptions
  /**
   * Gravity (decision 078): a vector in m/s², the same everywhere, or up to 8 sources whose pulls
   * add up: vectors, and pulls toward a point (`PointGravity`). `[0, 0, 0]`, or no source, is no
   * gravity. Default: 9.81 m/s² down the Y axis (decision 009).
   */
  gravity?: Gravity
  /**
   * The ground (decision 079): bodies and particles rest on it. A level ground is a wall, one of
   * the 6 a world can have (decision 084). Default: none, and what nothing holds falls for ever.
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

/** The particles of a world: how they are solved, their walls, and their buffers. */
export interface WorldParticles {
  /** Changes how the particles are solved, from the next step on: only what is given. */
  set(settings: ParticleSettings): void
  /** How many particles there are, once the world has started. */
  readonly count: number
  /**
   * The particles on the GPU, for a renderer on the same device to draw from with no copy
   * (decision 012): a vec4f each, xyz where it is, in meters. Their order changes at every step
   * (decision 033). Undefined until the world starts with particles, and another buffer after
   * each `init`.
   */
  readonly buffer: GPUBuffer | undefined
  /** With sizes: a vec4f for each particle, in the same order, x its radius in meters. */
  readonly sizesBuffer: GPUBuffer | undefined
  /** How fast each particle goes, in the same order: a vec4f each, xyz in m/s. */
  readonly velocityBuffer: GPUBuffer | undefined
}

/** What a world holds: rigid bodies, sets of loose particles, and walls. */
export type Thing = Body | Particles | Wall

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
 * 076), on a ground if it is given one. It is put together in two times (decision 081): first one
 * gives it its things, with `add` for those there from the start and `prepare` for those that
 * will enter later; then `init` keeps the room they need, compiles the shaders and starts it.
 * Nothing acts on the simulation that is not one of its things (decision 074).
 */
export class World {
  /** The particles, in a world made with them: how they are solved, and their buffers. */
  readonly particles: WorldParticles | undefined
  private readonly options: WorldOptions
  private readonly clock: FixedTimestep
  /** The device, once there is one: given, or requested by `init`. */
  private gpu: GPUDevice | undefined
  /** Whether FORCE requested the device itself, and so must destroy it. */
  private ownsDevice = false
  /** What was given before the start: added, and prepared to enter later. */
  private added: Thing[] = []
  private readonly prepared = new Set<Body | Particles>()
  /**
   * The sets of particles, once the world has started: added first, then prepared, each with its
   * first name and whether it is in the world now (decision 087).
   */
  private sets: { set: Particles; first: number; inside: boolean }[] = []
  /** Whether the particles carry their names, so that sets can be let in and out by them. */
  private names = false
  /** How many particles are in the world, and the sets to let in or out before the next steps. */
  private present = 0
  private comings: { first: number; count: number; enters: boolean }[] = []
  /** Whether the last steps sorted every row, after particles came or left. */
  private sorting = false
  private started = false
  /** Whether `init` is on its way, and which filling of the world it started from. */
  private starting = false
  private fillings = 0
  /** The table of the bodies: made again when the world starts, with the room they need. */
  private table = new Bodies(1)
  private bodyPasses: BodyPasses | undefined
  private kit: ParticlePipelines | undefined
  private particlePasses: ParticlePasses | undefined
  /** A buffer the passes of the particles ask for, for a hand on a cloth: not used yet. */
  private handPath: GPUBuffer | undefined
  /** How the bodies are solved, as `set` last said it: for passes made again later. */
  private friction: number | undefined
  private rolling: number | undefined
  /** The gravity of the world, and its sources as they were last written on the GPU. */
  private gravity: Gravity
  private gravityWritten = ''
  /** Equal parts a step is split into, in a world with particles. */
  private substeps = 0
  /** How the particles are solved: what `particles.set` changes. */
  private readonly solver: Required<ParticleSettings>
  /** The walls given: written on the GPU when the world starts, and never again (decision 086). */
  private walls: Wall[] = []
  /** How many bodies the passes were last told there are. */
  private told = -1
  private steps = 0

  /**
   * Makes a world with nothing in it yet. It asks nothing of the GPU: `init` does.
   *
   * @throws {RangeError} If a number of the options cannot be.
   */
  constructor(options: WorldOptions = {}) {
    // The clock and the gravity first: they refuse numbers that cannot be.
    this.clock = new FixedTimestep(options.step, options.maxStepsPerFrame)
    this.gravity = options.gravity ?? EARTH
    gravityTable(this.gravity)
    const { substeps } = options
    if (substeps !== undefined && (!Number.isInteger(substeps) || substeps < 1)) {
      throw new RangeError(`substeps must be a whole number of at least 1, got ${substeps}`)
    }
    const grains = options.particles
    if (grains) {
      const { radius, friction = 0.5 } = grains
      if (!(radius > 0)) {
        throw new RangeError(`the radius of a particle must be more than 0, got ${radius}`)
      }
      if (!(friction >= 0)) throw new RangeError(`friction must be 0 or more, got ${friction}`)
    }
    this.options = options
    this.gpu = options.device
    this.friction = options.friction
    this.rolling = options.rolling
    this.substeps = options.substeps ?? 2
    this.solver = {
      friction: grains?.friction ?? 0.5,
      rest: true,
      rounds: 3,
      levels: LEVELS,
      alpha: ALPHA,
      maxSpeed: Number.NaN,
    }
    if (!grains) return
    const world = this
    this.particles = {
      set(settings) {
        for (const [name, value] of Object.entries(settings)) {
          if (value === undefined) continue
          if (typeof value === 'number' && !(value >= 0)) {
            throw new RangeError(`${name} must be 0 or more, got ${value}`)
          }
        }
        Object.assign(world.solver, settings)
        world.applyParticles()
      },
      get count() {
        return world.particlePasses?.present ?? 0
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
   * Gives the world things that are there from the start: before `init`. After it, only a body
   * that was prepared can enter, and it enters where it was last told to be. A wall is given
   * before `init`, and stays where it was made. Gives back the first.
   *
   * @throws {Error} If a thing was already given, cannot be in this world, or enters after the
   * start without having been prepared.
   */
  add<T extends Thing>(thing: T, ...more: Thing[]): T
  add(...things: Thing[]): Thing | undefined
  add(...things: Thing[]): Thing | undefined {
    this.notStarting()
    for (const each of things) {
      if (this.started) this.enter(each)
      else {
        this.check(each)
        if (each instanceof Wall) this.walls.push(each)
        else this.added.push(each)
      }
    }
    return things[0]
  }

  /**
   * Announces bodies and sets of particles that will enter only later, with `add`: the world keeps
   * room for them, and they wait out of it. Before `init`.
   *
   * @throws {Error} If the world has started, or a thing was already given, or is a wall.
   */
  prepare(...things: (Body | Particles)[]): void {
    this.notStarting()
    if (this.started) throw new Error('things are prepared before init, not after')
    for (const thing of things) {
      if (thing instanceof Wall) throw new Error('a wall is added, not prepared: walls stay')
      this.check(thing)
      this.prepared.add(thing)
    }
  }

  /**
   * Takes things out of a world that runs: a body leaves a hole that the next body to enter
   * fills, and a set of particles leaves from the next step on (decision 087). Either can be added
   * again. Before `init`, it takes back what was given. Walls stay where they are.
   *
   * @throws {Error} If a thing is not in the world, or is a wall.
   */
  remove(...things: Thing[]): void {
    this.notStarting()
    for (const thing of things) {
      if (thing instanceof Wall) throw new Error('walls stay where they are (decision 086)')
      if (!this.started) {
        const at = this.added.indexOf(thing)
        if (at >= 0) this.added.splice(at, 1)
        else if (!this.prepared.delete(thing))
          throw new Error('this thing was not given to this world')
        continue
      }
      if (thing instanceof Body) {
        this.table.remove(thing)
        continue
      }
      const entry = this.sets.find((each) => each.set === thing)
      if (!entry?.inside) throw new Error('these particles are not in the world')
      entry.inside = false
      this.present -= thing.count
      if (this.names) this.queue({ first: entry.first, count: thing.count, enters: false })
    }
  }

  /**
   * Starts the world with what it was given: keeps the room its things need, puts in its buffers
   * those that were added, and compiles the shaders they need. It waits for the device, if none
   * was given, and for the shaders. Called again after `clear`.
   *
   * @throws {WebGPUUnavailableError} If no device was given and WebGPU is not available.
   * @throws {Error} If the world has started already.
   */
  async init(): Promise<void> {
    if (this.started) throw new Error('this world has started: clear it before init again')
    this.notStarting()
    this.starting = true
    const filling = this.fillings
    try {
      await this.start(filling)
    } finally {
      this.starting = false
    }
  }

  /** What `init` does, between the checks. */
  private async start(filling: number): Promise<void> {
    /** Stops if the world was cleared while it waited: what it was starting is gone. */
    const still = () => {
      if (this.fillings !== filling) throw new Error('the world was cleared while it started')
    }
    if (!this.gpu) {
      this.gpu = await requestGPUDevice()
      this.ownsDevice = true
      still()
    }
    const device = this.gpu
    const { options } = this
    const grains = options.particles
    const bodies = this.added.filter((thing): thing is Body => thing instanceof Body)
    const walls = this.planes()
    // The sets of particles: those added first, in, then those prepared, out, after them.
    const added = this.added.filter((thing): thing is Particles => thing instanceof Particles)
    const waiting = [...this.prepared].filter(
      (thing): thing is Particles => thing instanceof Particles,
    )
    const sets = [...added, ...waiting]
    // Room for every body given, those to come too: the passes are made again only when it grows.
    const room = Math.max(bodies.length + this.prepared.size - waiting.length, 1)
    if (!this.bodyPasses || room > this.bodyPasses.capacity) {
      this.bodyPasses?.destroy()
      this.bodyPasses = undefined
      this.bodyPasses = await makeBodyPasses(device, {
        capacity: room,
        step: this.clock.step,
        gravity: this.gravity,
        walls,
        friction: this.friction,
        sleepAfter: options.sleepAfter,
        rolling: this.rolling,
        substeps: options.substeps,
        iterations: options.iterations,
        pool: options.contactsPerBody,
        colors: options.colors,
        // with particles, the bodies keep a second grid where a particle finds those near it
        ...(grains && {
          grain: 2 * grains.radius,
          coverCells: Math.max(COVER_CELLS_LEAST, COVER_CELLS_EACH * room),
        }),
      })
      this.gravityWritten = gravityKey(this.gravity)
      still()
    }
    const bodyPasses = this.bodyPasses
    bodyPasses.setWalls(walls)
    this.table = new Bodies(bodyPasses.capacity)
    for (const body of bodies) this.table.add(body)
    bodyPasses.write(new Float32Array(bodyPasses.capacity * BODY_FLOATS))
    bodyPasses.clear()
    this.told = -1
    this.particlePasses?.destroy()
    this.particlePasses = undefined
    this.sets = []
    this.comings = []
    this.sorting = false
    this.present = 0
    if (grains && sets.length > 0) {
      this.kit ??= await makeParticlePipelines(device, { sizes: grains.sizes, meeting: true })
      still()
      this.handPath ??= device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_SRC })
      const { radius } = grains
      // The sets one after the other; with sizes, those that gave none take the world's radius.
      const count = sets.reduce((sum, set) => sum + set.count, 0)
      const positions = new Float32Array(count * 4)
      const sizes = grains.sizes ? new Float32Array(count).fill(radius) : undefined
      // how fast they go at the start, if a set said it: four numbers each, as the GPU has them
      const velocities = sets.some((set) => set.velocities)
        ? new Float32Array(count * 4)
        : undefined
      let first = 0
      for (const set of sets) {
        this.sets.push({ set, first, inside: added.includes(set) })
        positions.set(set.positions, first * 4)
        if (sizes && set.sizes) sizes.set(set.sizes, first)
        if (velocities && set.velocities) {
          for (let k = 0; k < set.count; k++) {
            velocities.set(set.velocities.subarray(k * 3, k * 3 + 3), (first + k) * 4)
          }
        }
        first += set.count
      }
      // A cell wider than the largest particle by half the radius of the smallest (decision
      // 034): the 27 cells around a particle then hold every other that can touch it.
      const smallest = sizes ? sizes.reduce((least, r) => Math.min(least, r), radius) : radius
      const margin = smallest / 2
      // Names, so that sets can be let in and out by them, when there are two sets or more; or with
      // sizes, where each particle carries its properties anyway. One set alone comes in by
      // writing every row again, and leaves with none in.
      this.names = sets.length > 1 || sizes !== undefined
      this.present = added.reduce((sum, set) => sum + set.count, 0)
      this.particlePasses = makeParticlePasses(device, this.kit, {
        handPath: this.handPath,
        start: positions,
        sizes,
        velocities,
        names: this.names,
        present: this.present,
        walls: particleWalls(walls),
        cell: 2 * radius + margin,
        margin,
        radius,
        step: this.clock.step,
        gravity: this.gravity,
        alpha: this.solver.alpha,
        levelStrength: this.solver.levels,
        // Where particles and bodies push each other, with no box around: the walls are planes.
        // A height below 0 says there is no floor (meeting.wgsl). That floor keeps a particle
        // under a body from going through the ground, at the height of the largest radius: so
        // not with sizes, where a small particle lies lower than that.
        meeting: { crates: bodyPasses, box: [1e6, options.ground && !sizes ? 1e6 : -1e6] },
      })
      this.applyParticles()
    }
    this.started = true
  }

  /**
   * Takes every thing out of the world, bodies and particles, and what the contacts remembered:
   * the world is as before `init`, ready to be given things again. The things keep how they were
   * last told to be, and can be given again. The steps already run stay counted.
   */
  clear(): void {
    this.fillings++
    this.table.clear()
    if (this.started && this.bodyPasses) {
      this.bodyPasses.write(this.table.data)
      this.bodyPasses.clear()
    }
    this.particlePasses?.destroy()
    this.particlePasses = undefined
    this.added = []
    this.walls = []
    this.prepared.clear()
    this.sets = []
    this.comings = []
    this.present = 0
    this.sorting = false
    this.started = false
    this.told = -1
  }

  /** The device the world simulates on. */
  get device(): GPUDevice {
    if (!this.gpu) throw new Error('the world has no device until init: give it one, or call init')
    return this.gpu
  }

  /** Whether `init` has run, and the world can step. */
  get isStarted(): boolean {
    return this.started
  }

  /**
   * How many rows of the body buffer are in use: the bodies in the world, and the holes that
   * bodies which left keep among them, which a renderer draws as nothing (decision 087).
   */
  get bodyCount(): number {
    return this.table.count
  }

  /** How many bodies there is room for: those added and those prepared, at least. */
  get bodyRoom(): number {
    return this.bodyPasses?.capacity ?? 0
  }

  /**
   * The bodies on the GPU, for a renderer on the same device to draw from with no copy
   * (decision 012): a row of 96 bytes each, six vec4f (decision 066). In the first, xyz is where
   * the center is, in meters; the second is the turn, a quaternion; in the fifth, xyz is half the
   * sizes. Only the first `bodyCount` rows hold a body. Read it, never write it. Another buffer
   * after an `init` that needs more room than the one before.
   */
  get bodyBuffer(): GPUBuffer {
    if (!this.bodyPasses) throw new Error('the world has no bodies on the GPU until init')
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
   * The steps are sent to the GPU without waiting for them to finish. A world that has not
   * started does not move.
   */
  update(frameTime: number): number {
    if (!this.started) return 0
    const steps = this.clock.advance(frameTime)
    if (steps > 0) {
      this.run(steps)
    }
    return steps
  }

  /** Changes how the world behaves, from the next step on: only what is given. */
  set(settings: WorldSettings): void {
    if (settings.friction !== undefined) {
      this.friction = settings.friction
      this.bodyPasses?.setFriction(settings.friction)
    }
    if (settings.rolling !== undefined) {
      this.rolling = settings.rolling
      this.bodyPasses?.setRolling(settings.rolling)
    }
    // written before the next steps, with the sources that changed by themselves: see `run`
    if (settings.gravity !== undefined) this.gravity = settings.gravity
    if (settings.substeps !== undefined) {
      if (!Number.isInteger(settings.substeps) || settings.substeps < 1) {
        throw new RangeError(
          `substeps must be a whole number of at least 1, got ${settings.substeps}`,
        )
      }
      if (!this.particles) {
        throw new Error('the substeps of a world with no particles are fixed when it is made')
      }
      this.substeps = settings.substeps
      this.applyParticles()
    }
  }

  /**
   * Before a scene starts, lets its contacts learn the forces they must hold: so many steps run,
   * and after each the bodies are put back where they were added, at rest, while the contacts
   * keep what they learned. Without it a tower built with its crates touching sinks for a moment,
   * since no contact yet holds the weight above it. Call it after `init`. The steps are not
   * counted.
   */
  rehearse(steps = 20): void {
    if (!Number.isInteger(steps) || steps < 0) {
      throw new RangeError(`steps must be a whole number of at least 0, got ${steps}`)
    }
    const rows = this.table.data.subarray(0, this.table.count * BODY_FLOATS)
    for (let k = 0; k < steps; k++) {
      this.run(1)
      this.bodyPasses?.write(rows)
    }
    this.steps -= steps
  }

  /** Runs so many whole steps now, whatever the time: for a test, or a world with its own clock. */
  run(steps: number): void {
    if (!Number.isInteger(steps) || steps < 1) {
      throw new RangeError(`steps must be a whole number of at least 1, got ${steps}`)
    }
    const bodyPasses = this.bodyPasses
    if (!this.started || !bodyPasses) throw new Error('the world steps only after init')
    // Gravity, if it is another or one of its sources changed: then every body that sleeps
    // wakes, since what held it still may no longer do.
    const key = gravityKey(this.gravity)
    if (key !== this.gravityWritten) {
      this.gravityWritten = key
      bodyPasses.setGravity(this.gravity)
      this.particlePasses?.setGravity(this.gravity)
      bodyPasses.wake()
    }
    // What was added or commanded since the last steps, then the steps. A body of which only a
    // few numbers changed keeps the rest as the GPU has it, and wakes.
    for (const { index, row, part } of this.table.changes(steps * this.clock.step)) {
      if (part) {
        bodyPasses.patch(index, part.offset, row.subarray(part.offset, part.offset + part.length))
        bodyPasses.wake(index)
      } else {
        bodyPasses.write(row, index)
      }
    }
    if (this.told !== this.table.count) {
      this.told = this.table.count
      bodyPasses.setCount(this.told)
    }
    const particles = this.particlePasses
    if (particles) {
      // The passes of the particles, with those of the bodies taking their turns among them.
      const encoder = this.device.createCommandEncoder()
      // Sets that came or left since the last steps: marked by their names, then sorted, those in
      // first, in every row for these steps (decision 087).
      if (this.comings.length > 0) {
        particles.comings(encoder, this.comings)
        this.comings = []
        particles.setPresent(this.present, true)
        this.sorting = true
      } else if (this.sorting || particles.present !== this.present) {
        particles.setPresent(this.present, false)
        this.sorting = false
      }
      for (let s = 0; s < steps; s++) particles.encode(encoder, 0)
      this.device.queue.submit([encoder.finish()])
    } else {
      bodyPasses.run(steps)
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
    this.bodyPasses?.destroy()
    this.started = false
    if (this.ownsDevice) {
      this.gpu?.destroy()
    }
  }

  /** Refuses to change what the world holds while `init` is on its way. */
  private notStarting(): void {
    if (this.starting) throw new Error('the world is starting: wait for init before this')
  }

  /** Refuses a thing that cannot be given to this world before the start. */
  private check(thing: Thing): void {
    if (thing instanceof Wall) {
      if (this.walls.includes(thing)) throw new Error('this wall was already given to this world')
      const room = WALLS - (this.options.ground ? 1 : 0) - this.walls.length
      if (room < 1) {
        throw new RangeError(`a world has room for ${WALLS} walls, the ground among them`)
      }
      return
    }
    if (!(thing instanceof Body) && !(thing instanceof Particles)) {
      throw new TypeError(
        'a world holds bodies, particles and walls: make them with new Body, new Particles or new Wall',
      )
    }
    if (this.added.includes(thing) || this.prepared.has(thing)) {
      throw new Error('this thing was already given to this world')
    }
    if (thing instanceof Body && thing.index >= 0) throw new Error('this body is in another world')
    if (thing instanceof Particles) {
      const grains = this.options.particles
      if (!grains) {
        throw new Error('this world holds no particles: make it with particles: { radius }')
      }
      if (thing.sizes && !grains.sizes) {
        throw new Error(
          'these particles have sizes: make the world with particles: { sizes: true }',
        )
      }
    }
  }

  /**
   * Puts in, after the start, a thing the world knows: prepared, or added before and gone since.
   * A set of particles comes from where its positions and velocities say now.
   */
  private enter(thing: Thing): void {
    if (thing instanceof Wall) {
      throw new Error('walls are given before init, and stay where they are')
    }
    const known = this.prepared.has(thing) || this.added.includes(thing)
    if (!known) {
      throw new Error('a thing that enters after init must be prepared before it, with prepare')
    }
    if (thing instanceof Body) {
      if (thing.index >= 0) throw new Error('this body is in a world already')
      this.table.add(thing)
      return
    }
    const entry = this.sets.find((each) => each.set === thing)
    const passes = this.particlePasses
    if (!entry || !passes) throw new Error('this world has no room for these particles')
    if (entry.inside) throw new Error('these particles are in the world already')
    entry.inside = true
    this.present += thing.count
    if (this.names) {
      passes.setOrigins(entry.first, thing.positions, thing.velocities)
      this.queue({ first: entry.first, count: thing.count, enters: true })
    } else {
      passes.restart(thing.positions, thing.velocities)
    }
  }

  /** A set to let in or out before the next steps: 16 between two steps at most. */
  private queue(coming: { first: number; count: number; enters: boolean }): void {
    if (this.comings.length >= 16) {
      throw new RangeError('16 sets of particles can come or go between two steps, and no more')
    }
    this.comings.push(coming)
  }

  /** The walls as the shaders read them, the ground first: four numbers each, as three.js says a plane. */
  private planes(): [number, number, number, number][] {
    const ground = this.options.ground ? [this.options.ground.wall] : []
    return [...ground, ...this.walls].map((wall) => wall.plane())
  }

  /** Writes on the GPU how the particles are solved, for the passes there are now. */
  private applyParticles(): void {
    const passes = this.particlePasses
    const grains = this.options.particles
    if (!passes || !grains) return
    const { substeps, solver } = this
    // No particle farther than a radius in a substep, three quarters of one from 3 substeps on
    // (decisions 027 and 045), unless a speed is given.
    const safe = ((substeps >= 3 ? 0.75 : 1) * grains.radius * substeps) / this.clock.step
    const maxSpeed = Number.isNaN(solver.maxSpeed) ? SPEED_SHARE * safe : solver.maxSpeed
    passes.setSolver(solver.alpha, solver.levels, substeps, maxSpeed)
    passes.setRounds(solver.rounds)
    passes.setFriction(solver.friction)
    // Rest (decision 064): the sine of the steepest slope that friction holds, 0.3 at most.
    const still = Math.min(solver.friction / Math.hypot(1, solver.friction), REST_MOST)
    passes.setStill(solver.rest ? still : 0)
  }
}

/**
 * The walls as the shaders of the particles read them: a normal and how far the plane is from the
 * center of the world along it, the constant of three.js turned around.
 */
function particleWalls(walls: readonly (readonly number[])[]): [number, number, number, number][] {
  return walls.map(([x, y, z, constant]) => [x, y, z, -constant])
}
