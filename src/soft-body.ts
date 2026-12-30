// A soft body of one's own: the particles and the springs that join them, as whoever uses the
// engine wants them (decision 089). A rope and a cloth are soft bodies laid out for the user; this one is
// laid out by the user, in any shape: a net with knots, a sack, a body from a 3D model. Each spring
// rests at the distance its two particles have at the start, so the body starts at rest in the
// shape it is given. The groups the GPU solves the springs in are the engine's to find.
//
// And a soft body that holds its shape by itself (decision 132): a jelly, a rubber ball, a toy
// from a 3D model. It is given as a shape, and it is no particles and no springs: a lattice of
// cubes covers it, as wide as the body wants them, each a piece of a rubber-like material with a
// stiffness in kilopascals, and things meet it on the surface it is drawn with (cage.ts,
// soft-passes.ts).

import { Body, type Quat, type Vec3 } from './bodies.js'
import { boundsOf, type Cage, cageOf, carriedBy, sideFor } from './cage.js'
import type { Material } from './material.js'
import type { Link } from './particle-passes.js'
import type { Woven } from './rope.js'
import type { PlacedCage } from './soft-passes.js'
import { SpringGroups } from './spring-groups.js'

/**
 * The shape of a soft body: a box by its whole sizes, as a rigid body's and a three.js
 * `BoxGeometry`, a ball by its radius, or a closed surface of triangles, as the `positions` and
 * the `indices` of a `Mesh`: the `position` attribute and the index of a three.js geometry. All in
 * meters, around the body's `position`.
 */
export type SoftShape =
  | { readonly box: Vec3 }
  | { readonly ball: number }
  | { readonly surface: { positions: ArrayLike<number>; indices?: ArrayLike<number> } }

export interface SoftBodyOptions {
  /**
   * What it is made of: how much it grips where it touches another thing (decision 101).
   * Default: the material of the world's particles, `world.particles.material`.
   */
  material?: Material
  /**
   * Four numbers for each particle, as `Particles` takes them: where it starts, in meters, and
   * 1 / its mass, 0 for one that is held. Or give a `shape`.
   */
  positions?: Float32Array
  /** Its shape, in place of `positions`: the body then holds it by itself, and is no particles. */
  shape?: SoftShape
  /**
   * How wide the cubes of the lattice of a `shape` are, in meters: how finely it bends, and what it
   * costs. It has nothing to do with the particles of the world, and nothing with where the body
   * is touched, which is its surface. Default: a quarter of its thinnest side, or a sixth of its
   * longest where that is less.
   */
  cell?: number
  /** Where the middle of the `shape` is, in meters. Default: the origin. */
  position?: Vec3
  /** How the `shape` is turned. Default: not turned. */
  turn?: Quat
  /** In kg/m³, for a `shape`: its mass is this times its volume. Default: 1000, as water. */
  density?: number
  /** The mass of the whole body of a `shape`, in kg, in place of a density. */
  mass?: number
  /** How fast the body of a `shape` goes at the start, in m/s. Default: at rest. */
  velocity?: Vec3
  /**
   * How fast the body of a `shape` turns at the start, in radians a second, around the direction
   * of the vector, about its `position`. Default: none.
   */
  spin?: Vec3
  /**
   * How stiff the material of a `shape` is, in kilopascals (its Young's modulus): 30 is a jelly
   * that sags a tenth of its height at 60 cm, 300 a firm gel, 2000 a soft rubber. A world solves a
   * material only up to a stiffness that grows with the square of the cells and of the steps: 2600
   * with cells of 10 cm, the density of water, 2 substeps and 3 `softSteps` in each. Beyond it a
   * body is as stiff as that, and `firmness` makes it firmer. Default: 100.
   */
  stiffness?: number
  /**
   * How much the body keeps its volume, 0 to 1: pressed from above, it bulges at the sides.
   * Default: 1.
   */
  volume?: number
  /**
   * How much the body is pulled back as a whole, 0 to 1: the part of the way, in a step, to
   * where it would be if it had only moved and turned. At 0 only its material holds it; at 1 it
   * keeps its shape whatever touches it. Default: 0.
   */
  firmness?: number
  /**
   * The springs: two particle numbers for each, one pair after the other, as the index of a
   * three.js `LineSegments`. Each rests at the distance between its two particles at the start.
   */
  springs?: ArrayLike<number>
  /** How much a spring gives, in millimeters per newton: 0 is a rod. Default: 0. */
  give?: number
  /**
   * How fast a spring's own swing dies, a damping ratio: 0 never, 1 with no bounce. Default: 0.
   * For a body that holds its shape, how fast its wobble dies, 0 to 1: how much of a change of its
   * deformation is taken back in a step, which slows the wobble and not the flight. Default: 0.5.
   */
  damping?: number
}

/** What one spring may have of its own. */
export interface SpringOptions {
  /** Its length at rest, in meters. Default: the distance between its particles at the start. */
  rest?: number
  /** How much it gives, in millimeters per newton. Default: the body's. */
  give?: number
  /** How fast its own swing dies. Default: the body's. */
  damping?: number
}

/** A soft body, as it is given: particles joined by springs, or a shape that holds itself. */
export class SoftBody {
  private readonly positions: Float32Array
  /** The shape of a body that holds it by itself; nothing for one of particles and springs. */
  readonly shape: SoftShape | undefined
  /** How wide the cubes of its lattice are, in meters; 0 for a body of particles. */
  readonly cell: number
  private readonly placing?: Omit<PlacedCage, 'cage' | 'mass' | 'held' | 'carried' | 'row'> & {
    mass?: number
    density: number
  }
  private cage?: Cage
  private readonly springs: { a: number; b: number; options: SpringOptions }[] = []
  private readonly held = new Set<number>()
  /** And those that go with a rigid body. */
  private readonly carried = new Map<Body, Set<number>>()
  /**
   * What it is made of, as it was made. With nothing, a body of particles is of the material of the
   * world's particles, and one with a shape of the world's own.
   */
  readonly material: Material | undefined
  private readonly give: number
  private readonly damping: number
  /**
   * Once the world has started: the name of its first particle, or for a body with a shape its
   * first node in `world.softBuffer`; -1 before.
   */
  first = -1

  /** @throws {RangeError} If a position, a spring or a number cannot be. */
  constructor(options: SoftBodyOptions) {
    const { springs = [], give = 0, damping = 0 } = options
    const { shape, stiffness = 100, volume = 1, firmness = 0, density = 1000 } = options
    if ((shape === undefined) === (options.positions === undefined)) {
      throw new RangeError('a soft body is given its `positions` or a `shape`, one of the two')
    }
    if (shape) {
      const sizes =
        'box' in shape
          ? [...shape.box]
          : 'ball' in shape
            ? [shape.ball]
            : [shape.surface.positions.length]
      if (sizes.some((size) => !(size > 0 && Number.isFinite(size)))) {
        throw new RangeError('the sizes of the shape of a soft body must be more than 0')
      }
      if ('surface' in shape && shape.surface.positions.length % 3 !== 0) {
        throw new RangeError('the surface of a soft body has three numbers for each point')
      }
      if (options.mass !== undefined && !(options.mass > 0 && Number.isFinite(options.mass))) {
        throw new RangeError(`the mass of a soft body must be more than 0 kg, got ${options.mass}`)
      }
      const turn = options.turn ?? [0, 0, 0, 1]
      const long = Math.hypot(...turn)
      if (!(long > 0 && Number.isFinite(long))) {
        throw new RangeError('the turn of a soft body is a quaternion longer than 0')
      }
      if (!(stiffness > 0 && Number.isFinite(stiffness))) {
        throw new RangeError(`the stiffness of a soft body is more than 0 kPa, got ${stiffness}`)
      }
      if (!(density > 0 && Number.isFinite(density))) {
        throw new RangeError(`the density of a soft body must be more than 0, got ${density}`)
      }
      if (!(volume >= 0 && volume <= 1) || !(firmness >= 0 && firmness <= 1)) {
        throw new RangeError('the volume and the firmness of a soft body are from 0 to 1')
      }
      const wobble = options.damping ?? 0.5
      if (!(wobble >= 0 && wobble <= 1)) {
        throw new RangeError('the damping of a soft body that holds its shape is from 0 to 1')
      }
      // a surface is copied, as positions are: changing the arrays afterwards changes nothing
      this.shape =
        'surface' in shape
          ? {
              surface: {
                positions: Float32Array.from(shape.surface.positions),
                indices: shape.surface.indices && Uint32Array.from(shape.surface.indices),
              },
            }
          : shape
      if (!(Math.min(...boundsOf(this.shape).half) > 0)) {
        throw new RangeError('the shape of a soft body has no thickness along one of its sides')
      }
      this.cell = options.cell ?? sideFor(this.shape)
      if (!(this.cell > 0 && Number.isFinite(this.cell))) {
        throw new RangeError(`the cell of a soft body must be more than 0 m, got ${options.cell}`)
      }
      this.placing = {
        position: options.position ?? [0, 0, 0],
        turn: turn.map((v) => v / long) as unknown as Quat,
        mass: options.mass,
        density,
        velocity: options.velocity ?? [0, 0, 0],
        spin: options.spin ?? [0, 0, 0],
        stiffness,
        volume,
        firmness,
        damping: Math.min(wobble, 0.98),
      }
    } else this.cell = 0
    const positions = options.positions ?? new Float32Array(0)
    if (!shape && (positions.length === 0 || positions.length % 4 !== 0)) {
      throw new RangeError(
        'a soft body has four numbers for each particle, and one particle at least',
      )
    }
    for (let i = 0; i < positions.length; i++) {
      if (!Number.isFinite(positions[i]) || (i % 4 === 3 && positions[i] < 0)) {
        throw new RangeError(`position ${i >> 2} of a soft body is not a number, or 1 / mass < 0`)
      }
    }
    if (!(give >= 0) || !(damping >= 0)) {
      throw new RangeError('the give and the damping of a soft body must be 0 or more')
    }
    if (springs.length % 2 !== 0) throw new RangeError('springs come in pairs of particle numbers')
    this.positions = Float32Array.from(positions)
    this.give = give
    this.material = options.material
    this.damping = damping
    for (let k = 0; k < springs.length; k += 2) this.spring(springs[k], springs[k + 1])
  }

  /** How many particles it has; for a body with a shape, how many nodes its lattice has. */
  get count(): number {
    return this.shape ? this.lattice().shares.length : this.positions.length / 4
  }

  /** The cage of a body with a shape, made the first time it is asked for. */
  private lattice(): Cage {
    if (!this.shape) throw new Error('only a soft body given as a shape has a lattice')
    this.cage ??= cageOf(this.shape, this.cell)
    return this.cage
  }

  /** Adds a spring between particles `a` and `b`, with its own values if given. */
  spring(a: number, b: number, options: SpringOptions = {}): this {
    if (this.shape) throw new Error('a soft body given as a shape takes no springs of its own')
    for (const k of [a, b]) {
      if (!(Number.isInteger(k) && k >= 0 && k < this.count)) {
        throw new RangeError(`no particle ${k} in a soft body of ${this.count}`)
      }
    }
    if (a === b) throw new RangeError('a spring joins two particles, not one')
    const { rest, give, damping } = options
    if (
      (rest !== undefined && !(rest > 0)) ||
      (give !== undefined && !(give >= 0)) ||
      (damping !== undefined && !(damping >= 0))
    ) {
      throw new RangeError(
        'the rest length of a spring is more than 0, its give and damping 0 or more',
      )
    }
    this.springs.push({ a, b, options })
    return this
  }

  /**
   * Holds a part of the body where it starts, as if its mass had no end: the foot of a mushroom, the
   * end of a branch. For a body of particles, by their numbers. For one with a `shape`, by a
   * function that is asked, for each node of its lattice, whether it is held: `x`, `y` and `z` are
   * in meters, as the shape is given: around the origin, not moved and not turned. The nodes are a
   * `cell` apart, the outermost up to a cell outside the shape.
   *
   * With `by`, a rigid body, that part goes with the body in place of staying where it starts: an
   * antenna on a car, a crate that hangs from a jelly. The body feels its weight and its pull, and
   * the mass of the nodes it holds counts as its own. The two are held as they stand when the world
   * starts, and what is in the body then, or within a `cell` of it, does not meet it. The body must
   * be in the same world, and stays in it. Call it again for another part, or another body: of a
   * node said twice, the last word is kept.
   *
   * @throws {RangeError} If there is no such particle, or no node where the function says.
   * @throws {TypeError} If it is given a number for a body with a `shape`, or `by` is not a `Body`.
   */
  pin(...particles: number[]): this
  pin(held: (x: number, y: number, z: number) => boolean, by?: Body): this
  pin(...what: number[] | [(x: number, y: number, z: number) => boolean, Body?]): this {
    const [held, by] = what
    if (this.shape) {
      if (typeof held !== 'function') {
        throw new TypeError('a soft body given as a shape is held by a function of x, y and z')
      }
      if (by !== undefined && !(by instanceof Body)) {
        throw new TypeError('a soft body is held by the world, or by a rigid body')
      }
      const { nodes } = this.lattice()
      const list = by ? (this.carried.get(by) ?? new Set<number>()) : this.held
      let found = false
      for (let k = 0; k < nodes.length / 3; k++) {
        if (!held(nodes[k * 3], nodes[k * 3 + 1], nodes[k * 3 + 2])) continue
        // a node is held by one thing: the last that was said
        this.held.delete(k)
        for (const others of this.carried.values()) others.delete(k)
        list.add(k)
        found = true
      }
      if (!found) {
        throw new RangeError(
          `no node of the soft body is where it is to be held: they are ${this.cell} m apart`,
        )
      }
      if (by) this.carried.set(by, list)
      return this
    }
    for (const k of what) {
      if (typeof k !== 'number' || !(Number.isInteger(k) && k >= 0 && k < this.count)) {
        throw new RangeError(`no particle ${k} in a soft body of ${this.count}`)
      }
      this.held.add(k)
    }
    return this
  }

  /**
   * What the world makes of a body with a shape when it starts.
   *
   * @internal
   */
  placed(): Omit<PlacedCage, 'row' | 'carried'> {
    const cage = this.lattice()
    if (!this.placing) throw new Error('only a soft body given as a shape is placed')
    const { mass, density, ...rest } = this.placing
    return { ...rest, cage, mass: mass ?? density * cage.volume, held: this.held }
  }

  /**
   * The rigid bodies that hold a part of it, the nodes each holds, and how heavy those are, in kg.
   *
   * @internal
   */
  holders(): { by: Body; nodes: ReadonlySet<number>; mass: number }[] {
    if (this.carried.size === 0) return []
    const { cage, mass } = this.placed()
    return [...this.carried]
      .filter(([, nodes]) => nodes.size > 0)
      .map(([by, nodes]) => ({
        by,
        nodes,
        mass: [...nodes].reduce((sum, k) => sum + mass * cage.shares[k], 0),
      }))
  }

  /**
   * Where the world keeps the nodes of a body with a shape.
   *
   * @internal
   */
  start(first: number): void {
    this.first = first
  }

  /**
   * Ties the points of a mesh to a body with a shape, so that a renderer can draw the mesh bent as
   * the body is. `points` has three numbers for each point, in meters, as the `shape` is given:
   * around the origin, not moved and not turned. For a `surface` they are its `positions`. For
   * each point it gives four nodes, as places in `world.softBuffer`, and four weights that add up
   * to 1. The point is then drawn at Σ weight × node; its normal n at rest goes to Σ weight ×
   * (x × n.x + y × n.y + z × n.z), with x, y and z the cross products of the node's columns, two
   * at a time.
   *
   * @throws {Error} If the world has not started, or the body has no shape.
   */
  skin(points: ArrayLike<number>): { nodes: Uint32Array; weights: Float32Array } {
    if (!this.shape || this.first < 0) {
      throw new Error('a soft body has a skin once its world has started, if it has a shape')
    }
    const cage = this.lattice()
    const count = Math.floor(points.length / 3)
    const nodes = new Uint32Array(count * 4)
    const weights = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      const at = carriedBy(cage, [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]])
      for (let k = 0; k < 4; k++) {
        nodes[i * 4 + k] = this.first + at.nodes[k]
        weights[i * 4 + k] = at.weights[k]
      }
    }
    return { nodes, weights }
  }

  /**
   * Its particles and springs, for the world when it starts. The radius is not needed: the
   * particles are where they were given.
   *
   * @internal
   */
  weave(_radius: number): Woven {
    const positions = Float32Array.from(this.positions)
    for (const k of this.held) positions[k * 4 + 3] = 0
    const groups = new SpringGroups()
    const links: Link[] = this.springs.map(({ a, b, options }) => {
      const far = Math.hypot(
        positions[a * 4] - positions[b * 4],
        positions[a * 4 + 1] - positions[b * 4 + 1],
        positions[a * 4 + 2] - positions[b * 4 + 2],
      )
      const rest = options.rest ?? far
      if (!(rest > 0)) {
        throw new RangeError(
          `particles ${a} and ${b} of a soft body start in one place: give their spring a rest`,
        )
      }
      return [
        a,
        b,
        groups.take(a, b),
        rest,
        false,
        (options.give ?? this.give) / 1000,
        options.damping ?? this.damping,
      ]
    })
    return { positions, links }
  }
}
