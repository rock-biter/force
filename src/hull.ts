// A convex hull, the shape a film takes when stretched around a set of points (decision 114): made
// once from the points, on the CPU, and shared by the bodies that have it. Pure arithmetic, no
// GPU. From the points it works out the three lists a contact needs, vertices, faces and edges,
// then its volume, its center of mass and the axes its inertia is simplest along, and writes
// the vertices from there.
//
// The hull grows from a first tetrahedron, a point at a time, the farthest first: the method
// known as Quickhull (Barber, Dobkin and Huhdanpaa). Studied in three-avbd's hull.ts, and written
// here in our own way.

import type { Quat, Vec3 } from './bodies.js'

/** The most vertices a hull keeps (decision 114): a cylinder of 16 sides has exactly these. */
export const HULL_VERTICES = 32
/** How many texels wide the texture of the hulls is on the GPU: as in bodies.wgsl. */
export const HULL_WIDE = 256

export interface HullOptions {
  /**
   * The most vertices it keeps, from 4 to 32: a shape with more is made simpler, by keeping the
   * vertices that lie farthest from one another. Default: 32.
   */
  vertices?: number
}

/** A flat face of a hull: its plane, and its corners in order, counterclockwise seen from outside. */
export interface HullFace {
  /** The normal, of length 1, that looks out, and how far the face is from the center along it. */
  readonly plane: readonly [x: number, y: number, z: number, distance: number]
  /** Its corners, as numbers of vertices. */
  readonly vertices: readonly number[]
}

/** An edge of a hull: its two ends, as numbers of vertices, and the two faces that meet at it. */
export type HullEdge = readonly [from: number, to: number, left: number, right: number]

type V = [number, number, number]

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const lengthOf = (a: V) => Math.hypot(a[0], a[1], a[2])

/** A triangle of the hull while it grows. */
interface Triangle {
  corners: [number, number, number]
  normal: V // looks out, length 1
  distance: number // of its plane from the origin, along the normal
  outside: number[] // the points still over it
  gone: boolean
}

/** The points as triples, whether given flat, as a three.js attribute holds them, or as triples. */
function triples(points: ArrayLike<number> | ArrayLike<Vec3>): V[] {
  const list: V[] = []
  if (points.length > 0 && typeof points[0] === 'number') {
    const flat = points as ArrayLike<number>
    if (flat.length % 3 !== 0) {
      throw new RangeError(`points given flat are three numbers each, got ${flat.length} numbers`)
    }
    for (let i = 0; i < flat.length; i += 3) list.push([flat[i], flat[i + 1], flat[i + 2]])
  } else {
    const each = points as ArrayLike<Vec3>
    for (let i = 0; i < each.length; i++) list.push([each[i][0], each[i][1], each[i][2]])
  }
  for (const p of list) {
    if (!Number.isFinite(p[0] + p[1] + p[2])) {
      throw new RangeError(`a point of a hull must be three numbers, got ${p}`)
    }
  }
  return list
}

/** How wide the points are: the diagonal of the box around them. */
function extentOf(points: V[]): number {
  const low: V = [Infinity, Infinity, Infinity]
  const high: V = [-Infinity, -Infinity, -Infinity]
  for (const p of points) {
    for (let k = 0; k < 3; k++) {
      low[k] = Math.min(low[k], p[k])
      high[k] = Math.max(high[k], p[k])
    }
  }
  return lengthOf(sub(high, low))
}

/**
 * The triangles of the hull of the points, each with its corners counterclockwise seen from
 * outside. A point nearer than `slack` to the hull so far is taken to be on it, and left out.
 */
function wrap(points: V[], slack: number): [number, number, number][] {
  const flat = new RangeError('the points of a hull must not all lie on one plane')
  if (points.length < 4) throw new RangeError(`a hull needs 4 points or more, got ${points.length}`)
  // The first tetrahedron: the two points farthest apart along x, the one farthest from the
  // line between them, the one farthest from the plane of the three.
  let a = 0
  let b = 0
  for (let i = 0; i < points.length; i++) {
    if (points[i][0] < points[a][0]) a = i
    if (points[i][0] > points[b][0]) b = i
  }
  if (a === b) {
    // all at one x: the two farthest from the first point, whatever the direction
    for (let i = 0; i < points.length; i++) {
      if (lengthOf(sub(points[i], points[a])) > lengthOf(sub(points[b], points[a]))) b = i
    }
  }
  const line = sub(points[b], points[a])
  if (lengthOf(line) <= slack) throw flat
  let c = -1
  let far = slack * lengthOf(line)
  for (let i = 0; i < points.length; i++) {
    const off = lengthOf(cross(line, sub(points[i], points[a])))
    if (off > far) {
      far = off
      c = i
    }
  }
  if (c < 0) throw flat
  const up = cross(line, sub(points[c], points[a]))
  const scale = lengthOf(up)
  let d = -1
  far = slack
  for (let i = 0; i < points.length; i++) {
    const off = Math.abs(dot(up, sub(points[i], points[a]))) / scale
    if (off > far) {
      far = off
      d = i
    }
  }
  if (d < 0) throw flat

  const triangles: Triangle[] = []
  // which triangle has the edge that goes from one point to another, in that order
  const count = points.length
  const sideOf = new Map<number, Triangle>()
  const add = (i: number, j: number, k: number): Triangle => {
    const raw = cross(sub(points[j], points[i]), sub(points[k], points[i]))
    const size = lengthOf(raw)
    const normal: V = [raw[0] / size, raw[1] / size, raw[2] / size]
    const triangle: Triangle = {
      corners: [i, j, k],
      normal,
      distance: dot(normal, points[i]),
      outside: [],
      gone: false,
    }
    triangles.push(triangle)
    sideOf.set(i * count + j, triangle)
    sideOf.set(j * count + k, triangle)
    sideOf.set(k * count + i, triangle)
    return triangle
  }
  const over = (triangle: Triangle, p: number) =>
    dot(triangle.normal, points[p]) - triangle.distance
  // the four faces, each looking away from the corner it does not have
  const above = dot(up, sub(points[d], points[a])) > 0
  const first = above
    ? [add(a, c, b), add(a, b, d), add(b, c, d), add(c, a, d)]
    : [add(a, b, c), add(b, a, d), add(c, b, d), add(a, c, d)]
  /** Gives a point to the triangle it is highest over, of those given, and says which took it. */
  const give = (p: number, among: Triangle[]): Triangle | undefined => {
    let best: Triangle | undefined
    let most = slack
    for (const triangle of among) {
      const height = over(triangle, p)
      if (height > most) {
        most = height
        best = triangle
      }
    }
    best?.outside.push(p)
    return best
  }
  for (let p = 0; p < count; p++) {
    if (p !== a && p !== b && p !== c && p !== d) give(p, first)
  }

  const waiting = [...first]
  while (waiting.length > 0) {
    const start = waiting.pop() as Triangle
    if (start.gone || start.outside.length === 0) continue
    // the point farthest over this triangle joins the hull
    let apex = start.outside[0]
    for (const p of start.outside) {
      if (over(start, p) > over(start, apex)) apex = p
    }
    // The triangles the point sees, or lies on the plane of: they go. Found from this one,
    // neighbour by neighbour. One on whose plane it lies goes too, so that no new triangle is
    // a sliver along an edge.
    const seen = new Set<Triangle>([start])
    const open = [start]
    while (open.length > 0) {
      const { corners } = open.pop() as Triangle
      for (let k = 0; k < 3; k++) {
        const next = sideOf.get(corners[(k + 1) % 3] * count + corners[k])
        if (next && !seen.has(next) && over(next, apex) > -slack) {
          seen.add(next)
          open.push(next)
        }
      }
    }
    // the rim of what goes: the edges with a triangle that stays on their other side
    const rim: [number, number][] = []
    const orphans: number[] = []
    for (const triangle of seen) {
      const { corners } = triangle
      for (let k = 0; k < 3; k++) {
        const from = corners[k]
        const to = corners[(k + 1) % 3]
        const other = sideOf.get(to * count + from)
        if (other && !seen.has(other)) rim.push([from, to])
      }
      for (const p of triangle.outside) {
        if (p !== apex) orphans.push(p)
      }
    }
    for (const triangle of seen) {
      triangle.gone = true
      triangle.outside = []
      const { corners } = triangle
      for (let k = 0; k < 3; k++) sideOf.delete(corners[k] * count + corners[(k + 1) % 3])
    }
    // a new triangle from each edge of the rim to the point
    const fresh = rim.map(([from, to]) => add(from, to, apex))
    // The points that were over what went: each to a new triangle it is over, or to any other
    // it is still over, or it is inside now.
    for (const p of orphans) {
      if (give(p, fresh)) continue
      const taker = give(
        p,
        triangles.filter((triangle) => !triangle.gone),
      )
      if (taker) waiting.push(taker)
    }
    waiting.push(...fresh)
  }
  return triangles.filter((triangle) => !triangle.gone).map((triangle) => triangle.corners)
}

/**
 * The flat faces of a hull given as triangles: triangles on one plane are one face, whose corners
 * are the rim of the group. A corner where fewer than three faces meet is in the middle of a
 * straight edge, and is left out.
 */
function facesOf(points: V[], triangles: [number, number, number][], slack: number): number[][] {
  const count = points.length
  const sideOf = new Map<number, number>()
  triangles.forEach(([i, j, k], t) => {
    sideOf.set(i * count + j, t)
    sideOf.set(j * count + k, t)
    sideOf.set(k * count + i, t)
  })
  const planeOf = (t: number): { normal: V; distance: number } => {
    const [i, j, k] = triangles[t]
    const raw = cross(sub(points[j], points[i]), sub(points[k], points[i]))
    const size = lengthOf(raw)
    const normal: V = [raw[0] / size, raw[1] / size, raw[2] / size]
    return { normal, distance: dot(normal, points[i]) }
  }
  const group = new Int32Array(triangles.length).fill(-1)
  const loops: number[][] = []
  for (let seed = 0; seed < triangles.length; seed++) {
    if (group[seed] >= 0) continue
    const g = loops.length
    // from a triangle, every neighbour that lies on its plane and looks the same way
    const { normal, distance } = planeOf(seed)
    group[seed] = g
    const members = [seed]
    for (let m = 0; m < members.length; m++) {
      const corners = triangles[members[m]]
      for (let k = 0; k < 3; k++) {
        const next = sideOf.get(corners[(k + 1) % 3] * count + corners[k])
        if (next === undefined || group[next] >= 0) continue
        const flat = triangles[next].every(
          (p) => Math.abs(dot(normal, points[p]) - distance) <= slack,
        )
        if (flat && dot(planeOf(next).normal, normal) > 0) {
          group[next] = g
          members.push(next)
        }
      }
    }
    // the rim of the group, edge after edge
    const after = new Map<number, number>()
    for (const t of members) {
      const corners = triangles[t]
      for (let k = 0; k < 3; k++) {
        const from = corners[k]
        const to = corners[(k + 1) % 3]
        if (group[sideOf.get(to * count + from) ?? -1] !== g) after.set(from, to)
      }
    }
    const begin = after.keys().next().value as number
    const loop = [begin]
    for (let at = after.get(begin); at !== undefined && at !== begin; at = after.get(at)) {
      loop.push(at)
      if (loop.length > after.size) break
    }
    if (loop.length !== after.size) {
      // a rim that does not close in one round: keep the triangles as they are
      for (const t of members) loops.push([...triangles[t]])
      continue
    }
    loops.push(loop)
  }
  const meet = new Map<number, number>()
  for (const loop of loops) {
    for (const p of loop) meet.set(p, (meet.get(p) ?? 0) + 1)
  }
  return loops.map((loop) => loop.filter((p) => (meet.get(p) ?? 0) >= 3))
}

/**
 * The axes a symmetric 3 × 3 table of numbers is simplest along, as the columns of a rotation,
 * and its three numbers along them: turned a pair of axes at a time until nothing is left off
 * the diagonal, the method of Jacobi. What is already almost on the diagonal is left as it is,
 * so that a shape given straight stays straight.
 */
export function simplest(table: number[][]): { axes: number[][]; along: V } {
  const m = table.map((row) => [...row])
  const axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  const size = Math.max(Math.abs(m[0][0]), Math.abs(m[1][1]), Math.abs(m[2][2]), 1e-300)
  for (let sweep = 0; sweep < 50; sweep++) {
    let left = 0
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      if (Math.abs(m[p][q]) <= 1e-6 * size) continue
      left++
      // the smaller of the turns that clear this pair: under an eighth of a round
      const apart = m[q][q] - m[p][p]
      const angle =
        apart === 0 ? (Math.sign(m[p][q]) * Math.PI) / 4 : 0.5 * Math.atan((2 * m[p][q]) / apart)
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      for (let k = 0; k < 3; k++) {
        const kp = m[k][p]
        const kq = m[k][q]
        m[k][p] = c * kp - s * kq
        m[k][q] = s * kp + c * kq
      }
      for (let k = 0; k < 3; k++) {
        const pk = m[p][k]
        const qk = m[q][k]
        m[p][k] = c * pk - s * qk
        m[q][k] = s * pk + c * qk
      }
      for (let k = 0; k < 3; k++) {
        const kp = axes[k][p]
        const kq = axes[k][q]
        axes[k][p] = c * kp - s * kq
        axes[k][q] = s * kp + c * kq
      }
    }
    if (left === 0) break
  }
  return { axes, along: [m[0][0], m[1][1], m[2][2]] }
}

/** The quaternion of a rotation given as three columns. */
export function quaternionOf(axes: number[][]): [number, number, number, number] {
  const [m00, m01, m02] = axes[0]
  const [m10, m11, m12] = axes[1]
  const [m20, m21, m22] = axes[2]
  const trace = m00 + m11 + m22
  let q: [number, number, number, number]
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1)
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22)
    q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22)
    q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11)
    q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]
  }
  return q
}

/**
 * The `most` points that lie farthest from one another: the one farthest from the middle, then
 * at each turn the one farthest from all those taken so far.
 */
function spread(points: V[], most: number): V[] {
  const middle: V = [0, 0, 0]
  for (const p of points) {
    for (let k = 0; k < 3; k++) middle[k] += p[k] / points.length
  }
  const away = points.map((p) => lengthOf(sub(p, middle)))
  const taken: V[] = []
  for (let n = 0; n < most; n++) {
    let pick = 0
    for (let i = 0; i < points.length; i++) {
      if (away[i] > away[pick]) pick = i
    }
    taken.push(points[pick])
    for (let i = 0; i < points.length; i++) {
      away[i] =
        n === 0
          ? lengthOf(sub(points[i], points[pick]))
          : Math.min(away[i], lengthOf(sub(points[i], points[pick])))
    }
  }
  return taken
}

/**
 * A convex hull (decision 114): the shape a film takes when stretched around the points given.
 * Made once and given to as many bodies as one likes, as a geometry in three.js is given to
 * many meshes. Points inside the film do not count, and a shape of more than 32 vertices is made
 * simpler.
 *
 * A body is where its center of mass is, and turned along the axes its inertia is simplest
 * along. So the hull keeps its vertices as measured from there, not as they were given:
 * `positions` and `indices` draw it as it collides, and `center` and `turn` say where that frame
 * is among the points given. A body made at `position: hull.center, turn: hull.turn` lies
 * exactly where the points were.
 */
export class Hull {
  /** The vertices, three numbers each, in meters, measured from the center of mass along the hull's own axes. */
  readonly positions: Float32Array
  /** Triangles over `positions`, three numbers of vertices each, counterclockwise seen from outside: for a three.js `BufferGeometry`. */
  readonly indices: Uint16Array
  /** Where the center of mass is, among the points as they were given. */
  readonly center: Vec3
  /** How the hull's own axes are turned from those of the points given. */
  readonly turn: Quat
  /** In m³. */
  readonly volume: number
  /**
   * Its flat faces, over `positions`.
   *
   * @internal
   */
  readonly faces: readonly HullFace[]
  /**
   * Its edges, over `positions` and `faces`.
   *
   * @internal
   */
  readonly edges: readonly HullEdge[]
  /**
   * How far it reaches from its center along each of its axes, either way: half the sizes of
   * a box around it.
   *
   * @internal
   */
  readonly half: Vec3
  /**
   * Its moments of inertia around its three axes, for a mass of 1 kg: times its mass, those of
   * the body.
   *
   * @internal
   */
  readonly moments: Vec3

  /**
   * @param points The points, in meters: flat, three numbers each, as the `position` attribute
   *   of a three.js geometry holds them (`geometry.attributes.position.array`), or as triples.
   * @throws {RangeError} For fewer than 4 points, points that all lie on one plane, a point that
   *   is not three numbers, or a number of vertices that is not from 4 to 32.
   */
  constructor(points: ArrayLike<number> | ArrayLike<Vec3>, options: HullOptions = {}) {
    const most = options.vertices ?? HULL_VERTICES
    if (!(Number.isInteger(most) && most >= 4 && most <= HULL_VERTICES)) {
      throw new RangeError(`a hull keeps from 4 to ${HULL_VERTICES} vertices, got ${most}`)
    }
    let given = triples(points)
    const slack = 1e-6 * extentOf(given)
    let loops: number[][] = []
    // twice at most: once with all the points, and once more with the vertices that are kept
    // if there were too many
    for (let round = 0; round < 2; round++) {
      loops = facesOf(given, wrap(given, slack), 10 * slack)
      const used = new Set(loops.flat())
      if (used.size <= most) break
      given = spread(
        [...used].map((p) => given[p]),
        most,
      )
    }
    // only the points that are corners of a face, numbered again
    const number = new Map<number, number>()
    const corners: V[] = []
    for (const loop of loops) {
      for (const p of loop) {
        if (!number.has(p)) {
          number.set(p, corners.length)
          corners.push(given[p])
        }
      }
    }
    loops = loops.map((loop) => loop.map((p) => number.get(p) as number))

    // Volume, center of mass and how the mass is spread, summed over the pyramids that go
    // from the origin to a triangle of each face: a pyramid that looks the wrong way counts
    // as less than nothing, and the sum comes out right wherever the origin is.
    let volume = 0
    const weighted: V = [0, 0, 0]
    const spreadOf = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]
    for (const loop of loops) {
      for (let k = 1; k + 1 < loop.length; k++) {
        const a = corners[loop[0]]
        const b = corners[loop[k]]
        const c = corners[loop[k + 1]]
        const part = dot(a, cross(b, c)) / 6
        const sum: V = [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]
        volume += part
        for (let i = 0; i < 3; i++) {
          weighted[i] += (part * sum[i]) / 4
          for (let j = 0; j < 3; j++) {
            spreadOf[i][j] +=
              (part / 20) * (sum[i] * sum[j] + a[i] * a[j] + b[i] * b[j] + c[i] * c[j])
          }
        }
      }
    }
    const center: V = [weighted[0] / volume, weighted[1] / volume, weighted[2] / volume]
    // the same spread, measured from the center of mass and for a mass of 1
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        spreadOf[i][j] = spreadOf[i][j] / volume - center[i] * center[j]
      }
    }
    const { axes, along } = simplest(spreadOf)
    // a rotation, not a mirror: the third axis is the first across the second
    const one: V = [axes[0][0], axes[1][0], axes[2][0]]
    const two: V = [axes[0][1], axes[1][1], axes[2][1]]
    const three = cross(one, two)
    for (let k = 0; k < 3; k++) axes[k][2] = three[k]

    this.volume = volume
    this.center = center
    this.turn = quaternionOf(axes)
    const total = along[0] + along[1] + along[2]
    this.moments = [total - along[0], total - along[1], total - along[2]]
    const local = corners.map((p): V => {
      const from = sub(p, center)
      return [dot(from, one), dot(from, two), dot(from, three)]
    })
    this.positions = new Float32Array(local.flat())
    const reach = (k: number) => Math.max(...local.map((p) => Math.abs(p[k])))
    this.half = [reach(0), reach(1), reach(2)]
    this.faces = loops.map((loop) => {
      // the normal of a flat outline, whatever its number of corners: the method of Newell
      const normal: V = [0, 0, 0]
      for (let k = 0; k < loop.length; k++) {
        const here = local[loop[k]]
        const next = local[loop[(k + 1) % loop.length]]
        normal[0] += (here[1] - next[1]) * (here[2] + next[2])
        normal[1] += (here[2] - next[2]) * (here[0] + next[0])
        normal[2] += (here[0] - next[0]) * (here[1] + next[1])
      }
      const size = lengthOf(normal)
      const n: V = [normal[0] / size, normal[1] / size, normal[2] / size]
      const distance = loop.reduce((sum, p) => sum + dot(n, local[p]), 0) / loop.length
      return { plane: [n[0], n[1], n[2], distance], vertices: loop }
    })
    const triangles: number[] = []
    const edges: HullEdge[] = []
    const leftOf = new Map<number, number>()
    loops.forEach((loop, face) => {
      for (let k = 1; k + 1 < loop.length; k++) triangles.push(loop[0], loop[k], loop[k + 1])
      for (let k = 0; k < loop.length; k++) {
        leftOf.set(loop[k] * local.length + loop[(k + 1) % loop.length], face)
      }
    })
    for (const [key, left] of leftOf) {
      const from = Math.floor(key / local.length)
      const to = key % local.length
      // each edge once, from its lower end: the face on the other side has it the other way
      if (from < to) edges.push([from, to, left, leftOf.get(to * local.length + from) as number])
    }
    this.indices = new Uint16Array(triangles)
    this.edges = edges
  }

  /** How many vertices it has. */
  get count(): number {
    return this.positions.length / 3
  }

  /**
   * The hull as the GPU holds it, four numbers a texel (decision 114): how many vertices, faces
   * and edges it has and how many corners its faces have in all; its moments for 1 kg; the
   * middle and the half sizes of the box that holds it tightly, along its own axes; its
   * vertices; the planes of its faces; for each face, where its corners start among the corners
   * of all the faces, and how many they are; those corners, four a texel; its edges, each as its
   * two ends and its two faces. The shaders of the bodies read it so.
   *
   * @internal
   */
  texels(): Float32Array {
    const corners = this.faces.flatMap((face) => face.vertices)
    const packed = Math.ceil(corners.length / 4)
    const texels = 4 + this.count + this.faces.length * 2 + packed + this.edges.length
    const data = new Float32Array(texels * 4)
    data.set([this.count, this.faces.length, this.edges.length, corners.length], 0)
    data.set(this.moments, 4)
    // the box that holds it tightly: not around its center, which is its center of mass
    for (let k = 0; k < 3; k++) {
      let low = Infinity
      let high = -Infinity
      for (let v = 0; v < this.count; v++) {
        low = Math.min(low, this.positions[v * 3 + k])
        high = Math.max(high, this.positions[v * 3 + k])
      }
      data[8 + k] = (low + high) / 2
      data[12 + k] = (high - low) / 2
    }
    let at = 16
    for (let v = 0; v < this.count; v++) {
      data.set(this.positions.subarray(v * 3, v * 3 + 3), at)
      at += 4
    }
    for (const face of this.faces) {
      data.set(face.plane, at)
      at += 4
    }
    let first = 0
    for (const face of this.faces) {
      data.set([first, face.vertices.length], at)
      first += face.vertices.length
      at += 4
    }
    data.set(corners, at)
    at += packed * 4
    for (const edge of this.edges) {
      data.set(edge, at)
      at += 4
    }
    return data
  }
}
