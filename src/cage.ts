// The cage of a soft body that holds its shape (decision 132): what the GPU simulates in its
// place, made once, on the CPU, from its shape. Three things:
//
// - a lattice of cubes that covers the body: every cube it touches, also by a corner. The corners
//   of the cubes are the nodes, the only things that move. How wide a cube is, is the body's own:
//   it has nothing to do with the particles of the world;
// - points on the surface of the body, each carried by the cube it is in: with those the body
//   meets the ground, the walls, the rigid bodies and the other soft bodies;
// - the distance from its surface, at rest: whatever is inside a cube is brought back to where it
//   would be in the body at rest, and there the distance says how deep it is, and which way is out.
//
// So a body is touched where it is drawn, to a fraction of a millimeter at rest, however large its
// cubes are (docs/topics/soft-body-surface.mjs).

type Triple = readonly [number, number, number]

/** The shape a cage is made for: as `SoftShape`, with its arrays already copied. */
export type CageShape =
  | { readonly box: Triple }
  | { readonly ball: number }
  | { readonly surface: { positions: ArrayLike<number>; indices?: ArrayLike<number> } }

/** The five tetrahedra of an even cube and of an odd one, by the numbers of the cube's corners. */
export const CUBE_TETS = [
  [
    [0, 1, 2, 4],
    [1, 3, 2, 7],
    [1, 5, 7, 4],
    [2, 7, 6, 4],
    [1, 2, 4, 7],
  ],
  [
    [0, 1, 3, 5],
    [0, 3, 2, 6],
    [0, 5, 6, 4],
    [3, 5, 7, 6],
    [0, 3, 6, 5],
  ],
] as const

/** The kinds of distance the shaders know: worked out for a ball and a box, read for the rest. */
export const FIELD_BALL = 0
export const FIELD_BOX = 1
export const FIELD_TEXELS = 2

export interface Cage {
  /** How wide a cube is, in meters. */
  side: number
  /** Where the first corner of the lattice is, in the body at rest. */
  low: Triple
  /** Where each node is in the body at rest: three numbers each. */
  nodes: Float32Array
  /** The part of the body's mass each node has: they add up to 1. */
  shares: Float32Array
  /** The six nodes beside each node, −x +x −y +y −z +z, or -1. */
  beside: Int32Array
  cubes: CageCube[]
  /** The points of its surface: where each is at rest, the four nodes that carry it and how much. */
  points: {
    rest: Float32Array
    nodes: Uint32Array
    weights: Float32Array
    /** How the weights change for one meter out of the surface there: four numbers that add up to 0. */
    outward: Float32Array
  }
  /** How deep under the surface the points are: each is a small ball that touches it from inside. */
  skin: number
  /** The volume of the shape, in cubic meters. */
  volume: number
  field: Field
}

export interface CageCube {
  /** Its eight corners as nodes: x first, then y, then z. */
  corners: number[]
  /** Its place in the lattice. */
  place: Triple
  /** How much of it is full, 0 to 1. */
  fill: number
  /** Whether it is near the surface: its middle nearer than a cube. */
  outer: boolean
}

/** The distance from the surface at rest, below 0 inside. */
export interface Field {
  kind: number
  /** Half the sizes of a box, or the radius of a ball. */
  sizes: Triple
  /** For the rest, distances on a grid: where the first is, how far apart, how many, and them. */
  low: Triple
  texel: number
  many: Triple
  values: Float32Array
}

/** The least of a cube counted as full: an emptier one would leave nodes with almost no mass. */
const LEAST_FILL = 0.2
/** And the least a node weighs, in nodes inside a full lattice. */
const LEAST_NODE = 0.5
/** How many cubes across the thinnest side of a body, and along its longest, by default. */
const ACROSS = 4
const ALONG = 5
/** And the most of them in the box around it, by default. */
const MANY = 2000
/**
 * How far apart the points of the surface are, in cubes: on a flat face, and where it turns by more
 * than so much from one to the next, as the cosine of 12 degrees.
 */
const APART_FLAT = 0.75
const APART_ROUND = 0.5
const TURNS = 0.978
/** The radius of the small ball at each point, in cubes. */
const SKIN = 0.1
/** Texels of the field to a cube, and how many cubes the field goes beyond the body. */
const TEXELS = 5
const BEYOND = 0.75
/** The most cubes a body can have along one side: a place is kept in 10 bits. */
const MOST = 1000

const cross = (a: Triple, b: Triple): [number, number, number] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const sub = (a: Triple, b: Triple): [number, number, number] => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
]
const add = (a: Triple, b: Triple, s = 1): [number, number, number] => [
  a[0] + b[0] * s,
  a[1] + b[1] * s,
  a[2] + b[2] * s,
]
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** The box around a shape: half its sizes and its middle. */
export function boundsOf(shape: CageShape): { half: Triple; middle: Triple } {
  if ('box' in shape) {
    return { half: [shape.box[0] / 2, shape.box[1] / 2, shape.box[2] / 2], middle: [0, 0, 0] }
  }
  if ('ball' in shape) return { half: [shape.ball, shape.ball, shape.ball], middle: [0, 0, 0] }
  const low = [1e30, 1e30, 1e30]
  const high = [-1e30, -1e30, -1e30]
  const { positions } = shape.surface
  for (let i = 0; i < positions.length; i++) {
    low[i % 3] = Math.min(low[i % 3], positions[i])
    high[i % 3] = Math.max(high[i % 3], positions[i])
  }
  return {
    half: [(high[0] - low[0]) / 2, (high[1] - low[1]) / 2, (high[2] - low[2]) / 2],
    middle: [(high[0] + low[0]) / 2, (high[1] + low[1]) / 2, (high[2] + low[2]) / 2],
  }
}

/**
 * How wide the cubes of a body are when nobody says it: 4 across its thinnest side, and 5 along its
 * longest at least, but no more than so many in all.
 */
export function sideFor(shape: CageShape): number {
  const { half } = boundsOf(shape)
  const fine = Math.min((2 * Math.min(...half)) / ACROSS, (2 * Math.max(...half)) / ALONG)
  // a thin plate would have thousands of them
  return Math.max(fine, Math.cbrt((8 * half[0] * half[1] * half[2]) / MANY))
}

/** The point of a triangle nearest to p (Ericson, Real-Time Collision Detection, 5.1.5). */
function nearestOn(p: Triple, a: Triple, b: Triple, c: Triple): Triple {
  const ab = sub(b, a)
  const ac = sub(c, a)
  const ap = sub(p, a)
  const d1 = dot(ab, ap)
  const d2 = dot(ac, ap)
  if (d1 <= 0 && d2 <= 0) return a
  const bp = sub(p, b)
  const d3 = dot(ab, bp)
  const d4 = dot(ac, bp)
  if (d3 >= 0 && d4 <= d3) return b
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, ab, d1 / (d1 - d3))
  const cp = sub(p, c)
  const d5 = dot(ab, cp)
  const d6 = dot(ac, cp)
  if (d6 >= 0 && d5 <= d6) return c
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, ac, d2 / (d2 - d6))
  const va = d3 * d6 - d5 * d4
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    return add(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)))
  }
  const whole = 1 / (va + vb + vc)
  return add(add(a, ab, vb * whole), ac, vc * whole)
}

/**
 * The distances from a closed surface of triangles, on a grid of texels: how far, by handing the
 * nearest point found from texel to texel; and on which side, by how many times a line along x
 * goes through the surface before it gets there.
 */
function fieldOf(
  positions: ArrayLike<number>,
  indices: ArrayLike<number> | undefined,
  low: Triple,
  texel: number,
  many: Triple,
): Float32Array {
  const [nx, ny, nz] = many
  const count = nx * ny * nz
  const far = new Float32Array(count).fill(1e30)
  const near = new Float32Array(count * 3)
  const corners = indices ? indices.length : positions.length / 3
  const corner = (k: number): Triple => {
    const i = (indices ? indices[k] : k) * 3
    return [positions[i], positions[i + 1], positions[i + 2]]
  }
  const place = (i: number, j: number, k: number): Triple => [
    low[0] + i * texel,
    low[1] + j * texel,
    low[2] + k * texel,
  ]
  const crossings: number[][] = Array.from({ length: ny * nz }, () => [])
  // a line through a corner or an edge would be counted twice, or not at all: each is a hair
  // beside its row of texels
  const aside = texel * 1.37e-4
  for (let t = 0; t + 2 < corners; t += 3) {
    const a = corner(t)
    const b = corner(t + 1)
    const c = corner(t + 2)
    const from = [0, 1, 2].map((x) =>
      Math.max(Math.floor((Math.min(a[x], b[x], c[x]) - low[x]) / texel) - 1, 0),
    )
    const to = [0, 1, 2].map((x) =>
      Math.min(Math.ceil((Math.max(a[x], b[x], c[x]) - low[x]) / texel) + 1, many[x] - 1),
    )
    for (let k = from[2]; k <= to[2]; k++) {
      for (let j = from[1]; j <= to[1]; j++) {
        for (let i = from[0]; i <= to[0]; i++) {
          const p = place(i, j, k)
          const q = nearestOn(p, a, b, c)
          const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
          const at = i + nx * (j + ny * k)
          if (d < far[at]) {
            far[at] = d
            near.set(q, at * 3)
          }
        }
        // where the row's line goes through this triangle, seen along x
        const y = low[1] + j * texel + aside
        const z = low[2] + k * texel + aside * 0.61
        const side = (u: Triple, v: Triple) =>
          (v[1] - u[1]) * (z - u[2]) - (v[2] - u[2]) * (y - u[1])
        const s0 = side(a, b)
        const s1 = side(b, c)
        const s2 = side(c, a)
        if ((s0 > 0 && s1 > 0 && s2 > 0) || (s0 < 0 && s1 < 0 && s2 < 0)) {
          const n = cross(sub(b, a), sub(c, a))
          if (n[0] !== 0) {
            crossings[j + ny * k].push(a[0] - (n[1] * (y - a[1]) + n[2] * (z - a[2])) / n[0])
          }
        }
      }
    }
  }
  // The nearest point goes from each texel to those beside it, forward and backward, twice. Plain
  // loops with no array made inside: they run a few million times.
  const steps: number[] = [] // along x, y and z, 13 of them: half of the 26 beside a texel
  for (let k = -1; k <= 0; k++)
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) if (k < 0 || j < 0 || (j === 0 && i < 0)) steps.push(i, j, k)
  const relax = (way: number) => {
    const first = way > 0 ? 0 : 1
    for (let kk = 0; kk < nz; kk++) {
      const k = first ? nz - 1 - kk : kk
      const z = low[2] + k * texel
      for (let jj = 0; jj < ny; jj++) {
        const j = first ? ny - 1 - jj : jj
        const y = low[1] + j * texel
        for (let ii = 0; ii < nx; ii++) {
          const i = first ? nx - 1 - ii : ii
          const x = low[0] + i * texel
          const at = i + nx * (j + ny * k)
          let best = far[at]
          let from = -1
          for (let s = 0; s < steps.length; s += 3) {
            const a = i + steps[s] * way
            const b = j + steps[s + 1] * way
            const c = k + steps[s + 2] * way
            if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue
            const other = a + nx * (b + ny * c)
            if (far[other] > 1e29) continue
            const dx = x - near[other * 3]
            const dy = y - near[other * 3 + 1]
            const dz = z - near[other * 3 + 2]
            const d = dx * dx + dy * dy + dz * dz
            if (d < best) {
              best = d
              from = other
            }
          }
          if (from >= 0) {
            far[at] = best
            near[at * 3] = near[from * 3]
            near[at * 3 + 1] = near[from * 3 + 1]
            near[at * 3 + 2] = near[from * 3 + 2]
          }
        }
      }
    }
  }
  for (let round = 0; round < 4; round++) relax(round % 2 === 0 ? 1 : -1)
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      const list = crossings[j + ny * k].sort((a, b) => a - b)
      let passed = 0
      for (let i = 0; i < nx; i++) {
        const x = low[0] + i * texel
        while (passed < list.length && list[passed] < x) passed++
        const at = i + nx * (j + ny * k)
        far[at] = Math.sqrt(far[at]) * (passed % 2 === 1 ? -1 : 1)
      }
    }
  }
  return far
}

/** The distance from the surface at a point of the body at rest, as the shaders find it. */
export function farOf(field: Field, p: Triple): number {
  if (field.kind === FIELD_BALL) return Math.hypot(p[0], p[1], p[2]) - field.sizes[0]
  if (field.kind === FIELD_BOX) {
    const q = [0, 1, 2].map((a) => Math.abs(p[a]) - field.sizes[a])
    return (
      Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) +
      Math.min(Math.max(q[0], q[1], q[2]), 0)
    )
  }
  const { low, texel, many, values } = field
  let beyond = 0
  const at: number[] = []
  const part: number[] = []
  for (let a = 0; a < 3; a++) {
    const g = (p[a] - low[a]) / texel
    const inside = Math.min(Math.max(g, 0), many[a] - 1)
    beyond += (g - inside) ** 2
    const whole = Math.min(Math.floor(inside), many[a] - 2)
    at.push(whole)
    part.push(inside - whole)
  }
  let sum = 0
  for (let c = 0; c < 8; c++) {
    const i = at[0] + (c & 1)
    const j = at[1] + ((c >> 1) & 1)
    const k = at[2] + (c >> 2)
    sum +=
      values[i + many[0] * (j + many[1] * k)] *
      (c & 1 ? part[0] : 1 - part[0]) *
      (c & 2 ? part[1] : 1 - part[1]) *
      (c & 4 ? part[2] : 1 - part[2])
  }
  return sum + Math.sqrt(beyond) * texel
}

/** The way the distance grows at a point of the body at rest: the way out. */
function wayOut(field: Field, p: Triple, e: number): Triple {
  const g = [0, 1, 2].map((a) => {
    const step = [0, 0, 0] as [number, number, number]
    step[a] = e
    return farOf(field, add(p, step)) - farOf(field, add(p, step, -1))
  })
  const long = Math.max(Math.hypot(g[0], g[1], g[2]), 1e-12)
  return [g[0] / long, g[1] / long, g[2] / long]
}

/** A point of the surface, and the way out there. */
interface OnSurface {
  at: Triple
  way: Triple
}

/**
 * The points of the surface a body is touched by. First the one nearest to each of the outer nodes,
 * so that no node is left with nothing to hold it out of the ground; then others in between,
 * closer where the surface is round.
 */
function coverOf(shape: CageShape, outer: OnSurface[], side: number): OnSurface[] {
  const found: OnSurface[] = []
  const grid = new Map<string, OnSurface[]>()
  const keep = (one: OnSurface, flat: number, round: number) => {
    const { at, way } = one
    const c = at.map((v) => Math.floor(v / side))
    for (let k = -1; k <= 1; k++)
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          for (const o of grid.get(`${c[0] + i},${c[1] + j},${c[2] + k}`) ?? []) {
            const far = Math.hypot(o.at[0] - at[0], o.at[1] - at[1], o.at[2] - at[2])
            if (far < round || (far < flat && dot(o.way, way) > TURNS)) return
          }
        }
    const key = c.join()
    const list = grid.get(key)
    if (list) list.push(one)
    else grid.set(key, [one])
    found.push(one)
  }
  for (const each of outer) keep(each, side * 0.4, side * 0.4)
  for (const each of spread(shape, side * APART_ROUND)) {
    keep(each, side * APART_FLAT, side * APART_ROUND)
  }
  return found
}

/** Points all over the surface: its corners and its edges first, then its faces. */
function spread(shape: CageShape, apart: number): OnSurface[] {
  const found: OnSurface[] = []
  if ('ball' in shape) {
    const r = shape.ball
    const many = Math.max(Math.round((4 * Math.PI * r * r) / (apart * apart)), 12)
    for (let k = 0; k < many; k++) {
      const y = 1 - (2 * (k + 0.5)) / many
      const ring = Math.sqrt(1 - y * y)
      const turn = k * Math.PI * (3 - Math.sqrt(5))
      const way: Triple = [ring * Math.cos(turn), y, ring * Math.sin(turn)]
      found.push({ at: [way[0] * r, way[1] * r, way[2] * r], way })
    }
    return found
  }
  if ('box' in shape) {
    const n = shape.box.map((size) => Math.max(Math.ceil(size / apart - 1e-6), 1))
    for (let k = 0; k <= n[2]; k++)
      for (let j = 0; j <= n[1]; j++)
        for (let i = 0; i <= n[0]; i++) {
          const of = [i, j, k].map((v, a) => (v === 0 ? -1 : v === n[a] ? 1 : 0))
          if (of[0] === 0 && of[1] === 0 && of[2] === 0) continue
          const long = Math.hypot(of[0], of[1], of[2])
          found.push({
            at: [i, j, k].map((v, a) => (v / n[a] - 0.5) * shape.box[a]) as unknown as Triple,
            way: [of[0] / long, of[1] / long, of[2] / long],
          })
        }
    return found
  }
  // A surface: first its corners and its edges, where two faces meet at more than 30 degrees,
  // so that a body lands on them and not on the points beside; then its faces.
  const { positions, indices } = shape.surface
  const corners = indices ? indices.length : positions.length / 3
  // the same point given twice, as three.js does at an edge, is one
  const names = new Map<string, number>()
  const places: Triple[] = []
  const nameOf = (k: number) => {
    const i = (indices ? indices[k] : k) * 3
    const p: Triple = [positions[i], positions[i + 1], positions[i + 2]]
    const key = p.map((v) => Math.round(v * 1e5)).join()
    let name = names.get(key)
    if (name === undefined) {
      name = places.length
      names.set(key, name)
      places.push(p)
    }
    return name
  }
  const faces: { of: [number, number, number]; way: Triple; area: number }[] = []
  const edges = new Map<string, number[]>()
  for (let t = 0; t + 2 < corners; t += 3) {
    const of: [number, number, number] = [nameOf(t), nameOf(t + 1), nameOf(t + 2)]
    const n = cross(sub(places[of[1]], places[of[0]]), sub(places[of[2]], places[of[0]]))
    const long = Math.hypot(n[0], n[1], n[2])
    if (long < 1e-14) continue
    const way: Triple = [n[0] / long, n[1] / long, n[2] / long]
    faces.push({ of, way, area: long / 2 })
    for (let k = 0; k < 3; k++) {
      const pair = [of[k], of[(k + 1) % 3]].sort((a, b) => a - b).join()
      const list = edges.get(pair)
      if (list) list.push(faces.length - 1)
      else edges.set(pair, [faces.length - 1])
    }
  }
  const sharpAt = new Map<number, Triple[]>()
  const keep = (at: Triple, way: Triple) => found.push({ at, way })
  const sharp: { a: Triple; b: Triple; way: Triple }[] = []
  for (const [pair, of] of edges) {
    if (of.length !== 2) continue
    const [u, v] = of.map((k) => faces[k].way)
    if (dot(u, v) > 0.866) continue
    const [a, b] = pair.split(',').map(Number)
    for (const k of [a, b]) {
      const list = sharpAt.get(k)
      if (list) list.push(u, v)
      else sharpAt.set(k, [u, v])
    }
    const sum = add(u, v)
    const long = Math.max(Math.hypot(sum[0], sum[1], sum[2]), 1e-9)
    sharp.push({ a: places[a], b: places[b], way: [sum[0] / long, sum[1] / long, sum[2] / long] })
  }
  const unit = (v: Triple): Triple => {
    const long = Math.max(Math.hypot(v[0], v[1], v[2]), 1e-9)
    return [v[0] / long, v[1] / long, v[2] / long]
  }
  for (const [k, ways] of sharpAt) {
    if (ways.length > 4) keep(places[k], unit(ways.reduce<Triple>((s, v) => add(s, v), [0, 0, 0])))
  }
  for (const { a, b, way } of sharp) {
    const many = Math.max(Math.ceil(Math.hypot(...sub(b, a)) / apart), 1)
    for (let k = 0; k <= many; k++) keep(add(a, sub(b, a), k / many), way)
  }
  // so many points on each face as it takes, spread evenly by the two numbers of Roberts' R2
  for (const { of, way, area } of faces) {
    const [a, b, c] = of.map((k) => places[k])
    const many = Math.ceil((area / (apart * apart)) * 6) + 1
    for (let k = 0; k < many; k++) {
      let u = (0.5 + k * 0.7548776662466927) % 1
      let v = (0.5 + k * 0.5698402909980532) % 1
      if (u + v > 1) {
        u = 1 - u
        v = 1 - v
      }
      keep(add(add(a, sub(b, a), u), sub(c, a), v), way)
    }
  }
  return found
}

const cages = new Map<string, Cage>()
const KEPT = 64

/** A shape and the width of its cubes, as a text: two bodies with the same one share a cage. */
function nameOf(shape: CageShape, side: number): string {
  if ('box' in shape) return `box ${shape.box.join()} ${side}`
  if ('ball' in shape) return `ball ${shape.ball} ${side}`
  const { positions, indices } = shape.surface
  // two sums of the numbers, each in its own way: FNV-1a over their bits
  const bits = new Uint32Array(Float32Array.from(positions).buffer)
  let one = 2166136261
  let two = 5381
  const take = (v: number) => {
    one = Math.imul(one ^ v, 16777619)
    two = (Math.imul(two, 33) + v) | 0
  }
  for (const v of bits) take(v)
  for (let k = 0; k < (indices?.length ?? 0); k++) take(indices?.[k] ?? 0)
  return `surface ${positions.length} ${indices?.length} ${one >>> 0} ${two >>> 0} ${side}`
}

/** The cage of a shape, with cubes so wide. Made once for all the bodies of one shape. */
export function cageOf(shape: CageShape, side: number): Cage {
  const name = nameOf(shape, side)
  let cage = cages.get(name)
  if (!cage) {
    cage = makeCage(shape, side)
    cages.set(name, cage)
    if (cages.size > KEPT) cages.delete(cages.keys().next().value as string)
  }
  return cage
}

/**
 * Where a point of the body at rest is in its lattice: four nodes, how much of each, and how that
 * changes for one meter along x, y and z.
 */
export function carriedBy(
  cage: Cage,
  p: Triple,
): { nodes: number[]; weights: number[]; slope: Triple[] } {
  const places = placesOf(cage)
  const { side, low } = cage
  const at = [0, 1, 2].map((a) => Math.floor((p[a] - low[a]) / side + 1e-9))
  // the cube it is in; for a point just out of the lattice, the nearest one
  let found = places.get(keyOf(at[0], at[1], at[2]))
  if (found === undefined) {
    let least = Number.POSITIVE_INFINITY
    for (let ring = 1; ring < MOST && found === undefined; ring++) {
      for (let k = -ring; k <= ring; k++)
        for (let j = -ring; j <= ring; j++)
          for (let i = -ring; i <= ring; i++) {
            if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== ring) continue
            const one = places.get(keyOf(at[0] + i, at[1] + j, at[2] + k))
            if (one === undefined) continue
            const middle = cage.cubes[one].place.map((v, a) => low[a] + (v + 0.5) * side)
            const far = Math.hypot(p[0] - middle[0], p[1] - middle[1], p[2] - middle[2])
            if (far < least) {
              least = far
              found = one
            }
          }
    }
  }
  const cube = cage.cubes[found ?? 0]
  const local = [0, 1, 2].map((a) => (p[a] - low[a]) / side - cube.place[a]) as unknown as Triple
  const odd = (cube.place[0] + cube.place[1] + cube.place[2]) & 1
  let best = Number.NEGATIVE_INFINITY
  let nodes: number[] = []
  let weights: number[] = []
  let slope: Triple[] = []
  for (const tet of CUBE_TETS[odd]) {
    const c = tet.map((n) => [n & 1, (n >> 1) & 1, n >> 2] as const)
    const e = [sub(c[0], c[3]), sub(c[1], c[3]), sub(c[2], c[3])]
    const six = dot(e[0], cross(e[1], e[2]))
    const away = sub(local, c[3])
    const rows = [cross(e[1], e[2]), cross(e[2], e[0]), cross(e[0], e[1])].map(
      (v): Triple => [v[0] / six, v[1] / six, v[2] / six],
    )
    const w = rows.map((row) => dot(row, away))
    w.push(1 - w[0] - w[1] - w[2])
    const least = Math.min(...w)
    if (least > best) {
      best = least
      nodes = tet.map((n) => cube.corners[n])
      weights = w
      const three = rows.map((row): Triple => [row[0] / side, row[1] / side, row[2] / side])
      const [a, b, c] = three
      slope = [...three, [-a[0] - b[0] - c[0], -a[1] - b[1] - c[1], -a[2] - b[2] - c[2]]]
    }
  }
  return { nodes, weights, slope }
}

/** A place of a lattice as one number: from -16 on, for the points a little out of it. */
const keyOf = (x: number, y: number, z: number) => x + 16 + 2048 * (y + 16 + 2048 * (z + 16))

const placesKept = new WeakMap<Cage, Map<number, number>>()
function placesOf(cage: Cage): Map<number, number> {
  let places = placesKept.get(cage)
  if (!places) {
    places = new Map(cage.cubes.map(({ place }, k) => [keyOf(place[0], place[1], place[2]), k]))
    placesKept.set(cage, places)
  }
  return places
}

function makeCage(shape: CageShape, side: number): Cage {
  const { half, middle } = boundsOf(shape)
  const many = half.map((h) => Math.max(Math.ceil((2 * h) / side - 1e-4), 1))
  if (Math.max(...many) > MOST) {
    throw new RangeError(
      `a soft body can have ${MOST} cubes along one side at most: with a cell of ${side} m it has ${Math.max(...many)}`,
    )
  }
  const low = [0, 1, 2].map((a) => middle[a] - (many[a] * side) / 2) as unknown as Triple
  // ---- the distance from its surface
  const field: Field = {
    kind: 'ball' in shape ? FIELD_BALL : 'box' in shape ? FIELD_BOX : FIELD_TEXELS,
    sizes: [half[0], half[1], half[2]],
    low: [0, 0, 0],
    texel: side / TEXELS,
    many: [0, 0, 0],
    values: new Float32Array(0),
  }
  if ('surface' in shape) {
    const beyond = BEYOND * side
    field.low = [
      middle[0] - half[0] - beyond,
      middle[1] - half[1] - beyond,
      middle[2] - half[2] - beyond,
    ]
    field.many = half.map(
      (h) => Math.ceil((2 * (h + beyond)) / field.texel) + 1,
    ) as unknown as Triple
    field.values = fieldOf(
      shape.surface.positions,
      shape.surface.indices,
      field.low,
      field.texel,
      field.many,
    )
    if (!field.values.some((far) => far < 0)) {
      throw new RangeError(
        `the surface of a soft body has no inside: is it closed, and thicker than ${field.texel.toPrecision(2)} m?`,
      )
    }
  }
  // ---- the cubes it touches, and how much of each is full
  const cubes: CageCube[] = []
  const node = new Map<number, number>()
  const nodes: number[] = []
  const wide = [many[0] + 1, many[1] + 1, many[2] + 1]
  const FINE = 5 // samples along each side of a cube
  const small = side / FINE
  for (let k = 0; k < many[2]; k++) {
    for (let j = 0; j < many[1]; j++) {
      for (let i = 0; i < many[0]; i++) {
        const corner: Triple = [low[0] + i * side, low[1] + j * side, low[2] + k * side]
        const center = farOf(field, add(corner, [0.5, 0.5, 0.5], side))
        if (center > side * 0.8661) continue // none of it can be in the body
        let full = 0
        if (center < -side * 0.8661) full = 1
        else {
          for (let s = 0; s < FINE ** 3; s++) {
            const p = add(
              corner,
              [
                (s % FINE) + 0.5,
                (Math.floor(s / FINE) % FINE) + 0.5,
                Math.floor(s / FINE ** 2) + 0.5,
              ],
              small,
            )
            // a sample is a small cube: how much of it is inside, from how far its middle is
            full += Math.min(Math.max(0.5 - farOf(field, p) / small, 0), 1)
          }
          full /= FINE ** 3
        }
        if (full < 0.004) continue
        const corners: number[] = []
        for (let c = 0; c < 8; c++) {
          const at = [i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)]
          const key = at[0] + wide[0] * (at[1] + wide[1] * at[2])
          let name = node.get(key)
          if (name === undefined) {
            name = nodes.length / 3
            node.set(key, name)
            nodes.push(low[0] + at[0] * side, low[1] + at[1] * side, low[2] + at[2] * side)
          }
          corners.push(name)
        }
        cubes.push({ corners, place: [i, j, k], fill: full, outer: center > -1.05 * side })
      }
    }
  }
  if (cubes.length === 0) {
    throw new RangeError('the shape of a soft body holds nothing')
  }
  const volume = cubes.reduce((sum, cube) => sum + cube.fill, 0) * side ** 3
  // an almost empty cube is as heavy, and as stiff, as one a fifth full
  const shares = new Float32Array(nodes.length / 3)
  for (const cube of cubes) {
    cube.fill = Math.max(cube.fill, LEAST_FILL)
    for (const c of cube.corners) shares[c] += cube.fill / 8
  }
  // nor is a node at a corner lighter than half of one inside: the lightest node says how stiff a
  // material can be solved, and a cube with an eighth of the mass at its corners trembled from
  // 150 kPa on
  for (let k = 0; k < shares.length; k++) shares[k] = Math.max(shares[k], LEAST_NODE)
  const whole = shares.reduce((sum, v) => sum + v, 0)
  for (let k = 0; k < shares.length; k++) shares[k] /= whole
  const beside = new Int32Array((nodes.length / 3) * 6)
  for (const [key, name] of node) {
    const i = key % wide[0]
    const j = Math.floor(key / wide[0]) % wide[1]
    const k = Math.floor(key / (wide[0] * wide[1]))
    ;[
      [i - 1, j, k],
      [i + 1, j, k],
      [i, j - 1, k],
      [i, j + 1, k],
      [i, j, k - 1],
      [i, j, k + 1],
    ].forEach(([x, y, z], n) => {
      const out = x < 0 || y < 0 || z < 0 || x >= wide[0] || y >= wide[1] || z >= wide[2]
      beside[name * 6 + n] = out ? -1 : (node.get(x + wide[0] * (y + wide[1] * z)) ?? -1)
    })
  }
  const cage: Cage = {
    side,
    low,
    nodes: Float32Array.from(nodes),
    shares,
    beside,
    cubes,
    points: {
      rest: new Float32Array(0),
      nodes: new Uint32Array(0),
      weights: new Float32Array(0),
      outward: new Float32Array(0),
    },
    skin: SKIN * side,
    volume,
    field,
  }
  // ---- the points of its surface: each goes in until the small ball at it only touches the
  // surface; in a part thinner than that ball, to the middle of the part
  const rest: number[] = []
  const carriers: number[] = []
  const weights: number[] = []
  const outward: number[] = []
  const e = field.kind === FIELD_TEXELS ? field.texel / 2 : side * 1e-3
  const outer: OnSurface[] = []
  for (let k = 0; k < nodes.length; k += 3) {
    let p: Triple = [nodes[k], nodes[k + 1], nodes[k + 2]]
    if (farOf(field, p) < -side / 4) continue
    let way = wayOut(field, p, e)
    for (let go = 0; go < 6; go++) {
      const d = farOf(field, p)
      if (Math.abs(d) < side * 1e-3) break
      way = wayOut(field, p, e)
      p = add(p, way, -d)
    }
    // at a corner or an edge the way out is the one between its faces: from a hair outside
    if (Math.abs(farOf(field, p)) < side * 0.05) outer.push({ at: p, way })
  }
  for (const { at, way } of coverOf(shape, outer, side)) {
    let p = at
    let deepest = Number.POSITIVE_INFINITY
    let kept = at
    for (let go = 0; go < 12; go++) {
      const d = farOf(field, p)
      if (d < deepest) {
        deepest = d
        kept = p
      }
      const left = d + cage.skin
      if (Math.abs(left) < cage.skin * 0.02) break
      p = add(p, go < 4 ? way : wayOut(field, p, e), -left)
    }
    const on = Math.abs(farOf(field, p) + cage.skin) < cage.skin * 0.3 ? p : kept
    rest.push(...on)
    const { nodes: four, weights: each, slope } = carriedBy(cage, on)
    carriers.push(...four)
    weights.push(...each)
    const long = Math.max(Math.hypot(way[0], way[1], way[2]), 1e-9)
    outward.push(...slope.map((s) => dot(s, way) / long))
  }
  cage.points = {
    rest: Float32Array.from(rest),
    nodes: Uint32Array.from(carriers),
    weights: Float32Array.from(weights),
    outward: Float32Array.from(outward),
  }
  return cage
}
