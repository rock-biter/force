// A mesh that does not move: the triangles of a room, a rock or a level, as a modelling program
// makes them, for things to collide with (decision 121). Pure arithmetic, no GPU: everything a
// contact needs is worked out here once, when the mesh is made, and never again.
//
// A mesh has no inside: a thing touches two or three of its triangles at a time. So three things
// are prepared (docs/topics/static-mesh.md):
//
// - The corners that lie at one place are joined, so that each triangle knows its neighbours.
// - Each edge is marked where the surface really folds there, or ends: only on such an edge may a
//   thing be pushed another way than along the face. On the seam of two triangles that lie flat
//   it is not, or a ball that rolls over the seam would trip on it (a ghost collision). It is
//   what Jolt calls an active edge, with the same 5 degrees.
// - A tree of boxes is built over the triangles, to find the few that are near a thing among a
//   hundred thousand: a box around them all, cut in two smaller boxes, and so on down to four
//   triangles or fewer (a bounding volume hierarchy, BVH). Its nodes are kept in the order of a
//   walk from the root, each with the node to jump to when its box is missed, so that the walk
//   needs no memory of where it has been: as Bullet 3 keeps its tree for the GPU.
//
// Studied in Jolt, PhysX, Bullet, Parry and three-avbd, and written here in our own way.

import type { Quat, Vec3 } from './bodies.js'
import type { Material } from './material.js'

/** The most triangles a mesh keeps: their numbers are kept as floats, exact up to 2²⁴. */
export const MESH_TRIANGLES = 2 ** 21
/** The most triangles in a leaf of the tree. */
export const MESH_LEAF = 4
/** How many texels wide the texture of a mesh is on the GPU. */
export const MESH_WIDE = 2048
/** The texels before the nodes of the tree, in the texture of a mesh. */
export const MESH_HEAD = 4
/** In the flags of a triangle: its edge from the first corner to the second folds, or ends. */
export const EDGE_AB = 1
/** The same, for the edge from the second corner to the third. */
export const EDGE_BC = 2
/** The same, for the edge from the third corner to the first. */
export const EDGE_CA = 4
/** In the flags of a triangle: it is met from both sides. */
export const BOTH_SIDES = 8
/**
 * In the flags of a triangle, times an edge's own flag: of the triangles that share that edge,
 * this is the one that speaks for it. An edge that counts is an edge of two triangles, or more:
 * who goes through the edges of a mesh, and not through its faces, takes each from one alone.
 */
export const EDGE_OWNED = 16

export interface MeshOptions {
  /**
   * The corners, three numbers each, x, y and z in meters: flat, as the `position` attribute of a
   * three.js geometry holds them, or as triples.
   */
  positions: ArrayLike<number> | ArrayLike<Vec3>
  /**
   * Three numbers of corners for each triangle, counterclockwise seen from the side things are
   * on, as three.js draws them. Without it, the corners three by three.
   */
  indices?: ArrayLike<number>
  /** Where the origin of the corners is in the world, in meters. Default: the origin. */
  position?: Vec3
  /** How the mesh is turned, a quaternion x, y, z, w. Default: not turned. */
  turn?: Quat
  /** What its sizes are multiplied by: one number, or one for each axis. Default: 1. */
  scale?: number | Vec3
  /**
   * Whether things meet its triangles from both sides. Default: false, only from the side the
   * corners turn counterclockwise, which stops a thing from being pushed out the wrong way.
   * True is for a sheet with things on both sides of it.
   */
  doubleSided?: boolean
  /**
   * The angle, in degrees, two triangles must fold by at an edge for it to count as an edge.
   * Default: 5.
   */
  fold?: number
  /**
   * How far behind its faces, in meters, things are still put back in front of them. Default: 0,
   * and then only a thing that went a little into a face is: a particle by less than its radius,
   * a rigid body while its center is still in front. For a floor or a terrain with nothing under
   * it, give a meter or more: nothing then falls through it, however hard it is pushed, as
   * nothing falls through a wall. Not for a thin wall with things on both sides, which would
   * pull them through.
   */
  thickness?: number
  /** What it is made of. Default: the material of the world. */
  material?: Material
}

type V = [number, number, number]

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

/** v turned by the quaternion q: v + 2 q × (q × v + w v). */
function turned(v: V, q: Quat): V {
  const u: V = [q[0], q[1], q[2]]
  const inner = cross(u, v)
  const t = cross(u, [inner[0] + q[3] * v[0], inner[1] + q[3] * v[1], inner[2] + q[3] * v[2]])
  return [v[0] + 2 * t[0], v[1] + 2 * t[1], v[2] + 2 * t[2]]
}

/** A mesh of triangles that does not move, prepared for things to collide with. */
export class Mesh {
  /**
   * The corners as the mesh collides, in the world: those at one place joined into one, three
   * numbers each.
   */
  readonly positions: Float32Array
  /**
   * Three numbers of corners for each triangle, in the order of the tree: not the order they
   * were given in. Triangles with no area are left out.
   */
  readonly indices: Uint32Array
  /**
   * For each triangle, the edges where the surface folds or ends, `EDGE_AB`, `EDGE_BC` and
   * `EDGE_CA` added up, `BOTH_SIDES` if it is met from both sides, and for each such edge that
   * this triangle speaks for, `EDGE_OWNED` times the edge's flag.
   */
  readonly flags: Uint8Array
  /**
   * The tree of boxes, 8 numbers a node, in the order of a walk from the root: the low corner
   * of its box; the node to go to when the box is missed, or when what is under it is done; the
   * high corner; and for a leaf its first triangle times 8 plus how many it has, for any other
   * node −1. The first child of a node is the next node.
   */
  readonly nodes: Float32Array
  /**
   * The low and the high corner of the box around the whole mesh, in the world: with what is
   * behind its faces within its `thickness`.
   */
  readonly bounds: readonly [low: Vec3, high: Vec3]
  /** What it is made of, as it was made; nothing for the material of the world it is in. */
  readonly material: Material | undefined
  /** Whether things meet its triangles from both sides. */
  readonly doubleSided: boolean
  /** How far behind its faces things are still put back in front of them, in meters. */
  readonly thickness: number

  /**
   * @throws {RangeError} If a number is not finite, an index points at no corner, no triangle
   *   has an area, there are more than `MESH_TRIANGLES`, or the thickness is below 0.
   */
  constructor(options: MeshOptions) {
    this.material = options.material
    this.doubleSided = options.doubleSided ?? false
    this.thickness = options.thickness ?? 0
    if (!(this.thickness >= 0) || !Number.isFinite(this.thickness)) {
      throw new RangeError(`the thickness of a mesh is 0 or more meters, got ${options.thickness}`)
    }
    const fold = options.fold ?? 5
    if (!(fold >= 0 && fold <= 180)) {
      throw new RangeError(`the fold of a mesh is an angle from 0 to 180 degrees, got ${fold}`)
    }

    // The corners, where they are in the world.
    const given = triples(options.positions)
    const scale: V =
      typeof options.scale === 'number'
        ? [options.scale, options.scale, options.scale]
        : [...(options.scale ?? [1, 1, 1])]
    const turn: Quat = [...(options.turn ?? [0, 0, 0, 1])]
    const length = Math.hypot(...turn)
    const origin = options.position ?? [0, 0, 0]
    const placed = given.map((p): V => {
      const sized: V = [p[0] * scale[0], p[1] * scale[1], p[2] * scale[2]]
      const q: Quat = [turn[0] / length, turn[1] / length, turn[2] / length, turn[3] / length]
      const at = turned(sized, q)
      return [at[0] + origin[0], at[1] + origin[1], at[2] + origin[2]]
    })
    for (const p of placed) {
      if (!p.every(Number.isFinite)) {
        throw new RangeError('the corners, the place, the turn and the scale of a mesh are numbers')
      }
    }

    // Corners at one place become one. Two are at one place when they are in the same small
    // cube of a hundredth of a millimeter: a modelling program writes a corner once for each
    // triangle that has it, with the same numbers.
    const names = new Map<string, number>()
    const joined: V[] = []
    const nameOf = placed.map((p) => {
      const key = `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)},${Math.round(p[2] * 1e5)}`
      let name = names.get(key)
      if (name === undefined) {
        name = joined.length
        names.set(key, name)
        joined.push(p)
      }
      return name
    })

    // The triangles that have an area, with their normals.
    const count = options.indices ? options.indices.length : placed.length
    const corners: [number, number, number][] = []
    const normals: V[] = []
    for (let k = 0; k + 2 < count; k += 3) {
      const triangle: number[] = []
      for (let c = 0; c < 3; c++) {
        const index = options.indices ? options.indices[k + c] : k + c
        if (!Number.isInteger(index) || index < 0 || index >= placed.length) {
          throw new RangeError(`an index of a mesh points at no corner: ${index}`)
        }
        triangle.push(nameOf[index])
      }
      // a mesh turned inside out by its scale, as a mirror does, is turned back
      if (scale[0] * scale[1] * scale[2] < 0) triangle.reverse()
      const [a, b, c] = triangle
      const normal = cross(sub(joined[b], joined[a]), sub(joined[c], joined[a]))
      const area = Math.hypot(...normal)
      if (a === b || b === c || c === a || !(area > 1e-12)) continue
      corners.push([a, b, c])
      normals.push([normal[0] / area, normal[1] / area, normal[2] / area])
    }
    if (corners.length === 0) throw new RangeError('a mesh needs a triangle with an area')
    if (corners.length > MESH_TRIANGLES) {
      throw new RangeError(`a mesh has ${MESH_TRIANGLES} triangles at most, got ${corners.length}`)
    }

    const flags = edgeFlags(joined, corners, normals, fold, this.doubleSided)
    // What is behind a face, within the thickness, is the face's too: its box holds it, so that
    // a thing there finds the face by looking no farther than its own size.
    const behind = this.doubleSided ? 0 : this.thickness
    const tree = grow(joined, corners, normals, behind)

    this.positions = new Float32Array(joined.flat())
    this.indices = new Uint32Array(tree.order.flatMap((t) => corners[t]))
    this.flags = new Uint8Array(tree.order.map((t) => flags[t]))
    this.nodes = tree.nodes
    this.bounds = [
      [tree.nodes[0], tree.nodes[1], tree.nodes[2]],
      [tree.nodes[4], tree.nodes[5], tree.nodes[6]],
    ]
  }

  /** How many triangles it has. */
  get count(): number {
    return this.indices.length / 3
  }

  /**
   * The mesh as the GPU holds it, four numbers a texel (decision 121). A head of `MESH_HEAD`
   * texels: how many nodes and how many triangles it has and the texel its triangles start at;
   * the low and the high corner of its box. Then the tree, two texels a node, as `nodes` has
   * them. Then the triangles, three texels each: a corner, and after the first the flags.
   *
   * @internal
   */
  texels(): Float32Array {
    const nodes = this.nodes.length / 8
    const first = MESH_HEAD + nodes * 2
    const data = new Float32Array((first + this.count * 3) * 4)
    data.set([nodes, this.count, first, 0], 0)
    data.set(this.bounds[0], 4)
    data.set(this.bounds[1], 8)
    data.set(this.nodes, MESH_HEAD * 4)
    for (let t = 0; t < this.count; t++) {
      for (let c = 0; c < 3; c++) {
        const corner = this.indices[t * 3 + c] * 3
        const at = (first + t * 3 + c) * 4
        data.set(this.positions.subarray(corner, corner + 3), at)
      }
      data[(first + t * 3) * 4 + 3] = this.flags[t]
    }
    return data
  }

  /**
   * The triangles whose boxes reach into the box given, by its low and its high corner in the
   * world: as numbers of triangles, in the order of the tree. It walks the tree as a shader
   * does, from the numbers a shader reads, with no memory of the way: the box of a node is
   * missed, and the walk jumps past all that is under it.
   */
  trianglesIn(low: Vec3, high: Vec3): number[] {
    return walk(this.texels(), low, high)
  }
}

/**
 * The walk of the tree a shader does, on the texels of a mesh. Apart from the class, since the
 * texels are all a shader has.
 */
export function walk(texels: Float32Array, low: Vec3, high: Vec3): number[] {
  const found: number[] = []
  const nodes = texels[0]
  const first = texels[2]
  const corner = (texel: number, k: number) => texels[texel * 4 + k]
  let node = 0
  while (node < nodes) {
    const at = (MESH_HEAD + node * 2) * 4
    let apart = false
    for (let k = 0; k < 3; k++) {
      if (texels[at + k] > high[k] || texels[at + 4 + k] < low[k]) apart = true
    }
    if (apart) {
      node = texels[at + 3] // past all that is under it
      continue
    }
    const leaf = texels[at + 7]
    if (leaf >= 0) {
      const start = Math.floor(leaf / 8)
      for (let t = start; t < start + (leaf % 8); t++) {
        // the box of the triangle itself, tighter than the leaf's
        let out = false
        for (let k = 0; k < 3; k++) {
          const texel = first + t * 3
          const a = corner(texel, k)
          const b = corner(texel + 1, k)
          const c = corner(texel + 2, k)
          if (Math.min(a, b, c) > high[k] || Math.max(a, b, c) < low[k]) out = true
        }
        if (!out) found.push(t)
      }
    }
    node += 1 // its first child, or after a leaf whatever comes next in the walk
  }
  return found
}

/** The points as triples, whether given flat, as a three.js attribute holds them, or as triples. */
function triples(points: ArrayLike<number> | ArrayLike<Vec3>): V[] {
  const list: V[] = []
  if (points.length > 0 && typeof points[0] === 'number') {
    const flat = points as ArrayLike<number>
    for (let k = 0; k + 2 < flat.length; k += 3) list.push([flat[k], flat[k + 1], flat[k + 2]])
  } else {
    const each = points as ArrayLike<Vec3>
    for (let k = 0; k < each.length; k++) list.push([each[k][0], each[k][1], each[k][2]])
  }
  return list
}

/**
 * For each triangle, which of its edges count as edges: the surface ends there, or more than two
 * triangles meet, or the two that meet fold outward by more than `fold` degrees. A valley is
 * never one, seen from the front: nothing reaches the edge at its bottom without touching a face
 * first. With both sides, a valley is a ridge from behind, and counts.
 */
function edgeFlags(
  points: V[],
  corners: [number, number, number][],
  normals: V[],
  fold: number,
  bothSides: boolean,
): number[] {
  // every edge, by its two corners, with the triangles that have it
  const sharing = new Map<string, { triangle: number; edge: number }[]>()
  corners.forEach((triangle, t) => {
    for (let e = 0; e < 3; e++) {
      const from = triangle[e]
      const to = triangle[(e + 1) % 3]
      const key = from < to ? `${from},${to}` : `${to},${from}`
      const list = sharing.get(key) ?? []
      list.push({ triangle: t, edge: e })
      sharing.set(key, list)
    }
  })
  const flat = Math.cos((fold * Math.PI) / 180)
  const flags = corners.map(() => (bothSides ? BOTH_SIDES : 0))
  for (const list of sharing.values()) {
    // The surface ends here. Or more than two triangles meet: it counts, unless they all lie on
    // one plane, as the seam of a sheet given with a front and a back does.
    let counts = list.length === 1
    if (list.length > 2) {
      const first = normals[list[0].triangle]
      counts = list.some(({ triangle }) => Math.abs(dot(first, normals[triangle])) < flat)
    }
    if (list.length === 2) {
      const [one, other] = list
      const a = corners[one.triangle]
      const b = corners[other.triangle]
      // Two neighbours that turn the same way around go along their shared edge in opposite
      // ways. If they do not, one of the two is seen from behind: the edge counts.
      const sameWay = a[one.edge] === b[other.edge]
      // the corner of the other triangle that is not on the edge: below the plane of this one
      // on a ridge, above it in a valley
      const far = points[b[(other.edge + 2) % 3]]
      const above = dot(sub(far, points[a[one.edge]]), normals[one.triangle])
      const folds = dot(normals[one.triangle], normals[other.triangle]) < flat
      // two triangles back to back, a sheet with a front and a back: its border
      const backToBack = dot(normals[one.triangle], normals[other.triangle]) < -0.9999
      counts = sameWay || backToBack || (folds && (bothSides || above < 0))
    }
    if (counts) {
      for (const { triangle, edge } of list) flags[triangle] |= 1 << edge
      // the first of them speaks for the edge
      flags[list[0].triangle] |= EDGE_OWNED << list[0].edge
    }
  }
  return flags
}

/**
 * The tree of boxes over the triangles: the triangles of a node are cut in two halves along the
 * longest side of the box of their middles, at the middle one, until four or fewer are left. It
 * gives the nodes in the order of a walk from the root, and the order the triangles come in, so
 * that those of a leaf lie one after another. The box of a triangle holds the triangle and, for
 * a mesh with a thickness, what is behind it by `behind` meters at most, against its normal.
 */
function grow(
  points: V[],
  corners: [number, number, number][],
  normals: V[],
  behind: number,
): { nodes: Float32Array; order: number[] } {
  const lows: V[] = []
  const highs: V[] = []
  const middles: V[] = []
  corners.forEach(([a, b, c], t) => {
    const low: V = [0, 0, 0]
    const high: V = [0, 0, 0]
    for (let k = 0; k < 3; k++) {
      low[k] = Math.min(points[a][k], points[b][k], points[c][k])
      high[k] = Math.max(points[a][k], points[b][k], points[c][k])
    }
    // the triangles are cut in halves by where they are, not by how far behind them they reach
    middles.push([(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2])
    for (let k = 0; k < 3; k++) {
      const back = -normals[t][k] * behind
      low[k] += Math.min(back, 0)
      high[k] += Math.max(back, 0)
    }
    lows.push(low)
    highs.push(high)
  })
  const order = corners.map((_, t) => t)
  const nodes: number[] = []
  // A float keeps a number a little off: a box is written a little larger, never smaller.
  const down = (x: number) => Math.fround(x) - Math.abs(Math.fround(x)) * 1e-6 - 1e-6
  const up = (x: number) => Math.fround(x) + Math.abs(Math.fround(x)) * 1e-6 + 1e-6

  /** Writes the node of the triangles from `start` to `end` in `order`, and all under it. */
  const write = (start: number, end: number) => {
    const node = nodes.length
    const low: V = [Infinity, Infinity, Infinity]
    const high: V = [-Infinity, -Infinity, -Infinity]
    const spread: [V, V] = [
      [Infinity, Infinity, Infinity],
      [-Infinity, -Infinity, -Infinity],
    ]
    for (let k = start; k < end; k++) {
      const t = order[k]
      for (let axis = 0; axis < 3; axis++) {
        low[axis] = Math.min(low[axis], lows[t][axis])
        high[axis] = Math.max(high[axis], highs[t][axis])
        spread[0][axis] = Math.min(spread[0][axis], middles[t][axis])
        spread[1][axis] = Math.max(spread[1][axis], middles[t][axis])
      }
    }
    nodes.push(
      down(low[0]),
      down(low[1]),
      down(low[2]),
      0,
      up(high[0]),
      up(high[1]),
      up(high[2]),
      -1,
    )
    if (end - start <= MESH_LEAF) {
      nodes[node + 7] = start * 8 + (end - start)
    } else {
      const sizes = [0, 1, 2].map((axis) => spread[1][axis] - spread[0][axis])
      const axis = sizes.indexOf(Math.max(...sizes))
      const half = order.slice(start, end).sort((a, b) => middles[a][axis] - middles[b][axis])
      for (let k = 0; k < half.length; k++) order[start + k] = half[k]
      const middle = start + Math.ceil((end - start) / 2)
      write(start, middle)
      write(middle, end)
    }
    nodes[node + 3] = nodes.length / 8 // the node after all that is under this one
  }
  write(0, order.length)
  return { nodes: new Float32Array(nodes), order }
}
