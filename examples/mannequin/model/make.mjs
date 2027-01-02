// The mannequin, step 3: ../mannequin.glb, from the fields of ./shape.mjs, and ../chest.bin. Two
// meshes: the skin, laid flat for its checks, with two numbers a point (how soft it is, how much
// light the folds leave), and the closed surface of the left breast, the shape of a soft body.
import { writeFileSync } from 'node:fs'
import { flatten } from '../../kit/model/flatten.mjs'
import { writeGlb } from '../../kit/model/glb.mjs'
import { net } from '../../kit/model/net.mjs'
import { cuts, flesh, hard, skin, softness } from './shape.mjs'

const size = process.argv[2] ?? 'medium'
const suffix = size === 'medium' ? '' : `-${size}`

/** The way out of a field at a point, and how steep it is there. */
const slope = (field, p, e = 0.0008) => {
  const g = [0, 1, 2].map((k) => {
    const [a, b] = [[...p], [...p]]
    a[k] += e
    b[k] -= e
    return (field(a) - field(b)) / (2 * e)
  })
  const long = Math.hypot(...g) || 1
  return { out: g.map((v) => v / long), long }
}

/** The surface where a field is zero: its points put exactly on it, their normals, triangles. */
function mesh(field, low, high, cell) {
  const { points, quads } = net(field, low, high, cell)
  const NORMAL = new Float32Array(points.length)
  for (let i = 0; i < points.length; i += 3) {
    let p = [...points.subarray(i, i + 3)]
    for (let round = 0; round < 2; round++) {
      const { out, long } = slope(field, p)
      const back = Math.min(Math.max(field(p) / long, -cell / 3), cell / 3)
      p = p.map((v, k) => v - out[k] * back)
    }
    points.set(p, i)
    NORMAL.set(slope(field, p).out, i)
  }
  const index = []
  for (let i = 0; i < quads.length; i += 4) {
    const [a, b, c, d] = quads.subarray(i, i + 4)
    index.push(a, b, c, a, c, d)
  }
  return { POSITION: points, NORMAL, index }
}

const body = mesh(skin, [-0.3, -0.32, -0.2], [0.3, 0.33, 0.24], 0.006)

// Laid flat for its checks, in pieces cut as a tailor would: a front and a back, sewn at the sides,
// along the arms and over the shoulders; the flat cuts of the mannequin; and a dart under each breast,
// in the crease, without which a round thing does not lie flat.
const [FRONT, BACK, BREAST, FLAT] = [0, 1, 2, 3]
const flat = flatten(body.POSITION, body.index, {
  sideOf(p) {
    if (cuts(p).some((d) => d > -0.0015)) return FLAT
    if (p[2] < -0.045) return BACK
    return hard(p) > 0.012 ? BREAST : FRONT
  },
  cutAt([, y], one, other) {
    const sewn = Math.min(one, other) === FRONT && Math.max(one, other) === BREAST
    return !sewn || y < -0.03 // the breast is one with the front, but for the dart
  },
  start: [0, 0, 0.2],
})
const of = (array) =>
  Float32Array.from(flat.whose.flatMap((i) => [...array.subarray(i * 3, i * 3 + 3)]))
const [POSITION, NORMAL] = [of(body.POSITION), of(body.NORMAL)]
const points = flat.whose.length
const _BUST = new Float32Array(points * 2)
for (let i = 0; i < points; i++) {
  const p = [...POSITION.subarray(i * 3, i * 3 + 3)]
  const n = [...NORMAL.subarray(i * 3, i * 3 + 3)]
  // the light lost in folds: what a few steps along the normal find in the way
  let lost = 0
  for (const d of [0.006, 0.012, 0.025, 0.05, 0.08]) {
    lost += Math.max(0, d - skin(p.map((v, k) => v + n[k] * d))) / d
  }
  _BUST.set([softness(p), 1 - 0.8 * Math.min(lost / 4, 1)], i * 2)
}
writeGlb(
  new URL(`../mannequin${suffix}.glb`, import.meta.url).pathname,
  {
    skin: { POSITION, NORMAL, TEXCOORD_0: flat.uv, _BUST, index: flat.corners },
    flesh:
      size === 'large'
        ? mesh(flesh, [-0.01, -0.134, -0.014], [0.24, 0.18, 0.24], 0.0072)
        : mesh(flesh, [-0.01, -0.14, -0.02], [0.24, 0.18, 0.24], 0.007),
  },
  'examples/mannequin/model',
)

// The hard chest for the page, which asks it what of the flesh is held: how far each place of a grid
// is from it. Seven numbers first: a corner, the side of a cell, how many places each way.
const LOW = [0, -0.16, -0.16]
const MANY = [22, 37, 37]
const STEP = 0.01
const places = []
for (let k = 0; k < MANY[2]; k++) {
  for (let j = 0; j < MANY[1]; j++) {
    for (let i = 0; i < MANY[0]; i++) {
      places.push(hard([LOW[0] + i * STEP, LOW[1] + j * STEP, LOW[2] + k * STEP]))
    }
  }
}
writeFileSync(
  new URL(`../chest${suffix}.bin`, import.meta.url),
  Float32Array.from([...LOW, STEP, ...MANY, ...places]),
)
