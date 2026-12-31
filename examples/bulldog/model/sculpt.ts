// The head of a bulldog as a signed distance field: x to its left, y up, z forward, in meters.
// Smooth unions of ellipsoids, round cones and tubes, as in GLSL raymarching. The page reads it too,
// to know which part of a lip is inside the head: ../lips.ts.
export type Point = readonly number[]
/** How far a point is from the surface of something, in meters: less than 0 inside. */
export type Field = (p: Point) => number

const sub = (a: Point, b: Point) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)
/** The nearer of two, rounded over k where they meet. */
export const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)
/** GLSL's smoothstep. */
export const step = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
/** An ellipsoid, turned by `rx` about x, `ry` about y then `rz` about z. */
const egg = (p: Point, c: Point, r: Point, turn?: Point) => {
  let q = sub(p, c)
  if (turn) q = unturn(q, turn)
  const k0 = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2])
  const k1 = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2)
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1
}
const unturn = ([x, y, z]: Point, [rx = 0, ry = 0, rz = 0]: Point) => {
  let c = Math.cos(-rz),
    s = Math.sin(-rz)
  ;[x, y] = [c * x - s * y, s * x + c * y]
  c = Math.cos(-ry)
  s = Math.sin(-ry)
  ;[x, z] = [c * x + s * z, -s * x + c * z]
  c = Math.cos(-rx)
  s = Math.sin(-rx)
  ;[y, z] = [c * y - s * z, s * y + c * z]
  return [x, y, z]
}
/** A tube through points, each [x, y, z, radius], by straight pieces: the nearest of its beads. */
const tube = (p: Point, points: Point[]) => {
  let best = 1e9
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]]
    const d = sub(b, a),
      e = sub(p, a)
    const t = clamp(
      (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2),
      0,
      1,
    )
    best = Math.min(
      best,
      Math.hypot(e[0] - d[0] * t, e[1] - d[1] * t, e[2] - d[2] * t) - (a[3] + (b[3] - a[3]) * t),
    )
  }
  return best
}
/** The same points made smooth, by Catmull and Rom. */
const smooth = (points: Point[], cuts = 6) => {
  const out: Point[] = []
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [
      points[Math.max(i - 1, 0)],
      points[i],
      points[i + 1],
      points[Math.min(i + 2, points.length - 1)],
    ]
    for (let k = 0; k < cuts; k++) {
      const t = k / cuts
      out.push(
        b.map(
          (_, j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3),
        ),
      )
    }
  }
  out.push(points[points.length - 1])
  return out
}

// Half of it is said, the other is its mirror.
const BROW = smooth([
  [0.035, 0.2, 0.44, 0.03],
  [0.12, 0.25, 0.43, 0.05],
  [0.24, 0.225, 0.37, 0.05],
  [0.33, 0.12, 0.28, 0.03],
])
const ROPE = smooth([
  [0, 0.145, 0.445, 0.05],
  [0.1, 0.12, 0.43, 0.048],
  [0.21, 0.015, 0.39, 0.04],
  [0.31, -0.085, 0.3, 0.03],
])
const BAG = smooth([
  [0.13, 0.055, 0.42, 0.018],
  [0.2, 0.03, 0.41, 0.026],
  [0.28, 0.055, 0.36, 0.02],
  [0.33, 0.1, 0.29, 0.012],
])
const LID = smooth([
  [0.135, 0.125, 0.4, 0.012],
  [0.19, 0.145, 0.412, 0.02],
  [0.25, 0.125, 0.385, 0.02],
  [0.285, 0.08, 0.34, 0.012],
])
const FOLD = smooth([
  [0.34, 0.0, 0.26, 0.02],
  [0.41, -0.1, 0.16, 0.035],
  [0.42, -0.24, 0.04, 0.035],
  [0.38, -0.36, -0.08, 0.02],
])
const CREASE = smooth([
  [0.0, 0.345, 0.41, 0.012],
  [0.1, 0.365, 0.38, 0.014],
  [0.2, 0.345, 0.33, 0.01],
])
const LIP = smooth([
  [0, -0.23, 0.475, 0.024],
  [0.07, -0.228, 0.465, 0.024],
  [0.15, -0.245, 0.4, 0.02],
])
const DEWLAP = smooth([
  [0, -0.47, 0.32, 0.05],
  [0.14, -0.47, 0.29, 0.055],
  [0.28, -0.44, 0.16, 0.05],
  [0.39, -0.38, -0.04, 0.03],
])
const COLLAR = smooth([
  [0, -0.62, 0.32, 0.06],
  [0.2, -0.61, 0.25, 0.06],
  [0.38, -0.55, 0.02, 0.045],
])
const EDGE = smooth([
  [0.035, -0.12, 0.535, 0.02],
  [0.1, -0.24, 0.55, 0.024],
  [0.2, -0.385, 0.485, 0.028],
  [0.3, -0.42, 0.34, 0.03],
  [0.37, -0.33, 0.2, 0.03],
])

/** The upper lip alone, which hangs over the jaw from beside the nose: the part that is soft. */
const jowl: Field = (p) => {
  const q = [Math.abs(p[0]), p[1], p[2]]
  let d = egg(q, [0.105, -0.075, 0.47], [0.12, 0.115, 0.14]) // beside the nose, where whiskers grow
  d = smin(d, egg(q, [0.2, -0.18, 0.42], [0.155, 0.22, 0.18], [0, 0.45, 0.25]), 0.12)
  d = smin(d, egg(q, [0.285, -0.28, 0.29], [0.105, 0.17, 0.17], [0, 0.55, 0.2]), 0.12)
  return smin(d, tube(q, EDGE), 0.07)
}
/** The ear: it stands on its root, folds and falls forward. */
export const ear: Field = (p) => {
  const q = [Math.abs(p[0]), p[1], p[2]]
  const root = egg(q, [0.38, 0.45, -0.02], [0.1, 0.07, 0.075], [0, 0, 0.5])
  return smin(root, egg(q, [0.475, 0.44, 0.07], [0.07, 0.125, 0.03], [-0.5, 0.75, 0.5]), 0.05)
}
/** All that is hard, with no lips. */
export const hard: Field = (p) => {
  const q = [Math.abs(p[0]), p[1], p[2]]
  let d = egg(q, [0, 0.16, 0], [0.43, 0.33, 0.4])
  d = smin(d, egg(q, [0.18, 0.27, 0.18], [0.21, 0.17, 0.21]), 0.12) // forehead, one bump each side
  d = smin(d, egg(q, [0.34, -0.02, 0.06], [0.17, 0.24, 0.24]), 0.14) // cheekbone
  d = smin(d, egg(q, [0, -0.06, 0.27], [0.27, 0.19, 0.2]), 0.1) // muzzle, behind the lips
  d = smin(d, egg(q, [0, -0.3, 0.3], [0.19, 0.1, 0.18]), 0.06) // lower jaw
  d = smin(d, tube(q, LIP), 0.03)
  d = smin(
    d,
    tube(
      [p[0], p[1], p[2]],
      [
        [0, -0.12, -0.12, 0.38],
        [0, -0.75, -0.24, 0.47],
      ],
    ),
    0.16,
  ) // neck
  d = smin(d, egg(q, [0.36, -0.92, -0.2], [0.36, 0.3, 0.36], [0, 0, -0.25]), 0.16) // shoulder
  d = smin(d, egg(q, [0, -0.93, 0.02], [0.36, 0.34, 0.34]), 0.16) // chest
  d = smin(d, tube(q, DEWLAP), 0.1)
  d = smin(d, tube(q, COLLAR), 0.1)
  d = smin(d, tube(q, FOLD), 0.08)
  d = smin(d, tube(q, BROW), 0.05)
  d = smax(d, -egg(q, [0.205, 0.095, 0.425], [0.07, 0.045, 0.07], [0, 0.35, -0.1]), 0.04) // eye socket
  d = smin(d, tube(q, BAG), 0.025)
  d = smin(d, tube(q, LID), 0.02)
  d = smin(d, tube(q, ROPE), 0.035)
  d = smax(
    d,
    -tube(q, [
      [0, 0.55, 0.2, 0.01],
      [0, 0.37, 0.42, 0.014],
      [0, 0.23, 0.46, 0.012],
    ]),
    0.06,
  ) // furrow
  d = smax(d, -tube(q, CREASE), 0.035)
  return smin(d, ear(p), 0.05)
}
export const nose: Field = (p) => {
  const q = [Math.abs(p[0]), p[1], p[2]]
  let d = smin(
    egg(q, [0, 0.055, 0.49], [0.08, 0.066, 0.055]),
    egg(q, [0.07, 0.04, 0.48], [0.055, 0.05, 0.045]),
    0.05,
  )
  d = smax(d, -egg(q, [0.056, 0.032, 0.545], [0.024, 0.018, 0.04], [0, -0.5, 0.5]), 0.015) // nostril
  return smax(
    d,
    -tube(q, [
      [0, -0.04, 0.545, 0.004],
      [0, 0.045, 0.555, 0.004],
    ]),
    0.02,
  )
}
const EYE = [0.205, 0.095, 0.362, 0.055]
export const eye: Field = (p) =>
  Math.hypot(Math.abs(p[0]) - EYE[0], p[1] - EYE[1], p[2] - EYE[2]) - EYE[3]
/** The two lower teeth that a bulldog cannot hide. */
export const tooth: Field = (p) =>
  tube(
    [Math.abs(p[0]), p[1], p[2]],
    smooth(
      [
        [0.055, -0.25, 0.465, 0.02],
        [0.06, -0.19, 0.487, 0.015],
        [0.063, -0.15, 0.495, 0.004],
      ],
      4,
    ),
  )
const FLOOR = -1.02
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** How much the lip is one with the head, 0 to 1: above, by the nose, and behind, at the corner of the mouth. */
export const joined: Field = (p) => Math.max(step(-0.15, -0.04, p[1]), step(0.2, 0.08, p[2]))
/** The lip with a gap of 18 mm between it and the jaw, where it is not joined: a flap. */
export const flap: Field = (p) => {
  const j = joined(p)
  return smax(jowl(p), mix(0.018, -0.2, j) - hard(p), 0.015)
}
/** The skin: all of it, cut flat below. */
export const skin: Field = (p) => {
  const j = joined(p)
  return smax(smin(smin(hard(p), flap(p), mix(0.001, 0.03, j)), nose(p), 0.02), FLOOR - p[1], 0.02)
}
/** How much a point of the skin goes with the soft lip, 0 to 1. */
export const softness: Field = (p) => {
  const h = hard(p)
  if (flap(p) > h + 0.004 || nose(p) < 0.004) return 0
  return mix(1, step(0.0, 0.07, h), joined(p))
}

/** The lip on the left, with 6 cm of root inside the head: what the skull holds. */
export const lip: Field = (p) => smax(smax(flap(p), -0.06 - hard(p), 0.01), 0.004 - p[0], 0.006)
