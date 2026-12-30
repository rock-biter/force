// A body made of several parts (decisions 091 and 118): a chair as a seat, a back and four legs.
// One rigid body, with one mass and one way of turning, that meets things with the shape of each
// of its parts. Made once from its parts, on the CPU, and shared by the bodies that have it, as a
// hull is. Pure arithmetic, no GPU.
//
// A body is where its center of mass is, turned along the axes it is simplest to turn about: so
// a compound works those out from its parts, and keeps each part as placed from there.

import type { BodyShape, Quat, Vec3 } from './bodies.js'
import { type Hull, quaternionOf, simplest } from './hull.js'

/** The most parts a compound has. */
export const COMPOUND_PARTS = 16

/** The shape of a part: any shape of a body but another compound. */
export type PartShape = Exclude<BodyShape, { readonly compound: Compound }>

export interface CompoundPart {
  shape: PartShape
  /** Where the part's center is among the parts, in meters. Default: the origin. */
  position?: Vec3
  /** How the part is turned, a quaternion. Default: not turned. */
  turn?: Quat
  /**
   * How dense the part is against the others: a head of iron on a handle of wood is 7800 and
   * 600. Only the ratios count, since the body says its own density or its mass. Default: 1000.
   */
  density?: number
}

/** A part as the compound keeps it: placed from the center of mass, along the compound's axes. */
export interface PlacedPart {
  readonly shape: PartShape
  readonly position: Vec3
  readonly turn: Quat
}

type V = [number, number, number]
type Q = [number, number, number, number]

export const rotate = (q: Quat, v: Vec3): V => {
  const [x, y, z, w] = q
  const cx = y * v[2] - z * v[1]
  const cy = z * v[0] - x * v[2]
  const cz = x * v[1] - y * v[0]
  return [
    v[0] + 2 * (w * cx + y * cz - z * cy),
    v[1] + 2 * (w * cy + z * cx - x * cz),
    v[2] + 2 * (w * cz + x * cy - y * cx),
  ]
}
const multiply = (a: Quat, b: Quat): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]

/** A part alone: its volume, its moments about its own axes for 1 kg, and the points that bound it. */
function measurePart(shape: PartShape): { volume: number; moments: V; half: V; code: number } {
  if ('ball' in shape) {
    const r = shape.ball
    if (!(r > 0 && Number.isFinite(r)))
      throw new RangeError(`the radius of a ball must be more than 0 meters, got ${r}`)
    const m = 0.4 * r * r
    return { volume: (4 / 3) * Math.PI * r ** 3, moments: [m, m, m], half: [r, r, r], code: 1 }
  }
  if ('capsule' in shape) {
    const [r, length] = shape.capsule
    if (!(r > 0 && length >= 0 && Number.isFinite(r + length))) {
      throw new RangeError(
        `a capsule has a radius of more than 0 meters and a length of 0 or more, got ${shape.capsule}`,
      )
    }
    // a cylinder and two half balls, each with its share of the mass: as capsuleMoments in bodies.wgsl
    const cylinder = Math.PI * r * r * length
    const ends = (4 / 3) * Math.PI * r ** 3
    const ofCylinder = cylinder / (cylinder + ends)
    const ofEnds = 1 - ofCylinder
    const along = (ofCylinder * r * r) / 2 + ofEnds * 0.4 * r * r
    const across =
      ofCylinder * ((length * length) / 12 + (r * r) / 4) +
      ofEnds * (0.4 * r * r + (length * length) / 4 + 0.375 * length * r)
    return {
      volume: cylinder + ends,
      moments: [across, along, across],
      half: [r, length / 2 + r, r],
      code: 2,
    }
  }
  if ('hull' in shape) {
    const hull: Hull = shape.hull
    return {
      volume: hull.volume,
      moments: [...hull.moments] as V,
      half: [...hull.half] as V,
      code: 3,
    }
  }
  const [x, y, z] = shape.box
  if (!(x > 0 && y > 0 && z > 0 && Number.isFinite(x + y + z))) {
    throw new RangeError(`the sizes of a box must be more than 0 meters, got ${shape.box}`)
  }
  return {
    volume: x * y * z,
    moments: [(y * y + z * z) / 12, (x * x + z * z) / 12, (x * x + y * y) / 12],
    half: [x / 2, y / 2, z / 2],
    code: 0,
  }
}

/** The points that bound a part, as the part sees them: the corners of the box around it, or a hull's vertices. */
function boundOf(shape: PartShape, half: V): V[] {
  if ('hull' in shape) {
    const points: V[] = []
    for (let v = 0; v < shape.hull.count; v++) {
      points.push([
        shape.hull.positions[v * 3],
        shape.hull.positions[v * 3 + 1],
        shape.hull.positions[v * 3 + 2],
      ])
    }
    return points
  }
  return [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [
    k & 1 ? half[0] : -half[0],
    k & 2 ? half[1] : -half[1],
    k & 4 ? half[2] : -half[2],
  ])
}

/**
 * A body made of several parts (decision 118): boxes, balls, capsules and hulls, 16 at most, each
 * placed as a mesh is placed in a three.js `Group`. Made once and given to as many bodies as one
 * likes, as `shape: { compound }`.
 *
 * A body is where its center of mass is, so the compound keeps its parts as placed from there:
 * `parts` says where each is, to draw them, and `center` and `turn` say where that frame is
 * among the parts as they were given. A body made at `position: compound.center, turn:
 * compound.turn` lies exactly where the parts were placed.
 */
export class Compound {
  /** The parts, each placed from the center of mass along the compound's own axes. */
  readonly parts: readonly PlacedPart[]
  /** Where the center of mass is, among the parts as they were given. */
  readonly center: Vec3
  /** How the compound's own axes are turned from those the parts were given along. */
  readonly turn: Quat
  /**
   * Its volume as a body's density counts it, in m³: each part's volume times its density over
   * 1000. A body of density 1000 weighs 1000 times this.
   *
   * @internal
   */
  readonly volume: number
  /**
   * How far it reaches from its center along each of its axes: half the sizes of a box around it.
   *
   * @internal
   */
  readonly half: Vec3
  /**
   * Its moments of inertia around its three axes, for a mass of 1 kg.
   *
   * @internal
   */
  readonly moments: Vec3
  /** The middle and the half sizes of the box that holds it tightly, along its axes. */
  private readonly tight: { middle: V; half: V }

  /**
   * @throws {RangeError} For no part or more than 16, or a part whose sizes or density cannot be.
   * @throws {TypeError} For a part that is itself a compound.
   */
  constructor(parts: readonly CompoundPart[]) {
    if (parts.length < 1 || parts.length > COMPOUND_PARTS) {
      throw new RangeError(`a compound has from 1 to ${COMPOUND_PARTS} parts, got ${parts.length}`)
    }
    const measured = parts.map((part) => {
      if ('compound' in (part.shape as BodyShape)) {
        throw new TypeError('a part of a compound cannot be a compound: give its parts instead')
      }
      const density = part.density ?? 1000
      if (!(density > 0 && Number.isFinite(density))) {
        throw new RangeError(`the density of a part must be more than 0, got ${density}`)
      }
      const turn = part.turn ?? [0, 0, 0, 1]
      const length = Math.hypot(...turn)
      if (!(length > 0)) throw new RangeError('a turn of length 0 says no direction')
      const one = measurePart(part.shape)
      return {
        ...one,
        shape: part.shape,
        weight: (density / 1000) * one.volume,
        position: [...(part.position ?? [0, 0, 0])] as V,
        turn: turn.map((v) => v / length) as Q,
      }
    })
    // the weights add, and the center is where they balance
    const total = measured.reduce((sum, part) => sum + part.weight, 0)
    const center: V = [0, 0, 0]
    for (const part of measured) {
      for (let k = 0; k < 3; k++) center[k] += (part.weight * part.position[k]) / total
    }
    // How hard it is to turn, for 1 kg: each part's own, turned as the part is, and more for a
    // part that is far from the center, its share of the mass times that distance squared.
    const table = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]
    for (const part of measured) {
      const share = part.weight / total
      const axes = [
        rotate(part.turn, [1, 0, 0]),
        rotate(part.turn, [0, 1, 0]),
        rotate(part.turn, [0, 0, 1]),
      ]
      const d: V = [
        part.position[0] - center[0],
        part.position[1] - center[1],
        part.position[2] - center[2],
      ]
      const far = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          let own = 0
          for (let k = 0; k < 3; k++) own += axes[k][i] * part.moments[k] * axes[k][j]
          table[i][j] += share * (own + (i === j ? far : 0) - d[i] * d[j])
        }
      }
    }
    const { axes, along } = simplest(table)
    const one: V = [axes[0][0], axes[1][0], axes[2][0]]
    const two: V = [axes[0][1], axes[1][1], axes[2][1]]
    const three: V = [
      one[1] * two[2] - one[2] * two[1],
      one[2] * two[0] - one[0] * two[2],
      one[0] * two[1] - one[1] * two[0],
    ]
    for (let k = 0; k < 3; k++) axes[k][2] = three[k]
    const turn = quaternionOf(axes)
    const back: Q = [-turn[0], -turn[1], -turn[2], turn[3]]
    this.center = center
    this.turn = turn
    this.volume = total
    this.moments = along
    // each part from the center of mass, along the compound's axes
    const placed = measured.map((part) => ({
      shape: part.shape,
      position: rotate(back, [
        part.position[0] - center[0],
        part.position[1] - center[1],
        part.position[2] - center[2],
      ]),
      turn: multiply(back, part.turn),
      half: part.half,
    }))
    this.parts = placed.map(({ shape, position, turn: turned }) => ({
      shape,
      position,
      turn: turned,
    }))
    const low: V = [Infinity, Infinity, Infinity]
    const high: V = [-Infinity, -Infinity, -Infinity]
    for (const part of placed) {
      for (const point of boundOf(part.shape, part.half)) {
        const at = rotate(part.turn, point)
        for (let k = 0; k < 3; k++) {
          low[k] = Math.min(low[k], part.position[k] + at[k])
          high[k] = Math.max(high[k], part.position[k] + at[k])
        }
      }
    }
    this.half = [0, 1, 2].map((k) =>
      Math.max(Math.abs(low[k]), Math.abs(high[k])),
    ) as unknown as Vec3
    this.tight = {
      middle: [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2],
      half: [(high[0] - low[0]) / 2, (high[1] - low[1]) / 2, (high[2] - low[2]) / 2],
    }
  }

  /**
   * The compound as the GPU holds it, four numbers a texel, in the texture of the hulls: how
   * many parts; its moments for 1 kg; the middle and the half sizes of the box that holds it
   * tightly; then three texels a part: where it is and its shape, how it is turned, its half
   * sizes. The shape of a part that is a hull is 3 plus the texel where that hull starts, which
   * `hullStart` gives.
   *
   * @internal
   */
  texels(hullStart: (hull: Hull) => number): Float32Array {
    const data = new Float32Array((4 + this.parts.length * 3) * 4)
    data[0] = this.parts.length
    data.set(this.moments, 4)
    data.set(this.tight.middle, 8)
    data.set(this.tight.half, 12)
    this.parts.forEach((part, k) => {
      const { half, code } = measurePart(part.shape)
      const at = (4 + k * 3) * 4
      data.set(part.position, at)
      data[at + 3] = 'hull' in part.shape ? 3 + hullStart(part.shape.hull) : code
      data.set(part.turn, at + 4)
      data.set(half, at + 8)
    })
    return data
  }
}
