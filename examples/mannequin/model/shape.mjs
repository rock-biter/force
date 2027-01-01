// The mannequin, step 2: its shape as signed distance fields, from the points of ./body.mjs. In
// meters: x to its left, y up, z forward, the origin in the middle of the chest.
import { readFileSync } from 'node:fs'
import { ARM, CUTS } from './cuts.ts'

/**
 * The distance from a skin given by points with normals: near it, the mean of how far a place is from
 * the plane of each point around, the nearer the more (implicit moving least squares).
 */
function fieldOf(name) {
  const bytes = readFileSync(new URL(`work/${name}.points`, import.meta.url))
  const rows = new Float32Array(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  )
  const WIDE = 0.0055 // meters: how far a point counts
  const CELL = 0.016
  const grid = new Map()
  const key = (i, j, k) => (i + 128) * 65536 + (j + 128) * 256 + k + 128
  for (let r = 0; r < rows.length; r += 6) {
    const at = key(...[0, 1, 2].map((k) => Math.floor(rows[r + k] / CELL)))
    if (!grid.has(at)) grid.set(at, [])
    grid.get(at).push(r)
  }
  // far from the skin a place asks its cell, which knows a point near it: told from cell to cell
  const SIDE = 64
  const index = (i, j, k) => (i + SIDE / 2) * SIDE * SIDE + (j + SIDE / 2) * SIDE + k + SIDE / 2
  const own = new Int32Array(SIDE ** 3).fill(-1)
  const gap = (r, c) => Math.hypot(...c.map((v, k) => (v + 0.5) * CELL - rows[r + k]))
  let edge = []
  for (const list of grid.values()) {
    const cell = [0, 1, 2].map((k) => Math.floor(rows[list[0] + k] / CELL))
    own[index(...cell)] = list.reduce((a, b) => (gap(b, cell) < gap(a, cell) ? b : a))
    edge.push(cell)
  }
  while (edge.length) {
    const next = new Map()
    for (const cell of edge) {
      const r = own[index(...cell)]
      for (let n = 0; n < 27; n++) {
        const c = [
          cell[0] + (n % 3) - 1,
          cell[1] + (Math.floor(n / 3) % 3) - 1,
          cell[2] + Math.floor(n / 9) - 1,
        ]
        if (c.some((v) => v < -SIDE / 2 || v >= SIDE / 2)) continue
        const at = index(...c)
        if (own[at] >= 0 && gap(own[at], c) <= gap(r, c) + 1e-9) continue
        own[at] = r
        next.set(at, c)
      }
    }
    edge = [...next.values()]
  }
  return (p) => {
    const cell = p.map((v) => Math.floor(v / CELL))
    let sum = 0
    let all = 0
    for (let n = 0; n < 27; n++) {
      const [i, j, k] = [(n % 3) - 1, (Math.floor(n / 3) % 3) - 1, Math.floor(n / 9) - 1]
      for (const r of grid.get(key(cell[0] + i, cell[1] + j, cell[2] + k)) ?? []) {
        const [x, y, z] = [p[0] - rows[r], p[1] - rows[r + 1], p[2] - rows[r + 2]]
        const far = x * x + y * y + z * z
        if (far > CELL * CELL) continue
        const weight = Math.exp(-far / (WIDE * WIDE))
        sum += weight * (x * rows[r + 3] + y * rows[r + 4] + z * rows[r + 5])
        all += weight
      }
    }
    if (all > 1e-3) return sum / all
    // not near: the nearest point, from the one its cell knows
    let r = own[index(...cell.map((v) => Math.min(Math.max(v, -SIDE / 2), SIDE / 2 - 1)))]
    const from = (q) =>
      (p[0] - rows[q]) ** 2 + (p[1] - rows[q + 1]) ** 2 + (p[2] - rows[q + 2]) ** 2
    for (let round = 0; round < 2; round++) {
      const at = [0, 1, 2].map((k) => Math.floor(rows[r + k] / CELL))
      for (let n = 0; n < 27; n++) {
        const near = key(
          at[0] + (n % 3) - 1,
          at[1] + (Math.floor(n / 3) % 3) - 1,
          at[2] + Math.floor(n / 9) - 1,
        )
        for (const q of grid.get(near) ?? []) if (from(q) < from(r)) r = q
      }
    }
    const way = [0, 1, 2].map((k) => p[k] - rows[r + k])
    const out = way.reduce((d, v, k) => d + v * rows[r + 3 + k], 0)
    return Math.sign(out) * Math.hypot(...way)
  }
}

const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.max(a, b) + h * h * k * 0.25
}
/** GLSL's smoothstep. */
const step = (a, b, v) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}
const beyond = ({ at, out }, p) => out.reduce((sum, v, k) => sum + v * (p[k] - at[k]), 0)
/** How far a place is from a cut, on the side it takes away. */
export const cuts = (p) => {
  const q = [Math.abs(p[0]), p[1], p[2]]
  return [
    beyond(CUTS.neck, q),
    beyond(CUTS.hips, q),
    q[0] > ARM.out && q[1] > ARM.up && q[2] < ARM.front ? beyond(CUTS.arm, q) : -1,
  ]
}
const whole = fieldOf('full')
const bare = fieldOf('flat')
const UPPER = 0.024 // meters
/**
 * The flat chest, and a little less of it above the breast: there too the skin and the fat under it
 * give, less and less on the way up, and stop short of the collarbone. Not on the breastbone.
 */
const chest = (p) => {
  const [x, y, z] = p
  const high = step(-0.01, 0.05, y) * step(0.155, 0.095, y)
  const wide = step(0.008, 0.045, x) * step(0.17, 0.135, x)
  return bare(p) + UPPER * high * wide * step(-0.02, 0.02, z)
}
const cut = (d, p) => cuts(p).reduce((sum, c) => smax(sum, c, 0.005), d)
const half = (p) => [Math.abs(p[0]), p[1], p[2]] // both sides are the left one
/** All of it. */
export const skin = (p) => cut(whole(half(p)), p)
/** The mannequin with a flat chest: what is hard. */
export const hard = (p) => cut(chest(half(p)), p)

/**
 * The left breast, with 3 cm of root inside the chest: where the two differ by more than 8 mm. What
 * the chest holds is the root.
 */
export const flesh = (p) => {
  const [all, flat] = [whole(half(p)), chest(half(p))]
  const thin = 0.008 - (flat - all)
  return smax(smax(smax(all, thin, 0.006), -0.03 - flat, 0.008), 0.004 - p[0], 0.006)
}
/** How much a point of the skin goes with the soft part, 0 to 1: nothing where that is 12 mm away. */
export const softness = (p) => step(0.001, 0.022, hard(p)) * step(0.012, 0.004, flesh(half(p)))
