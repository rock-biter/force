import {
  BODY_FLOATS,
  Bodies,
  Body,
  type Quat,
  SHAPE_COMPOUND,
  SHAPE_HULL,
  type Vec3,
} from './bodies.js'
import { type BodyPasses, makeBodyPasses, WALLS } from './body-passes.js'
import { Cloth } from './cloth.js'
import { Compound } from './compound.js'
import { FixedTimestep } from './fixed-timestep.js'
import { requestGPUDevice } from './gpu/device.js'
import { EARTH, type Gravity, gravityTable } from './gravity.js'
import type { Ground } from './ground.js'
import { type GroundOnGpu, type GroundTextures, makeGroundTextures } from './ground-textures.js'
import { Hull } from './hull.js'
import { Joint } from './joint.js'
import { JOINT_BROKEN, JOINT_FLOATS, JOINT_STATE, JointTable, jointRowsAt } from './joint-table.js'
import {
  checkFriction,
  checkRestitution,
  MATERIALS,
  Material,
  type Mix,
  materialChanges,
  type PairOptions,
  pairTable,
} from './material.js'
import { MESH_WIDE, Mesh } from './mesh.js'
import {
  type Link,
  makeParticlePasses,
  type ParticlePasses,
  type TiedBody,
} from './particle-passes.js'
import { makeParticlePipelines, type ParticlePipelines } from './particle-pipelines.js'
import { Particles } from './particles.js'
import { Rope, rotate } from './rope.js'
import { SoftBody } from './soft-body.js'
import { encodeSoft, makeSoftPasses, type SoftPasses } from './soft-passes.js'
import { makeSoftPipelines, type SoftPipelines } from './soft-pipelines.js'
import { type Tie, type TieOptions, tieLinks, type WovenThing } from './tie.js'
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
  /**
   * µ of the material of the particles, `world.particles.material`: what a set of particles, a
   * rope, a cloth or a soft body is made of when it is given none. Default: 0.5.
   */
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
   * the 6 a world can have (decision 084); one with hills is a grid of heights (decision 104),
   * which bodies and particles meet as well. Default: none, and what nothing holds falls for
   * ever.
   */
  ground?: Ground
  /**
   * µ of the world's own material, `world.material`: what a body, a wall or the ground is made
   * of when it is given no material of its own. Default: 0.5.
   */
  friction?: number
  /**
   * How much the world's own material bounces (decision 095): the share of the speed two things
   * meet with that they part with, 0 to 1. A ball dropped from 1 m with 0.5 comes back to 25 cm.
   * Default: 0, no bounce.
   */
  restitution?: number
  /**
   * How the numbers of two materials that touch become one (decision 098). Default: the root of
   * the product of the two frictions, and the larger of the two bounces.
   */
  mix?: Mix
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
  /**
   * Neighbours a rigid body can have (decision 118): the bodies near it it can touch at once, a
   * set of contacts for each. A whole number from 4 to 256. A body that touches more than this
   * loses contacts: give at least as many as the bodies that can touch the largest one, a slab
   * on many crates. More cost 72 bytes a body each and a little time. Default: 20, enough for
   * bodies of about one size.
   */
  neighbours?: number
}

/** What `World.set` changes while the world runs. */
export interface WorldSettings {
  /** µ of the world's own material: the same as `world.material.friction = `. */
  friction?: number
  /** How much a ball resists rolling. */
  rolling?: number
  /** How much the world's own material bounces, 0 to 1. */
  restitution?: number
  /** How the numbers of two materials that touch become one. */
  mix?: Mix
  /** Gravity, in place of the one the world had: a vector, or sources whose pulls add up. */
  gravity?: Gravity
  /** Equal parts each step is split into: in a world with particles, where it can change. */
  substeps?: number
  /**
   * Small steps the soft bodies that hold their shape take in each substep, on their own: with
   * twice as many a material four times as stiff is solved, for almost twice the time. 1 to 16.
   * Default: 3.
   */
  softSteps?: number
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
  /** Rounds of pushes in a substep, 1 to 12: rounded, and kept between the two. Default: 3. */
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
  /**
   * Passes over the springs of ropes, cloths and soft bodies in a substep. Default: 4 with a
   * cloth, 3 without.
   */
  springRounds?: number
  /** How fast the air slows every particle, in 1 / s: 0 is none. Default: 0. */
  drag?: number
}

/** The particles of a world: how they are solved, their walls, and their buffers. */
export interface WorldParticles {
  /** Changes how the particles are solved, from the next step on: only what is given. */
  set(settings: ParticleSettings): void
  /**
   * The material of the particles (decision 101): what a set of particles, a rope, a cloth or a
   * soft body is made of when it is given none. Its friction is the `friction` of the particles.
   */
  readonly material: Material
  /** How many particles there are, once the world has started. */
  readonly count: number
  /**
   * With ropes or cloths: for each name, the row its particle is in now, a u32 each. A rope's or a
   * cloth's particle k is name `first` + k: a renderer finds its place through here, since rows
   * change at every step (decision 082).
   */
  readonly registerBuffer: GPUBuffer | undefined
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

/** What a world holds: rigid bodies, the joints between them, sets of loose particles, and walls. */
export type Thing = Body | Joint | Particles | Wall | Mesh | Rope | Cloth | SoftBody

/** A rope, a cloth or a soft body of a world, with the names of its particles. */
interface WovenNames {
  thing: WovenThing
  first: number
  count: number
}

/** How a hand takes hold of a cloth, a rope or a soft body (decision 093). */
export interface GrabOptions {
  /**
   * In meters: the hand holds what is of the same thing this far from the place picked, along a
   * cloth or a rope, straight through a soft body; firmly in the middle and less and less toward
   * the rim. Default: 10 radii of the world's particles, or 2.5 cells of a soft body that holds
   * its shape.
   */
  reach?: number
  /** The share of the way to its point the hand pulls them in a step, more than 0 and 1 at most. Default: 0.9. */
  pull?: number
}

/** A hand that holds a cloth, a rope or a soft body: made by `world.grab`. */
export interface Grip {
  /** Where it took hold, in meters: on the ray, as deep as the particle it picked. */
  readonly point: Vec3
  /** Where the hand goes: it follows, a share of the way at each step, never faster than a particle may go. */
  moveTo(point: Vec3): void
  /** Lets go: what it held keeps the speed the hand gave it. */
  release(): void
}

/** Whether a thing is particles joined by springs: a rope, a cloth or a soft body. */
const isWoven = (thing: Thing): thing is WovenThing =>
  thing instanceof Rope ||
  thing instanceof Cloth ||
  (thing instanceof SoftBody && thing.shape === undefined)

/** Whether a thing is a soft body that holds its shape: it is not particles (decision 132). */
const isCaged = (thing: Thing): thing is SoftBody =>
  thing instanceof SoftBody && thing.shape !== undefined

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
/** Places in the path of a hand on a cloth: a handle for each substep of the steps of one run. */
const HAND_ROOM = 1024
/** How near the pointer's ray a particle must be to be picked, in its radii (decision 093). */
const PICK_RADII = 1.5
/** And a node of a soft body that holds its shape, in cells. */
const PICK_CELLS = 0.8
/** The share of the way to its point a hand covers in a step, as on the old pages of curtains. */
const HAND_FOLLOW = 0.35
const COVER_CELLS_EACH = 64
const COVER_CELLS_LEAST = 16384

/**
 * The cube of half side 1, as a hull: what a box is taken for when it meets a hull, stretched to
 * its half sizes (bodies-hulls.wgsl). The texture of the hulls of every world begins with it.
 */
const UNIT_CUBE = new Hull(
  [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1] as const),
)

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
  private readonly prepared = new Set<Thing>()
  /** The springs asked for between two things of springs, made when the world starts (089). */
  private ties: Tie[] = []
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
  /** The joints between the bodies, once a world with some has started (decision 136). */
  private joints: JointTable | undefined
  /** Whether the GPU was asked which joints broke, and has not answered yet. */
  private asking = false
  private bodyPasses: BodyPasses | undefined
  /**
   * The passes of the bodies that `init` replaced, kept until it ends: a renderer goes on drawing
   * from their buffer while `init` waits, and a buffer destroyed under it has the whole frame
   * refused (decision 120).
   */
  private retired: BodyPasses | undefined
  private kit: ParticlePipelines | undefined
  /** Which copies of the shaders `kit` has: with a radius for each particle, with springs. */
  private kitKey = ''
  private particlePasses: ParticlePasses | undefined
  private softKit: SoftPipelines | undefined
  private softKitKey = ''
  /** The soft bodies that hold their shape on the GPU, in a world with some. */
  private softPasses: SoftPasses | undefined
  /** Those bodies, in the order the passes have them. */
  private caged: SoftBody[] = []
  private softSteps = 3
  /** The rigid bodies that hold a part of a soft one. */
  private carriers = new Set<Body>()
  /** Where the hand on a cloth is at each substep of a run, for grab.wgsl (decision 093). */
  private handPath: GPUBuffer | undefined
  /** The hand that holds a cloth, a rope or a soft body now, if any. */
  private hand: Hand | undefined
  /** The ropes, cloths and soft bodies of the world, with the names of their particles. */
  private wovenNames: WovenNames[] = []
  /** How the bodies are solved, as `set` last said it: for passes made again later. */
  private rolling: number | undefined
  /**
   * The world's own material: what a body, a wall or the ground is made of when it is given
   * none. Its numbers are the `friction` and the `restitution` the world was made with.
   */
  readonly material: Material
  /** The materials of what the world holds, its own first: where each is, is its row on the GPU. */
  private materials: Material[]
  /** The pairs of materials that were given numbers of their own. */
  private pairs: { a: Material; b: Material; numbers: PairOptions }[] = []
  private mix: Mix
  /** What the table of pairs on the GPU was filled from, as a number that changes when they do. */
  private pairsWritten = -1
  /**
   * The hulls the bodies of this world have (decision 114), each with the texel it starts at in
   * the texture of hulls; their numbers, one hull after another, after the cube a box is taken
   * for when it meets a hull; and how many of them the GPU has.
   */
  private hulls = new Map<Hull | Compound, number>()
  /** Whether a body of this world is made of several parts: the passes then keep room for them. */
  private compounded = false
  private hullTexels: Float32Array[] = [UNIT_CUBE.texels()]
  private hullsWritten = 0
  /** How many times the materials, the pairs or the rule changed. */
  private pairChanges = 0
  /** The gravity of the world, and its sources as they were last written on the GPU. */
  private gravity: Gravity
  private gravityWritten = ''
  /** Equal parts a step is split into, in a world with particles. */
  private substeps = 0
  /** Whether the substeps were said, when the world was made or by `set`: else a cloth asks 3. */
  private substepsSaid = false
  /** How the particles are solved: what `particles.set` changes. */
  private readonly solver: Required<ParticleSettings>
  /** The walls given: written on the GPU when the world starts, and never again (decision 086). */
  private walls: Wall[] = []
  /** The mesh that does not move (decision 121), if one was given: written on the GPU at the start. */
  private mesh: Mesh | undefined
  /** Its texture on the GPU, once the world has started. */
  private meshTexture: GPUTexture | undefined
  /** A ground with hills on the GPU, once the world has started: its textures, and its grid. */
  private groundTextures: GroundTextures | undefined
  private groundOnGpu: GroundOnGpu | undefined
  /** Which heights of the ground are on the GPU: `ground.version` when they were written. */
  private groundWritten = -1
  /** How many bodies the passes were last told there are. */
  private told = -1
  /** Seconds from the end of the steps `update` runs now to the moment of its frame; 0 for `run`. */
  private rest = 0
  private steps = 0

  /**
   * Makes a world with nothing in it yet. It asks nothing of the GPU: `init` does.
   *
   * @throws {RangeError} If a number of the options cannot be.
   */
  constructor(options: WorldOptions = {}) {
    // The clock and the gravity first: they refuse numbers that cannot be.
    const neighbours = options.neighbours ?? 20
    if (!(Number.isInteger(neighbours) && neighbours >= 4 && neighbours <= 256)) {
      throw new RangeError(`a body can have from 4 to 256 neighbours, got ${neighbours}`)
    }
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
    this.rolling = options.rolling
    this.material = new Material({ friction: options.friction, restitution: options.restitution })
    this.materials = [this.material]
    this.mix = options.mix ?? {}
    this.rowOf(options.ground?.material)
    this.substeps = options.substeps ?? 2
    this.substepsSaid = options.substeps !== undefined
    this.solver = {
      friction: grains?.friction ?? 0.5,
      rest: true,
      rounds: 3,
      levels: LEVELS,
      alpha: ALPHA,
      maxSpeed: Number.NaN,
      springRounds: Number.NaN,
      drag: 0,
    }
    if (!grains) return
    const world = this
    const grainMaterial = new Material({ friction: grains.friction })
    this.rowOf(grainMaterial)
    this.particles = {
      set(settings) {
        for (const [name, value] of Object.entries(settings)) {
          if (value === undefined) continue
          if (typeof value === 'number' && !(value >= 0)) {
            throw new RangeError(`${name} must be 0 or more, got ${value}`)
          }
        }
        Object.assign(world.solver, settings)
        if (settings.friction !== undefined) grainMaterial.friction = settings.friction
        world.applyParticles()
      },
      material: grainMaterial,
      get count() {
        return world.particlePasses?.present ?? 0
      },
      get registerBuffer() {
        return world.particlePasses?.registerBuffer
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
        else if (each instanceof Mesh) this.mesh = each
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
  prepare(...things: (Body | Joint | Particles)[]): void {
    this.notStarting()
    if (this.started) throw new Error('things are prepared before init, not after')
    for (const thing of things) {
      if (thing instanceof Wall) throw new Error('a wall is added, not prepared: walls stay')
      if (thing instanceof Mesh) throw new Error('a mesh is added, not prepared: it stays')
      if (isWoven(thing) || isCaged(thing)) {
        throw new Error(
          'ropes, cloths and soft bodies are added before init: they cannot wait to come in yet',
        )
      }
      this.check(thing)
      this.prepared.add(thing)
    }
  }

  /**
   * Joins particle `i` of a rope, a cloth or a soft body to particle `j` of another, or of the
   * same one, with a spring (decision 089), before `init`: both must have been added. The spring
   * rests at the distance between the two when the world starts, unless `rest` says otherwise. A
   * particle of a cloth is column + row × columns, as a vertex of a PlaneGeometry; one of a rope
   * counts from its start; one of a soft body is as it was given. A knot takes as many ties as it
   * needs.
   *
   * @throws {Error} If the world has started, or a thing was not added to it.
   * @throws {RangeError} If a number cannot be.
   */
  tie(one: WovenThing, i: number, other: WovenThing, j: number, options: TieOptions = {}): void {
    this.notStarting()
    if (this.started) throw new Error('ties are made before init, for now')
    for (const thing of [one, other]) {
      if (isCaged(thing)) {
        throw new Error('a soft body given as a shape has no particle to tie, for now')
      }
      if (!isWoven(thing)) {
        throw new TypeError('a tie joins particles of ropes, cloths and soft bodies')
      }
      if (!this.added.includes(thing)) throw new Error('add a rope or a cloth before tying it')
    }
    for (const k of [i, j]) {
      if (!(Number.isInteger(k) && k >= 0)) throw new RangeError(`no particle ${k}`)
    }
    if (one === other && i === j) throw new RangeError('a tie joins two particles, not one')
    const { rest, give = 0, damping = 0 } = options
    if ((rest !== undefined && !(rest > 0)) || !(give >= 0) || !(damping >= 0)) {
      throw new RangeError(
        'the rest length of a tie is more than 0, its give and damping 0 or more',
      )
    }
    this.ties.push({ one, i, other, j, rest, give, damping })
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
        // and the ties and the joints it was in
        this.ties = this.ties.filter((tie) => tie.one !== thing && tie.other !== thing)
        const holds = (each: Thing) =>
          each instanceof Joint && (each.a === thing || each.b === thing)
        this.added = this.added.filter((each) => !holds(each))
        continue
      }
      if (thing instanceof Joint) {
        if (!this.joints) throw new Error('this joint is not in this world')
        this.joints.remove(thing)
        continue
      }
      if (thing instanceof Body) {
        if (this.carriers.has(thing)) {
          throw new Error(
            'a rigid body that holds a soft one, a rope or a cloth stays in a world that runs',
          )
        }
        // its joints go with it: one end of theirs is no more
        for (const joint of this.joints?.of(thing) ?? []) this.joints?.remove(joint)
        this.table.remove(thing)
        continue
      }
      if (isWoven(thing) || isCaged(thing)) {
        throw new Error('ropes, cloths and soft bodies stay in a world that runs, for now')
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
      this.retired?.destroy()
      this.retired = undefined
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
    // The joints: those there from the start, and whether any will come.
    const isJoint = (thing: Thing): thing is Joint => thing instanceof Joint
    // Ropes, cloths and soft bodies made of particles, laid out once the radius is known.
    const woven = this.added.filter(isWoven)
    const tying = woven.filter(
      (thing): thing is Rope | Cloth => !(thing instanceof SoftBody) && thing.tiedTo.length > 0,
    )
    if (tying.some((thing) => thing.tiedTo.some((body) => !this.added.includes(body)))) {
      throw new Error('a rigid body a rope or a cloth is tied to is added to its world too')
    }
    const joints = this.added.filter(isJoint)
    // and those that keep what is tied to a rope from going farther than it is long
    if (grains) {
      for (const thing of tying)
        if (thing instanceof Rope) joints.push(...thing.tethers(grains.radius))
    }
    const later = [...this.prepared].filter(isJoint).length
    const jointed = joints.length + later > 0
    // Room for every body given, those to come too: the passes are made again only when it grows.
    const room = Math.max(bodies.length + this.prepared.size - waiting.length - later, 1)
    // The soft bodies that hold their shape (decision 132): not particles, in passes of their own.
    const caged = this.added.filter(isCaged)
    const softSide = Math.min(...caged.map((body) => body.cell))
    // How far around themselves the rigid bodies are filed, so that what is there finds them: two
    // radii of the particles, and a cube of the soft bodies.
    const covered = Math.max(2 * (grains?.radius ?? 0), ...caged.map((body) => body.cell))
    // A ground with hills (decision 104): its heights in two textures, which the passes of the
    // bodies and those of the particles both read (decision 105).
    const hills = options.ground?.heights ? options.ground : undefined
    // No square of it narrower than the radius of the particles: a particle is tried against
    // three squares along each way. Said to the ground, which then refuses heights that break it.
    if (hills && grains) hills.atLeast(grains.radius)
    // nor than what a point of a soft body asks around itself
    if (hills && caged.length > 0) hills.atLeast(0.5 * softSide)
    // A mesh that does not move (decision 121): its tree and its triangles in a texture, which
    // the passes of the particles and those of the bodies read, beside a ground with hills or
    // without.
    const mesh = this.mesh
    this.meshTexture?.destroy()
    this.meshTexture = mesh ? writeMesh(device, mesh) : undefined
    if (hills) {
      this.writeGround(device, hills)
      // its shader, if it has one (decision 109), compiled now; and from here on the ground
      // asks this world to compile another, or to read its heights back
      await this.groundTextures?.animate(hills.shader)
      still()
      if (hills.writer) this.groundTextures?.compute(hills.writer)
      hills.attach({
        animate: async (code) => {
          await this.groundTextures?.animate(code)
        },
        compute: (write) => this.groundTextures?.compute(write),
        read: async () => (await this.groundTextures?.read()) ?? new Float32Array(0),
      })
    }
    const hulled = this.hulls.size > 0
    const remake =
      !this.bodyPasses ||
      room > this.bodyPasses.capacity ||
      hulled !== this.bodyPasses.hulls ||
      (mesh !== undefined) !== this.bodyPasses.mesh ||
      this.compounded !== this.bodyPasses.compounds ||
      jointed !== this.bodyPasses.joints ||
      // the grid where a point finds the bodies: not there, or not told of them from so far
      covered > this.bodyPasses.grain
    if (!this.bodyPasses || remake) {
      // the old ones stay, and `bodyBuffer` is theirs, until the new are made; `init` destroys
      // them when it ends
      const made = await makeBodyPasses(device, {
        capacity: room,
        step: this.clock.step,
        gravity: this.gravity,
        walls,
        sleepAfter: options.sleepAfter,
        rolling: this.rolling,
        substeps: options.substeps,
        iterations: options.iterations,
        pool: options.contactsPerBody,
        colors: options.colors,
        neighbours: options.neighbours,
        hills: hills !== undefined,
        mesh: mesh !== undefined,
        hulls: hulled,
        compounds: this.compounded,
        joints: jointed,
        // with particles or soft bodies, a second grid where a particle or a point of a soft body
        // finds the bodies near it
        ...(covered > 0 && {
          grain: covered,
          coverCells: Math.max(COVER_CELLS_LEAST, COVER_CELLS_EACH * room),
        }),
      })
      this.retired = this.bodyPasses
      this.bodyPasses = made
      this.gravityWritten = gravityKey(this.gravity)
      this.pairsWritten = -1
      this.hullsWritten = 0
      still()
    }
    const bodyPasses = this.bodyPasses
    bodyPasses.setWalls(
      walls,
      this.everyWall().map((wall) => this.rowOf(wall.material)),
    )
    bodyPasses.setGround(this.groundOnGpu, this.rowOf(options.ground?.material))
    bodyPasses.setMesh(
      mesh && this.meshTexture
        ? { texture: this.meshTexture, bounds: mesh.bounds, thickness: mesh.thickness }
        : undefined,
      this.rowOf(mesh?.material),
    )
    this.table = new Bodies(bodyPasses.capacity)
    for (const body of bodies) {
      body.madeOf(this.rowOf(body.material))
      body.hullsOf((hull) => this.hullStart(hull, true))
      this.table.add(body)
    }
    this.writeHulls()
    bodyPasses.write(new Float32Array(bodyPasses.capacity * BODY_FLOATS))
    bodyPasses.clear()
    this.joints?.clear()
    this.joints = undefined
    if (jointed) {
      this.joints = new JointTable(bodyPasses.capacity)
      for (const joint of joints) this.join(joint)
      // no two joined bodies are solved at one moment, from the first step on
      bodyPasses.setColors(
        this.joints.colors((body) => this.table.data[body * BODY_FLOATS + 3] > 0),
      )
    }
    this.told = -1
    this.particlePasses?.destroy()
    this.particlePasses = undefined
    this.softPasses?.destroy()
    this.softPasses = undefined
    this.hand = undefined
    this.wovenNames = []
    this.sets = []
    this.comings = []
    this.sorting = false
    this.present = 0
    // A cloth asks 3 substeps at least (decision 043), unless the substeps were said.
    if (!this.substepsSaid) this.substeps = woven.some((thing) => thing instanceof Cloth) ? 3 : 2
    // The bodies of a world with particles are cut as the particles are, also while it holds none:
    // the passes may come from a filling that had some, and were told another number then.
    bodyPasses.setSubsteps(grains || caged.length > 0 ? this.substeps : (options.substeps ?? 3))
    if (grains && (sets.length > 0 || woven.length > 0)) {
      const { radius } = grains
      // A world with ropes or cloths uses the shaders with a radius for each particle: only they
      // know which rope or cloth a particle is part of, and let two of one rope pass each other
      // (decision 088). It still compiles one copy, the one it needs.
      // And so does one where a set of particles has a material of its own: only those shaders
      // read a material for each particle (decision 101).
      const sized =
        grains.sizes === true || woven.length > 0 || sets.some((set) => set.material !== undefined)
      const springing = woven.length > 0
      // Cloths with a thickness meet things with their surface (decision 094): one for the world.
      const thick = woven.flatMap((thing) =>
        thing instanceof Cloth && thing.thickness !== undefined ? [thing.thickness] : [],
      )
      if (thick.some((each) => each !== thick[0])) {
        throw new RangeError(`the cloths of a world have one thickness, got ${thick.join(', ')}`)
      }
      const surfaced = thick.length > 0
      const key = `${sized}:${springing}:${surfaced}:${hills !== undefined}:${hulled}:${this.compounded}:${mesh !== undefined}:${tying.length > 0}`
      if (!this.kit || this.kitKey !== key) {
        this.kit = await makeParticlePipelines(device, {
          sizes: sized,
          springs: springing,
          // the hand that drags a rope, a cloth or a soft body (decision 093)
          cloth: springing,
          surface: surfaced,
          meeting: true,
          hills: hills !== undefined,
          mesh: mesh !== undefined,
          hulls: hulled,
          compounds: this.compounded,
          ties: tying.length > 0,
        })
        this.kitKey = key
        still()
      }
      this.handPath ??= device.createBuffer({
        size: HAND_ROOM * 16,
        usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
      })
      const weaves = woven.map((thing) => thing.weave(radius))
      // The particles one after the other: the ropes and the cloths, then the sets added, then
      // those prepared, which wait after all the others (decision 087).
      const wovenCount = weaves.reduce((sum, each) => sum + each.positions.length / 4, 0)
      const count = wovenCount + sets.reduce((sum, set) => sum + set.count, 0)
      const positions = new Float32Array(count * 4)
      // with sizes, a radius for each: the world's, unless a set gave its own
      const sizes = sized ? new Float32Array(count).fill(radius) : undefined
      // how fast they go at the start, if a set said it: four numbers each, as the GPU has them
      const velocities = sets.some((set) => set.velocities)
        ? new Float32Array(count * 4)
        : undefined
      // which rope or cloth each particle is part of, from 1 on; 0 for one on its own
      const bodyOf = springing ? new Uint32Array(count) : undefined
      // what each particle is made of, as a row of the table of pairs: the particles' own unless
      // its set, rope or cloth was given another
      const ownRow = this.rowOf(this.particles?.material)
      const materialOf = sized ? new Uint32Array(count).fill(ownRow) : undefined
      const links: Link[] = []
      let first = 0
      this.wovenNames = []
      const ties = new Map<Body, { name: number; at: Vec3; mass: number }[]>()
      weaves.forEach((each, k) => {
        const thing = woven[k]
        thing.first = first
        this.wovenNames.push({ thing, first, count: each.positions.length / 4 })
        positions.set(each.positions, first * 4)
        bodyOf?.fill(k + 1, first, first + each.positions.length / 4)
        if (thing.material) {
          materialOf?.fill(this.rowOf(thing.material), first, first + each.positions.length / 4)
        }
        for (const [a, b, ...rest] of each.links) links.push([a + first, b + first, ...rest])
        for (const [i, body] of each.tied ?? []) {
          const [x, y, z, light] = each.positions.subarray(i * 4, i * 4 + 4)
          const knots = ties.get(body) ?? []
          knots.push({ name: i + first, at: [x, y, z], mass: 1 / light })
          ties.set(body, knots)
        }
        first += each.positions.length / 4
      })
      // the ties, in groups after those of the ropes and the cloths
      const groups = links.reduce((most, link) => Math.max(most, link[2] + 1), 0)
      links.push(...tieLinks(this.ties, positions, groups))
      for (const set of sets) {
        this.sets.push({ set, first, inside: added.includes(set) })
        positions.set(set.positions, first * 4)
        if (sizes && set.sizes) sizes.set(set.sizes, first)
        if (set.material) materialOf?.fill(this.rowOf(set.material), first, first + set.count)
        if (velocities && set.velocities) {
          for (let k = 0; k < set.count; k++) {
            velocities.set(set.velocities.subarray(k * 3, k * 3 + 3), (first + k) * 4)
          }
        }
        first += set.count
      }
      const tied = [...ties].map(([body, knots]) => this.tieTo(body, knots))
      // A cell wider than the largest particle by half the radius of the smallest (decision
      // 034): the 27 cells around a particle then hold every other that can touch it.
      const smallest = sizes ? sizes.reduce((least, r) => Math.min(least, r), radius) : radius
      const margin = smallest / 2
      // every particle of the world's radius: those of ropes and cloths are, those of a set may not be
      const oneSize = grains.sizes !== true && !sets.some((set) => set.sizes) && !surfaced
      // Names, so that sets can be let in and out by them, when there are two sets or more; or with
      // sizes, where each particle carries its properties anyway. One set alone comes in by
      // writing every row again, and leaves with none in.
      this.names = sets.length + woven.length > 1 || sizes !== undefined
      this.present = wovenCount + added.reduce((sum, set) => sum + set.count, 0)
      this.particlePasses = makeParticlePasses(device, this.kit, {
        handPath: this.handPath,
        start: positions,
        sizes,
        velocities,
        names: this.names,
        present: this.present,
        bodyOf,
        materialOf,
        materials: bodyPasses.materials,
        // The shape of each rope, cloth and soft body, in the order of their numbers: only a cloth
        // with a thickness has a surface (normals.wgsl, decision 094).
        nets: this.wovenNames.map(({ thing, first }) =>
          thing instanceof Cloth
            ? {
                first,
                columns: thing.columns,
                rows: thing.rows,
                always: thing.thickness !== undefined,
              }
            : { first, columns: 1, rows: 1, always: false },
        ),
        links: springing ? links : undefined,
        // as many groups as the springs need: each is one more pass
        maxSpringGroups: Math.max(
          12,
          links.reduce((most, link) => Math.max(most, link[2] + 1), 0),
        ),
        walls: particleWalls(walls),
        ground: this.groundOnGpu,
        mesh: mesh &&
          this.meshTexture && {
            texture: this.meshTexture,
            bounds: mesh.bounds,
            thickness: mesh.thickness,
          },
        cell: 2 * radius + margin,
        margin,
        radius,
        step: this.clock.step,
        gravity: this.gravity,
        alpha: this.solver.alpha,
        levelStrength: this.solver.levels,
        // Where particles and bodies push each other, with no box around: the walls are planes.
        // A height below 0 says there is no floor (meeting.wgsl). That floor keeps a particle
        // under a body from going through the ground, at the height of the world's radius: so
        // only where every particle has that radius, and no cloth meets things nearer than it.
        meeting: {
          crates: bodyPasses,
          ties: tied,
          box: [1e6, options.ground?.wall && oneSize ? 1e6 : -1e6],
        },
      })
      // each spring with the give and the damping of its rope or cloth
      if (springing) this.particlePasses.setSprings(this.springRounds(), 0, 0, 0)
      if (surfaced) {
        // Half the thickness: how far from the cloth's middle a grain or a body rests. A rounded
        // edge, and no tethers (decisions 047, 094).
        const half = thick[0] / 2
        this.particlePasses.setSurfaced('net')
        this.particlePasses.setSurface(half, true)
        this.particlePasses.setCloth(0, 0, true, half)
      }
      this.applyParticles()
    }
    if (caged.length > 0) {
      // what the rigid bodies hold of the soft ones: its mass goes with theirs (decision 135)
      const holders = caged.map((body) => body.holders())
      const carries = holders.some((list) => list.length > 0)
      if (holders.flat().some(({ by }) => !this.added.includes(by))) {
        throw new Error('a rigid body that holds a soft one is added to its world too, before init')
      }
      const key = `${hills !== undefined}:${mesh !== undefined}:${hulled}:${this.compounded}:${walls.length}:${carries}`
      if (!this.softKit || this.softKitKey !== key) {
        this.softKit = await makeSoftPipelines(device, {
          hills: hills !== undefined,
          mesh: mesh !== undefined,
          hulls: hulled,
          compounds: this.compounded,
          walls: walls.length,
          carries,
        })
        this.softKitKey = key
        still()
      }
      this.handPath ??= device.createBuffer({
        size: HAND_ROOM * 16,
        usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
      })
      const holding = new Set(holders.flat().map(({ by }) => by))
      for (const body of holding) this.carriers.add(body)
      const those = new Map([...holding].map((body) => [body, body.carrier()]))
      const carrier = (body: Body) => those.get(body) as ReturnType<Body['carrier']>
      for (const { by, mass } of holders.flat()) by.holds(mass)
      const softPasses = makeSoftPasses(device, this.softKit, {
        bodies: caged.map((body, k) => ({
          ...body.placed(),
          carried: holders[k].map(({ by, nodes }) => ({ by: carrier(by), nodes })),
          row: this.rowOf(body.material),
        })),
        crates: bodyPasses,
        materials: bodyPasses.materials,
        grains: this.particlePasses?.grains,
        ground: this.groundOnGpu,
        mesh: mesh &&
          this.meshTexture && {
            texture: this.meshTexture,
            bounds: mesh.bounds,
            thickness: mesh.thickness,
          },
        gravity: this.gravity,
        step: this.clock.step,
      })
      softPasses.setWalls(
        particleWalls(walls),
        this.everyWall().map((wall) => this.rowOf(wall.material)),
      )
      softPasses.places.forEach((place, k) => {
        caged[k].start(place.first)
      })
      this.softPasses = softPasses
      this.caged = caged
      this.particlePasses?.withSoft(softPasses)
      this.applySoft()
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
    this.hand = undefined
    this.wovenNames = []
    this.joints?.clear()
    this.joints = undefined
    this.table.clear()
    if (this.started && this.bodyPasses) {
      this.bodyPasses.write(this.table.data)
      this.bodyPasses.clear()
    }
    this.particlePasses?.destroy()
    this.particlePasses = undefined
    this.softPasses?.destroy()
    this.softPasses = undefined
    this.carriers.clear()
    this.added = []
    this.ties = []
    this.walls = []
    this.mesh = undefined
    // The materials are counted again from what is given next; the pairs told stay told.
    this.materials = [this.material]
    this.rowOf(this.options.ground?.material)
    this.rowOf(this.particles?.material)
    this.pairChanges++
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

  /**
   * The number the body buffer holds as the shape of a body with this hull (decision 115): 3 or
   * more, where a box is 0, a ball 1 and a capsule 2; or with this compound, below 0. For a renderer that draws from the buffer,
   * to tell which hull a row has. Nothing for a hull no body of this world has.
   */
  shapeOf(hull: Hull | Compound): number | undefined {
    const start = this.hulls.get(hull)
    if (start === undefined) return undefined
    return hull instanceof Compound ? SHAPE_COMPOUND - start : SHAPE_HULL + start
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

  /**
   * The soft bodies that hold their shape, for a renderer on the same device to draw a mesh on
   * with no copy (decision 132): for each node of their lattices, four vec4f. The first is where
   * the node is, in meters; the other three say how the body is bent around it, as the columns of
   * a matrix. `SoftBody.skin` says which nodes a point of a mesh follows. Undefined until a world
   * with such a body starts, and another buffer after each `init`.
   */
  get softBuffer(): GPUBuffer | undefined {
    return this.softPasses?.drawnBuffer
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
   * How far the time not simulated yet is into the next step, from 0 to 1, 1 left out (decision
   * 133). `update` runs whole steps and keeps the rest of the frame's time: `alpha × step` is that
   * rest, in seconds. A renderer moves what it draws on by velocity × `alpha × step`, or motion
   * stutters where frames and steps do not beat together, as on a screen at 120 Hz. Read it after
   * `update`. Not the `alpha` of `world.particles.set`, which is about masses.
   */
  get alpha(): number {
    return this.clock.alpha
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
      this.rest = this.clock.alpha * this.clock.step
      this.run(steps)
      this.rest = 0
    }
    return steps
  }

  /**
   * Gives two materials numbers of their own for when they touch, in place of what the rule
   * mixes from theirs (decision 097): ice on steel, rubber on glass. Only those given; the same
   * whichever of the two is said first, and for a material with itself too. `world.material` is
   * the one of what was given none. Again for the same two, it replaces what was said before.
   *
   * @throws {RangeError} If the friction is less than 0, or the restitution not from 0 to 1.
   */
  pair(a: Material, b: Material, numbers: PairOptions): void {
    if (!(a instanceof Material) || !(b instanceof Material)) {
      throw new TypeError('a pair is two materials, made with new Material')
    }
    if (numbers.friction !== undefined) checkFriction(numbers.friction)
    if (numbers.restitution !== undefined) checkRestitution(numbers.restitution)
    this.pairs = this.pairs.filter(
      (each) => !((each.a === a && each.b === b) || (each.a === b && each.b === a)),
    )
    this.pairs.push({ a, b, numbers: { ...numbers } })
    this.pairChanges++
  }

  /**
   * Changes how the world behaves, from the next step on: only what is given.
   *
   * @throws {RangeError} If a number cannot be: a friction, a bounce, a gravity, the substeps.
   * @throws {Error} For substeps in a world made without particles: there they are fixed.
   */
  set(settings: WorldSettings): void {
    if (settings.friction !== undefined) this.material.friction = settings.friction
    if (settings.rolling !== undefined) {
      this.rolling = settings.rolling
      this.bodyPasses?.setRolling(settings.rolling)
    }
    if (settings.restitution !== undefined) this.material.restitution = settings.restitution
    if (settings.mix !== undefined) {
      pairTable(this.materials, settings.mix, this.pairs) // refuses a rule that gives what cannot be
      this.mix = settings.mix
      this.pairChanges++
    }
    // written before the next steps, with the sources that changed by themselves: see `run`
    if (settings.gravity !== undefined) {
      gravityTable(settings.gravity) // refuses at once what cannot be
      this.gravity = settings.gravity
    }
    if (settings.substeps !== undefined) {
      if (!Number.isInteger(settings.substeps) || settings.substeps < 1) {
        throw new RangeError(
          `substeps must be a whole number of at least 1, got ${settings.substeps}`,
        )
      }
      if (!this.particles && !this.softPasses) {
        throw new Error('the substeps of a world with no particles are fixed when it is made')
      }
      this.substeps = settings.substeps
      this.substepsSaid = true
      // with particles in, their passes tell the bodies; with none, the bodies are told here
      if (this.particlePasses) this.applyParticles()
      else this.bodyPasses?.setSubsteps(settings.substeps)
    }
    if (settings.softSteps !== undefined) {
      if (
        !(
          Number.isInteger(settings.softSteps) &&
          settings.softSteps > 0 &&
          settings.softSteps <= 16
        )
      ) {
        throw new RangeError(
          `softSteps must be a whole number from 1 to 16, got ${settings.softSteps}`,
        )
      }
      this.softSteps = settings.softSteps
      this.applySoft()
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
      this.softPasses?.setGravity(this.gravity)
      this.applyParticles() // the threshold of the bounce follows the gravity
      bodyPasses.wake()
    }
    // The table of pairs of materials, if a material, a pair or the rule changed.
    const pairsKey = materialChanges() + this.pairChanges
    if (pairsKey !== this.pairsWritten) {
      bodyPasses.setPairs(pairTable(this.materials, this.mix, this.pairs))
      this.pairsWritten = pairsKey
      this.applyParticles() // the friction of the particles is in the same table
      this.applySoft()
    }
    // A ground with hills that was given other heights (decision 108): they are written, and
    // for these steps every body finds its contacts with the ground again, awake.
    const hills = this.options.ground
    const reshaped = hills?.heights !== undefined && hills.version !== this.groundWritten
    // Whether the ground given is another one, of another grid or size, and not the same ground
    // gone to other heights: then it carries nothing to where it is now (decision 110).
    let another = false
    if (hills && reshaped) {
      another = this.writeGround(this.device, hills)
      if (another) {
        bodyPasses.setGround(this.groundOnGpu, this.rowOf(hills.material))
        if (this.groundOnGpu) {
          this.particlePasses?.setGround(this.groundOnGpu)
          this.softPasses?.setGround(this.groundOnGpu)
        }
      }
    }
    // What was added or commanded since the last steps, then the steps. A body of which only a
    // few numbers changed keeps the rest as the GPU has it, and wakes.
    for (const { index, row, part, anew } of this.table.changes(
      steps * this.clock.step,
      this.rest,
    )) {
      if (part) {
        bodyPasses.patch(index, part.offset, row.subarray(part.offset, part.offset + part.length))
        bodyPasses.wake(index)
      } else {
        bodyPasses.write(row, index)
      }
      // A body added, placed, made again or of another shape is not the one that slept in this
      // row, nor the one its contacts were found for: it wakes, and they are found again.
      if (anew) {
        bodyPasses.wake(index)
        bodyPasses.forget(index)
      }
    }
    if (this.told !== this.table.count) {
      this.told = this.table.count
      bodyPasses.setCount(this.told)
    }
    // The joints that came, went or were told otherwise: their bodies wake, and look again for
    // what they touch, since what a joint holds does not touch.
    const joints = this.joints
    if (joints) {
      for (const { index } of joints.takeStirred()) {
        bodyPasses.wake(index)
        bodyPasses.forget(index)
      }
      const pieces = joints.changes()
      if (pieces.length > 0) {
        bodyPasses.setJoints(joints.rows, joints.held, pieces, joints.takeCame())
      }
    }
    // a hull the GPU does not have yet: of a body that came in, or was given another shape
    this.writeHulls()
    const particles = this.particlePasses
    // Sets that came or left since the last steps: marked by their names, then sorted, those in
    // first, in every row for these steps (decision 087).
    let comings: typeof this.comings = []
    if (particles) {
      if (this.comings.length > 0) {
        comings = this.comings
        this.comings = []
        particles.setPresent(this.present, true)
        this.sorting = true
      } else if (this.sorting || particles.present !== this.present) {
        particles.setPresent(this.present, false)
        this.sorting = false
      }
    }
    // The hand on a cloth: where it is at each substep of these steps, and each step reads its own.
    const substeps = this.substeps
    if (this.hand) this.hand.path(steps, substeps)
    const soft = this.softPasses
    soft?.setGrains(this.present, this.rowOf(this.particles?.material))
    /**
     * Sends the steps from `first` up to `last`, which is left out, to the GPU: the passes of
     * the particles, with those of the bodies taking their turns among them, or the bodies alone.
     */
    const send = (first: number, last: number) => {
      if (!particles && !soft) {
        bodyPasses.run(last - first)
        return
      }
      const encoder = this.device.createCommandEncoder()
      if (first === 0 && comings.length > 0) particles?.comings(encoder, comings)
      for (let s = first; s < last; s++) {
        const from = Math.min(s * substeps, HAND_ROOM - substeps)
        if (particles) particles.encode(encoder, from)
        else if (soft) encodeSoft(encoder, soft, bodyPasses, substeps, this.handPath, from)
      }
      this.device.queue.submit([encoder.finish()])
    }
    // A ground with hills that changes is another at each step, so each such step is sent alone:
    // the ground is written, the bodies are told that it moves and all wake, the step runs.
    const textures = this.groundTextures
    if (hills && textures?.animated) {
      // a shader, or passes of one's own, write its heights (decisions 109 and 111): before
      // each step, with the time of that step
      for (let s = 0; s < steps; s++) {
        const wrote = textures.drive({
          origin: hills.origin,
          cell: hills.cell,
          time: this.time + s * this.clock.step,
          step: this.clock.step,
          values: hills.values,
        })
        // Passes of one's own may say they wrote nothing in this step: the ground then stays,
        // and the step runs as on a ground nobody writes, with the bodies free to sleep. But
        // not the first step after heights were given again.
        if (wrote || (s === 0 && reshaped)) {
          bodyPasses.groundChanged(true, !another)
          bodyPasses.wake()
          send(s, s + 1)
          textures.settle()
          bodyPasses.groundChanged(false)
        } else {
          send(s, s + 1)
        }
      }
    } else if (hills && textures && reshaped) {
      // It was given other heights, as numbers (decision 108): it goes to them in the first
      // step.
      bodyPasses.groundChanged(true, !another)
      bodyPasses.wake()
      send(0, 1)
      textures.settle()
      bodyPasses.groundChanged(false)
      if (steps > 1) send(1, steps)
    } else {
      send(0, steps)
    }
    this.steps += steps
    this.askBroken()
  }

  /** What a rigid body has to know of the particles tied to it, and those of it (decision 137). */
  private tieTo(body: Body, knots: readonly { name: number; at: Vec3; mass: number }[]): TiedBody {
    const { index, position, turn } = body.carrier()
    const back: Quat = [-turn[0], -turn[1], -turn[2], turn[3]]
    const held = knots.reduce((sum, { mass }) => sum + mass, 0)
    body.holds(held) // it carries them
    this.carriers.add(body)
    return {
      body: index,
      held,
      knots: knots.map(({ name, at }) => ({
        name,
        arm: rotate(back, [at[0] - position[0], at[1] - position[1], at[2] - position[2]]),
      })),
    }
  }

  /** Puts a joint in the table: its bodies must be in this world. */
  private join(joint: Joint): void {
    for (const body of [joint.a, joint.b]) {
      if (body && !this.table.has(body)) {
        throw new Error('a joint holds bodies of its world: add them too')
      }
    }
    this.joints?.add(joint, (row) => this.readJoints(row, 1))
  }

  /** The rows of so many joints as the GPU has them now; nothing if the world changed meanwhile. */
  private async readJoints(first: number, count: number): Promise<Float32Array | undefined> {
    const buffer = this.bodyPasses?.jointsBuffer()
    const filling = this.fillings
    if (!buffer || !this.started) return undefined
    const size = count * JOINT_FLOATS * 4
    if (
      jointRowsAt(this.bodyPasses?.capacity ?? 0) + first * JOINT_FLOATS * 4 + size >
      buffer.size
    ) {
      return undefined // it came in, and no step has run since
    }
    const copy = this.device.createBuffer({
      size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = this.device.createCommandEncoder()
    const at = jointRowsAt(this.bodyPasses?.capacity ?? 0) + first * JOINT_FLOATS * 4
    encoder.copyBufferToBuffer(buffer, at, copy, 0, size)
    this.device.queue.submit([encoder.finish()])
    await copy.mapAsync(GPUMapMode.READ)
    const rows = new Float32Array(copy.getMappedRange().slice(0))
    copy.destroy()
    return this.fillings === filling ? rows : undefined
  }

  /** Asks the GPU which joints broke, if some can: one question at a time, never waited for. */
  private askBroken(): void {
    const joints = this.joints
    if (!joints || this.asking) return
    const whole = joints.all.filter((joint) => joint.breaks && !joint.broken)
    if (whole.length === 0) return
    const rows = whole.map((joint) => joint.index)
    const first = Math.min(...rows)
    this.asking = true
    this.readJoints(first, Math.max(...rows) - first + 1)
      .then((data) => {
        if (!data) return
        const words = new Uint32Array(data.buffer)
        whole.forEach((joint, k) => {
          // one that left since, or left and came back in another row, is not that one any more
          if (joint.index !== rows[k]) return
          const at = (rows[k] - first) * JOINT_FLOATS + JOINT_STATE
          if (words[at] === JOINT_BROKEN) joint.broke()
        })
      })
      .catch(() => {}) // the device was lost, or the world destroyed
      .finally(() => {
        this.asking = false
      })
  }

  /**
   * Takes hold of the rope, cloth or soft body a ray meets, as three.js's `Raycaster` gives it:
   * from `origin`, along `direction`, any length (decision 093). It picks the particle nearest the
   * origin among those within 1.5 radii of the ray, or the node of a soft body that holds its
   * shape within most of a cell, and holds it with its neighbours. Async, since it reads them back
   * from the GPU: a few milliseconds. Gives nothing if the ray meets none, or if the world was
   * cleared or started again meanwhile. A world has one hand: a new grab lets the last one go.
   *
   * @throws {Error} If the world has not started, or has no particles and no soft body.
   * @throws {RangeError} If the direction has no length, or the reach or the pull cannot be.
   */
  async grab(origin: Vec3, direction: Vec3, options: GrabOptions = {}): Promise<Grip | undefined> {
    const passes = this.particlePasses
    const soft = this.softPasses
    if (!this.started || !(soft || this.options.particles)) {
      throw new Error('a world grabs after init, with particles or soft bodies')
    }
    const radius = this.options.particles?.radius ?? 0
    const { pull = 0.9 } = options
    if (options.reach !== undefined && !(options.reach > 0 && Number.isFinite(options.reach))) {
      throw new RangeError(`the reach of a hand must be more than 0 meters, got ${options.reach}`)
    }
    if (!(pull > 0 && pull <= 1)) {
      throw new RangeError(`the pull of a hand must be more than 0 and 1 at most, got ${pull}`)
    }
    const length = Math.hypot(...direction)
    if (!(length > 0)) throw new RangeError('a direction of length 0 says no way')
    const way = direction.map((v) => v / length)
    this.hand?.release()
    const names = this.wovenNames.reduce((sum, each) => sum + each.count, 0)
    const register = names > 0 ? passes?.registerBuffer : undefined
    if (!register && !soft) return undefined
    // A copy of where the particles are, and of the row of each name; then of the nodes.
    const filling = this.fillings
    const from = [passes?.positionBuffer, register, soft?.nodeBuffer]
    const sizes = [
      register ? (from[0]?.size ?? 0) : 0,
      register ? names * 4 : 0,
      from[2]?.size ?? 0,
    ]
    const copy = this.device.createBuffer({
      size: sizes[0] + sizes[1] + sizes[2],
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = this.device.createCommandEncoder()
    let end = 0
    from.forEach((buffer, k) => {
      if (buffer && sizes[k] > 0) encoder.copyBufferToBuffer(buffer, 0, copy, end, sizes[k])
      end += sizes[k]
    })
    this.device.queue.submit([encoder.finish()])
    await copy.mapAsync(GPUMapMode.READ)
    const data = copy.getMappedRange().slice(0)
    copy.unmap()
    copy.destroy()
    if (this.fillings !== filling || this.particlePasses !== passes || this.softPasses !== soft) {
      return undefined
    }
    const positions = new Float32Array(data, 0, sizes[0] / 4)
    const rowOf = new Uint32Array(data, sizes[0], sizes[1] / 4)
    const nodes = new Float32Array(data, sizes[0] + sizes[1], sizes[2] / 4)
    const at = (name: number): Vec3 => {
      const row = rowOf[name] * 4
      return [positions[row], positions[row + 1], positions[row + 2]]
    }
    const nodeAt = (k: number): Vec3 => [nodes[k * 4], nodes[k * 4 + 1], nodes[k * 4 + 2]]
    // What can be held: the ropes, the cloths and the soft bodies of springs by their particles,
    // within PICK_RADII radii of the ray; those that hold their shape by the nodes of their
    // lattice, most of a cell from it. The nearest along the ray is picked.
    const holds = [
      ...(register
        ? this.wovenNames.map(({ thing, first, count }) => ({
            thing,
            first,
            count,
            near: PICK_RADII * radius,
            reach: 10 * radius,
            at,
          }))
        : []),
      ...(soft?.places ?? []).map(({ first, count }, k) => {
        const thing = this.caged[k]
        const { cell } = thing
        return { thing, first, count, near: PICK_CELLS * cell, reach: 2.5 * cell, at: nodeAt }
      }),
    ]
    let depth = Number.POSITIVE_INFINITY
    let picked: { hold: (typeof holds)[number]; chosen: number } | undefined
    for (const hold of holds) {
      for (let k = 0; k < hold.count; k++) {
        const p = hold.at(hold.first + k)
        const to = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]]
        const along = to[0] * way[0] + to[1] * way[1] + to[2] * way[2]
        if (along <= 0 || along >= depth) continue
        if (to[0] ** 2 + to[1] ** 2 + to[2] ** 2 - along ** 2 < hold.near ** 2) {
          depth = along
          picked = { hold, chosen: k }
        }
      }
    }
    if (!picked) return undefined
    const point: Vec3 = [
      origin[0] + way[0] * depth,
      origin[1] + way[1] * depth,
      origin[2] + way[2] * depth,
    ]
    // Whom it holds, and how firmly: 1 at the one picked, falling to 0 at the reach.
    const { hold, chosen } = picked
    const { thing, first } = hold
    const reach = options.reach ?? hold.reach
    const gap = 2 * radius // one diameter apart, along a rope or a cloth
    const middle = hold.at(first + chosen)
    const farOf = (k: number): number => {
      if (thing instanceof Cloth) {
        const a = (k % thing.columns) - (chosen % thing.columns)
        const b = Math.floor(k / thing.columns) - Math.floor(chosen / thing.columns)
        return Math.hypot(a, b) * gap
      }
      if (thing instanceof Rope) return Math.abs(k - chosen) * gap
      const p = hold.at(first + k)
      return Math.hypot(p[0] - middle[0], p[1] - middle[1], p[2] - middle[2])
    }
    const ofSoft = hold.at === nodeAt
    const held = new Float32Array(ofSoft ? nodes.length : names * 4)
    for (let k = 0; k < hold.count; k++) {
      const far = farOf(k) / reach
      if (far >= 1) continue
      const p = hold.at(first + k)
      held.set(
        [p[0] - point[0], p[1] - point[1], p[2] - point[2], (1 - far * far) ** 2],
        (first + k) * 4,
      )
    }
    const holder = ofSoft ? soft : passes
    const handPath = this.handPath
    if (!handPath || !holder) return undefined
    holder.grab(held)
    // never farther in a substep than what it holds may go: a radius, three quarters of one from 3
    // substeps on (decisions 027 and 045); half a cell for a lattice
    const most = ofSoft ? () => hold.reach / 5 : () => radius * (this.substeps >= 3 ? 0.75 : 1)
    const hand = new Hand(this.device, handPath, holder, point, pull, most, (h) => {
      // a hand of a world cleared or started again since is gone already: its passes too
      if (this.hand !== h) return false
      this.hand = undefined
      return true
    })
    this.hand = hand
    return hand
  }

  /**
   * Frees the GPU memory, and the device too if FORCE created it: a device that was given stays
   * with its owner. The world cannot be used after this.
   */
  destroy(): void {
    this.hand = undefined
    this.particlePasses?.destroy()
    this.softPasses?.destroy()
    this.handPath?.destroy()
    this.bodyPasses?.destroy()
    this.retired?.destroy()
    this.groundTextures?.destroy()
    this.meshTexture?.destroy()
    this.started = false
    if (this.ownsDevice) {
      this.gpu?.destroy()
    }
  }

  /**
   * Writes the heights of a ground with hills on the GPU, in textures made anew if its grid has
   * other rows or columns than those there are. Says whether the grid or its size changed, and
   * so whether the passes must be told.
   */
  private writeGround(device: GPUDevice, hills: Ground): boolean {
    const { heights, columns, rows } = hills
    if (!heights) return false
    const before = this.groundOnGpu
    const same =
      this.groundTextures !== undefined &&
      before !== undefined &&
      before.columns === columns &&
      before.rows === rows &&
      before.cell[0] === hills.cell[0] &&
      before.cell[1] === hills.cell[1]
    if (!this.groundTextures || before?.columns !== columns || before?.rows !== rows) {
      this.groundTextures?.destroy()
      this.groundTextures = makeGroundTextures(device, columns, rows)
      // Its shader, for the new textures: compiled once already, so it will not fail, and until
      // it is ready, a moment, the ground is as its numbers say.
      if (hills.shader !== undefined) {
        this.groundTextures.animate(hills.shader).catch(() => {})
      }
      if (hills.writer) this.groundTextures.compute(hills.writer)
    }
    // the same ground at other heights moves to them; another grid or size is another ground
    this.groundTextures.write(heights, same)
    this.groundWritten = hills.version
    if (same) return false
    this.groundOnGpu = {
      heights: this.groundTextures.heights,
      tops: this.groundTextures.tops,
      previous: this.groundTextures.previous,
      columns,
      rows,
      origin: hills.origin,
      cell: hills.cell,
    }
    return true
  }

  /**
   * Where a hull starts in the texture of hulls: a hull the world has not seen takes the place
   * after the last. `running` is for a body already in the world, given another shape: a world
   * started with no hull has not compiled the code that meets one.
   */
  private hullStart(hull: Hull | Compound, running = false): number {
    let start = this.hulls.get(hull)
    if (start === undefined) {
      const lacking =
        this.bodyPasses &&
        (!this.bodyPasses.hulls || (hull instanceof Compound && !this.bodyPasses.compounds))
      if (running && lacking) {
        throw new Error(
          'this world was started with no such shape: add or prepare a body with a hull, or with a compound, before init',
        )
      }
      // a compound's own hulls first, each with its place: its parts say where they start
      const texels =
        hull instanceof Compound
          ? hull.texels((part) => this.hullStart(part, running))
          : hull.texels()
      if (hull instanceof Compound) this.compounded = true
      start = this.hullTexels.reduce((sum, each) => sum + each.length / 4, 0)
      this.hulls.set(hull, start)
      this.hullTexels.push(texels)
    }
    return start
  }

  /** Writes the hulls on the GPU, if there are some it does not have yet. */
  private writeHulls(): void {
    if (this.hulls.size === this.hullsWritten || !this.bodyPasses?.hulls) return
    const all = new Float32Array(this.hullTexels.reduce((sum, texels) => sum + texels.length, 0))
    let at = 0
    for (const texels of this.hullTexels) {
      all.set(texels, at)
      at += texels.length
    }
    this.bodyPasses.setHulls(all)
    this.hullsWritten = this.hulls.size
  }

  /** Refuses to change what the world holds while `init` is on its way. */
  private notStarting(): void {
    if (this.starting) throw new Error('the world is starting: wait for init before this')
  }

  /** Refuses a thing that cannot be given to this world before the start. */
  private check(thing: Thing): void {
    if (thing instanceof Wall) {
      if (this.walls.includes(thing)) throw new Error('this wall was already given to this world')
      const room = WALLS - (this.options.ground?.wall ? 1 : 0) - this.walls.length
      if (room < 1) {
        throw new RangeError(`a world has room for ${WALLS} walls, the ground among them`)
      }
      this.rowOf(thing.material)
      return
    }
    if (thing instanceof Mesh) {
      if (this.mesh) throw new Error('a world has one mesh that does not move, for now')
      this.rowOf(thing.material)
      return
    }
    const woven = isWoven(thing)
    if (thing instanceof Joint) {
      if (this.added.includes(thing) || this.prepared.has(thing)) {
        throw new Error('this thing was already given to this world')
      }
      if (thing.index >= 0) throw new Error('this joint is in another world')
      return
    }
    if (!(thing instanceof Body) && !(thing instanceof Particles) && !woven && !isCaged(thing)) {
      throw new TypeError(
        'a world holds bodies, joints, particles, ropes, cloths, soft bodies and walls: make them with new',
      )
    }
    if (woven && !this.options.particles) {
      throw new Error(
        'ropes, cloths and soft bodies of springs are particles: make the world with particles: { radius }',
      )
    }
    if (this.added.includes(thing) || this.prepared.has(thing)) {
      throw new Error('this thing was already given to this world')
    }
    if (thing instanceof Body) {
      if (thing.index >= 0) throw new Error('this body is in another world')
      // its hull or its compound, if it has one, has a place in this world from now
      if ('hull' in thing.shape) this.hullStart(thing.shape.hull)
      if ('compound' in thing.shape) this.hullStart(thing.shape.compound)
    }
    this.rowOf(thing.material)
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
      // The cells are as wide as the world's radius asks: a larger particle would reach past
      // those around its own, and not find what it touches. A hair more is a float's rounding.
      const most = grains.radius * 1.000001
      const large = thing.sizes?.find((r) => !(r <= most))
      if (large !== undefined) {
        throw new RangeError(
          `the radius of the world, ${grains.radius} m, is that of its largest particle: got one of ${large} m`,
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
    if (thing instanceof Mesh) {
      throw new Error('a mesh is given before init, and stays where it is')
    }
    // A joint can come at any moment, also one made just now: it needs no room kept for it.
    if (thing instanceof Joint) {
      if (!this.joints) {
        throw new Error(
          'this world was started with no joint: add or prepare one before init, so that it is ready for them',
        )
      }
      if (thing.index >= 0) throw new Error('this joint is in a world already')
      this.join(thing)
      return
    }
    const known = this.prepared.has(thing) || this.added.includes(thing)
    if (!known) {
      throw new Error('a thing that enters after init must be prepared before it, with prepare')
    }
    if (thing instanceof Body) {
      if (thing.index >= 0) throw new Error('this body is in a world already')
      thing.madeOf(this.rowOf(thing.material))
      thing.hullsOf((hull) => this.hullStart(hull, true))
      this.table.add(thing)
      return
    }
    if (isWoven(thing) || isCaged(thing)) {
      throw new Error('ropes, cloths and soft bodies are added before init, for now')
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

  /**
   * The row a material has in the table of pairs: the world's own, 0, for none; a new row for
   * one the world meets for the first time.
   *
   * @throws {RangeError} If the world has no row left.
   */
  private rowOf(material: Material | undefined): number {
    if (!material) return 0
    const row = this.materials.indexOf(material)
    if (row >= 0) return row
    if (!(material instanceof Material)) {
      throw new TypeError('a material is made with new Material')
    }
    if (this.materials.length >= MATERIALS) {
      throw new RangeError(`a world has room for ${MATERIALS} materials, its own among them`)
    }
    this.pairChanges++
    return this.materials.push(material) - 1
  }

  /** The walls as the shaders read them, the ground first: four numbers each, as three.js says a plane. */
  private planes(): [number, number, number, number][] {
    return this.everyWall().map((wall) => wall.plane())
  }

  /** The walls of the world, a level ground first: one with hills is no wall (decision 104). */
  private everyWall(): Wall[] {
    const level = this.options.ground?.wall
    return level ? [level, ...this.walls] : [...this.walls]
  }

  /** Passes over the springs in a substep: as `particles.set` said, or 4 with a cloth, 3 without. */
  private springRounds(): number {
    if (!Number.isNaN(this.solver.springRounds)) return this.solver.springRounds
    return this.added.some((thing) => thing instanceof Cloth) ? 4 : 3
  }

  /** Writes on the GPU how the soft bodies that hold their shape are solved. */
  private applySoft(): void {
    const passes = this.softPasses
    if (!passes) return
    const { solver } = this
    const pairs = pairTable(this.materials, this.mix, this.pairs)
    passes.setUnderRows(this.rowOf(this.options.ground?.material), this.rowOf(this.mesh?.material))
    passes.setSteps(this.softSteps)
    passes.setDrag(solver.drag)
    // rest, as for the particles (decision 064)
    passes.setStill(
      this.materials.map((_, row) => {
        const mu = pairs[(row * MATERIALS + row) * 4]
        return solver.rest ? Math.min(mu / Math.hypot(1, mu), REST_MOST) : 0
      }),
    )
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
    // Friction (decision 101): µ of the particles' own material for the rounds with one material
    // for all, and its row for a particle against a body (decision 102); the largest µ of any pair, and the material
    // of each wall, for the rounds that read a material for each particle.
    const pairs = pairTable(this.materials, this.mix, this.pairs)
    const own = this.rowOf(this.particles?.material)
    const wallRows = this.everyWall().map((wall) => this.rowOf(wall.material))
    // a ground with hills: its material, and µ between it and the particles' own
    // a mesh that does not move: the same two numbers
    const meshRow = this.rowOf(this.mesh?.material)
    passes.setMeshFriction(meshRow, pairs[(own * MATERIALS + meshRow) * 4])
    // a ground with hills: its material, and µ between it and the particles' own
    const groundRow = this.rowOf(this.options.ground?.material)
    passes.setGroundFriction(groundRow, pairs[(own * MATERIALS + groundRow) * 4])
    let most = 0
    for (let at = 0; at < pairs.length; at += 4) most = Math.max(most, pairs[at])
    solver.friction = this.particles?.material.friction ?? solver.friction
    passes.setFriction(solver.friction, most, own)
    passes.setWallFriction(
      wallRows,
      wallRows.map((row) => pairs[(own * MATERIALS + row) * 4]),
    )
    // The bounce off walls and bodies (decision 103): the largest of any pair, which 0 turns
    // off, and the strongest pull of the world's gravity, for the threshold against a body.
    let bounce = 0
    for (let at = 1; at < pairs.length; at += 4) bounce = Math.max(bounce, pairs[at])
    const { count, sources } = gravityTable(this.gravity)
    let pull = 0
    const fall = [0, 0, 0]
    for (let k = 0; k < count; k++) {
      const [x, y, z, strength, kind] = sources.subarray(k * 8, k * 8 + 5)
      pull += kind === 0 ? Math.hypot(x, y, z) : Math.abs(strength)
      if (kind === 0) {
        fall[0] += x
        fall[1] += y
        fall[2] += z
      }
    }
    passes.setBounce(bounce, pull, fall)
    passes.setDrag(solver.drag)
    passes.setSpringRounds(this.springRounds())
    // Rest (decision 064): the sine of the steepest slope that friction holds, 0.3 at most.
    // For each material from its own friction, where particles have a material each.
    const restOf = (mu: number) => (solver.rest ? Math.min(mu / Math.hypot(1, mu), REST_MOST) : 0)
    passes.setStill(
      restOf(solver.friction),
      0,
      this.materials.map((_, row) => restOf(pairs[(row * MATERIALS + row) * 4])),
    )
  }
}

/**
 * A mesh on the GPU: its head, its tree and its triangles as `mesh.texels()` gives them, four
 * numbers a texel, in rows of `MESH_WIDE` texels.
 */
function writeMesh(device: GPUDevice, mesh: Mesh): GPUTexture {
  const texels = mesh.texels()
  const rows = Math.ceil(texels.length / 4 / MESH_WIDE)
  const data = new Float32Array(rows * MESH_WIDE * 4)
  data.set(texels)
  const texture = device.createTexture({
    label: 'force-gpu mesh',
    size: [MESH_WIDE, rows],
    format: 'rgba32float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  })
  device.queue.writeTexture({ texture }, data, { bytesPerRow: MESH_WIDE * 16 }, [MESH_WIDE, rows])
  return texture
}

/**
 * The walls as the shaders of the particles read them: a normal and how far the plane is from the
 * center of the world along it, the constant of three.js turned around.
 */
function particleWalls(walls: readonly (readonly number[])[]): [number, number, number, number][] {
  return walls.map(([x, y, z, constant]) => [x, y, z, -constant])
}

/**
 * The hand of `world.grab` (decision 093): it holds what grab.wgsl drags, and writes where it is at
 * every substep of each run, moving toward its point a share of the way at each step, never faster
 * than a particle may go. The pull is for a step: shared out over the substeps, so that more of
 * them do not pull harder.
 */
class Hand implements Grip {
  readonly point: Vec3
  private at: [number, number, number]
  private target: Vec3

  constructor(
    private readonly device: GPUDevice,
    private readonly handPath: GPUBuffer,
    private readonly passes: { grab(held?: Float32Array): void },
    point: Vec3,
    private readonly pull: number,
    /** How far the hand may go in a substep, in meters. */
    private readonly most: () => number,
    /** Whether the hand was the world's until now: then its passes are still there. */
    private readonly gone: (hand: Hand) => boolean,
  ) {
    this.point = point
    this.at = [...point]
    this.target = point
  }

  moveTo(point: Vec3): void {
    this.target = point
  }

  release(): void {
    if (this.gone(this)) this.passes.grab()
  }

  /** Writes where the hand is at each substep of so many steps, for the passes to read. */
  path(steps: number, substeps: number): void {
    const count = Math.min(steps * substeps, HAND_ROOM)
    const data = new Float32Array(count * 4)
    const follow = 1 - (1 - HAND_FOLLOW) ** (1 / substeps)
    const pull = 1 - (1 - this.pull) ** (1 / substeps)
    const most = this.most()
    for (let k = 0; k < count; k++) {
      const to = [0, 1, 2].map((i) => this.target[i] - this.at[i])
      const far = Math.hypot(...to)
      if (far > 0) {
        const share = Math.min(follow, most / far)
        this.at = [
          this.at[0] + to[0] * share,
          this.at[1] + to[1] * share,
          this.at[2] + to[2] * share,
        ]
      }
      data.set([...this.at, pull], k * 4)
    }
    this.device.queue.writeBuffer(this.handPath, 0, data)
  }
}
