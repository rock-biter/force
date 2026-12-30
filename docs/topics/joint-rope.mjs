// A rope of particles tied to a rigid body, on the CPU: how the two can share the pull. Chapter 203.
// Run with: node docs/topics/joint-rope.mjs, a few seconds.
//
// The rope: 20 pieces of 10 cm, 1 kg in all, from a fixed point, solved as FORCE solves its springs
// (XPBD, a few passes in each substep, two groups). At its end a box of 20 cm, tied at the middle of a side,
// so that a pull turns it too. Everything is let go level, and swings for 6 s.
//
// `once`: the last particle is put on the box before every pass; how far the rope then pulls it,
// times its mass, goes to the box once, when the passes are over, as a soft body does with the body
// that holds it (soft-carry.wgsl).
// `each`: after every pass the last particle and the box close the gap between them, each by how light it is.
// `tether`: and after every pass the box is brought back, if it is farther from the fixed point than
// the rope is long. So the box cannot be too far: what is left to look at is the rope, how much
// longer than 2 m its pieces are together.

import { add, box, cross, dot, rotate, size, sub } from './joint.mjs'

const G = 9.81
const PIECES = 20
const LONG = 0.1

const mul = (a, s) => a.map((x) => x * s)
const back = (q) => [-q[0], -q[1], -q[2], q[3]]
const times = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
const turnBy = (q, w) => {
  const d = times([w[0] / 2, w[1] / 2, w[2] / 2, 0], q)
  const r = q.map((x, i) => x + d[i])
  return mul(r, 1 / Math.hypot(...r))
}

/** The most the box was too far, and the most the rope was too long, in meters. */
const run = (way, heavy, substeps, passes, tether) => {
  const mass = 1 / PIECES
  const rope = Array.from({ length: PIECES + 1 }, (_, k) => ({
    x: [k * LONG, 0, 0],
    v: [0, 0, 0],
    light: k ? 1 / mass : 0,
  }))
  const load = box([PIECES * LONG + 0.1, 0, 0], [0.2, 0.2, 0.2], heavy)
  const side = [-0.1, 0, 0]
  const last = rope[PIECES]
  const h = 1 / 60 / substeps
  const knot = () => add(load.x, rotate(load.q, side))
  const ease = (lever) =>
    rotate(
      load.q,
      rotate(back(load.q), lever).map((x, k) => x / load.moments[k]),
    )
  const push = (by) => {
    const turn = ease(cross(rotate(load.q, side), by))
    load.x = add(load.x, by, 1 / heavy)
    load.q = turnBy(load.q, turn)
  }
  /** Brings the knot within `most` of a point; `other` is the particle there, if it can move. */
  const pullIn = (point, most, other) => {
    const gap = sub(knot(), point)
    const wide = size(gap)
    if (wide < 1e-12 || wide <= most) return
    const n = mul(gap, 1 / wide)
    const lever = cross(rotate(load.q, side), n)
    const by = (wide - most) / (1 / heavy + dot(lever, ease(lever)) + (other?.light ?? 0))
    if (other) other.x = add(other.x, n, by * other.light)
    push(mul(n, -by))
  }
  let far = 0
  let long = 0
  for (let n = 0; n < 360 * substeps; n++) {
    const before = rope.map((p) => p.x)
    const was = { x: load.x, q: load.q }
    for (const p of rope) if (p.light) p.x = add(add(p.x, p.v, h), [0, -G * h * h, 0])
    load.x = add(add(load.x, load.v, h), [0, -G * h * h, 0])
    load.q = turnBy(load.q, mul(load.w, h))
    let pulled = [0, 0, 0]
    for (let pass = 0; pass < passes; pass++) {
      if (way === 'once') last.x = knot()
      for (const group of [0, 1])
        for (let i = group; i < PIECES; i += 2) {
          const [a, b] = [rope[i], rope[i + 1]]
          const gap = sub(b.x, a.x)
          const by = (1 - LONG / size(gap)) / (a.light + b.light)
          a.x = add(a.x, gap, by * a.light)
          b.x = add(b.x, gap, -by * b.light)
        }
      if (way === 'once') pulled = add(pulled, sub(last.x, knot()), mass)
      else pullIn(last.x, 0, last)
      if (tether) pullIn(rope[0].x, PIECES * LONG)
    }
    if (way === 'once') {
      push(pulled)
      last.x = knot()
    }
    rope.forEach((p, i) => {
      p.v = mul(sub(p.x, before[i]), 1 / h)
    })
    const d = times(load.q, back(was.q))
    load.v = mul(sub(load.x, was.x), 1 / h)
    load.w = mul(d.slice(0, 3), (d[3] < 0 ? -2 : 2) / h)
    far = Math.max(far, size(knot()) - PIECES * LONG)
    const pieces = rope.slice(1).map((p, i) => size(sub(p.x, rope[i].x)))
    long = Math.max(long, pieces.reduce((sum, x) => sum + x, 0) - PIECES * LONG)
  }
  return { far, long }
}

const loads = [1, 10, 100, 1000]
console.log(
  'A rope of 2 m and 1 kg with a box at its end: how much too far the box went, and how much',
)
console.log('longer than 2 m the rope was, in mm. FORCE: 2 × 3 with ropes, 3 × 4 with a cloth too.')
console.log(' '.repeat(32) + loads.map((x) => `${x} kg`.padStart(16)).join(''))
for (const [substeps, passes] of [
  [2, 3],
  [3, 4],
  [8, 1],
])
  for (const tether of [false, true])
    for (const way of ['once', 'each']) {
      const name = `${substeps} substeps × ${passes}, ${way}${tether ? ', tether' : ''}`
      const cells = loads.map((heavy) => {
        const { far, long } = run(way, heavy, substeps, passes, tether)
        return `${(far * 1000).toFixed(0)} / ${(long * 1000).toFixed(0)}`.padStart(16)
      })
      console.log(name.padEnd(32) + cells.join(''))
    }
