// The mannequin, step 1: the trunk of a grown woman, twice, with its breasts and with a flat chest.
// The shape is MakeHuman's (makehumancommunity.org): a body, and the ways it changes with age, build
// and cup, all given to the public domain (CC0). They are fetched once, into work/. What comes out is
// points on the two skins, 4 mm apart, with their normals: ./shape.mjs makes fields of them.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const COMMIT = 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482'
const FROM = `https://raw.githubusercontent.com/makehumancommunity/makehuman/${COMMIT}/makehuman/data/`
const OLD = 0.15 // between 25 years, MakeHuman's "young", and its "old"
const CUP = { small: 0.35, medium: 0.75, large: 1.08 }[process.argv[2] ?? 'medium']
if (!CUP) throw new Error('Expected small, medium or large')
const NEARER = process.argv[2] === 'large' ? 0.4 : 0.6 // how much nearer to each other than usual, 0 to 1: at 1 the breasts touch
const TALL = 1.7 // meters

const work = new URL('work/', import.meta.url)
mkdirSync(work, { recursive: true })
async function lines(path) {
  const file = new URL(path.replaceAll('/', '_'), work)
  if (!existsSync(file)) {
    const answer = await fetch(FROM + path)
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`)
    writeFileSync(file, await answer.text())
  }
  return readFileSync(file, 'utf8').split('\n')
}

// The body alone: the file has clothes' helpers too.
const base = []
const body = []
let group = ''
for (const line of await lines('3dobjs/base.obj')) {
  const [what, ...rest] = line.trim().split(/\s+/)
  if (what === 'v') base.push(rest.slice(0, 3).map(Number))
  else if (what === 'g') group = rest[0]
  else if (what === 'f' && group === 'body') body.push(rest.map((c) => Number.parseInt(c, 10) - 1))
}

/** The body with a cup: each target says by how much some of the points move. */
async function withCup(cup, much, nearer) {
  const points = base.map((p) => [...p])
  for (const [age, part] of [
    ['young', 1 - OLD],
    ['old', OLD],
  ]) {
    const usual = `female-${age}-averagemuscle-averageweight`
    const targets = [
      ...['african', 'asian', 'caucasian'].map((of) => [`macrodetails/${of}-female-${age}`, 1 / 3]),
      [`macrodetails/universal-${usual}`, 1],
      [`macrodetails/proportions/${usual}-idealproportions`, 0.5],
      [`breast/${usual}-${cup}-averagefirmness`, much],
      ['breast/breast-dist-decr', nearer],
    ]
    for (const [name, weight] of targets) {
      for (const line of await lines(`targets/${name}.target`)) {
        if (!line || line.startsWith('#')) continue
        const [i, ...by] = line.trim().split(/\s+/).map(Number)
        for (let k = 0; k < 3; k++) points[i][k] += part * weight * by[k]
      }
    }
  }
  return points
}
const full = await withCup('maxcup', CUP, NEARER)
const flat = await withCup('mincup', 1, 0)

// Meters, with the origin in the middle of the chest at the height of the breasts.
const used = [...new Set(body.flat())]
const range = (k, of) => [
  Math.min(...of.map((i) => full[i][k])),
  Math.max(...of.map((i) => full[i][k])),
]
const [low, high] = range(1, used)
const size = TALL / (high - low)
const height = (i) => (full[i][1] - low) * size
const chest = used.filter(
  (i) => height(i) > 1.1 && height(i) < 1.35 && Math.abs(full[i][0]) * size < 0.16,
)
const tip = chest.filter((i) => full[i][0] > 0).reduce((a, b) => (full[b][2] > full[a][2] ? b : a))
const level = chest.filter((i) => Math.abs(full[i][1] - full[tip][1]) * size < 0.02)
const back = Math.min(...level.map((i) => full[i][2]))
const front = Math.max(...level.map((i) => flat[i][2]))
const middle = [0, full[tip][1], (back + front) / 2]
console.log(`breasts ${height(tip).toFixed(2)} m up`)
for (const points of [full, flat]) {
  for (const p of points) for (let k = 0; k < 3; k++) p[k] = (p[k] - middle[k]) * size
}
// Extend the projection rather than extrapolating the cup past the point
// where the two inner folds intersect. Fade out at the rib cage.
if (process.argv[2] === 'large') {
  for (const p of full) {
    const t = Math.min(1, Math.max(0, (p[2] - 0.065) / 0.06))
    const away = Math.max(Math.abs(p[1]), Math.abs(p[0]) - 0.045)
    const u = Math.min(1, Math.max(0, (0.18 - away) / 0.07))
    const blend = t * t * (3 - 2 * t) * u * u * (3 - 2 * u)
    p[1] *= 1 + 0.12 * blend
    p[2] += 0.0127 * blend
  }
}
console.log('tip at', full[tip].map((v) => v.toFixed(3)).join(' '))

// The trunk, with some more on every side: ./shape.mjs cuts it flat.
const faces = body.filter((face) =>
  face.every((i) => Math.abs(full[i][0]) < 0.34 && full[i][1] > -0.48 && full[i][1] < 0.38),
)

// Where the nipple is: there the mesh is finest.
const near = new Map()
for (const face of faces) {
  face.forEach((i, k) => {
    for (const j of [face[(k + 1) % face.length], face[(k + face.length - 1) % face.length]]) {
      if (!near.has(i)) near.set(i, new Set())
      near.get(i).add(j)
    }
  })
}
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** How long the edges at a point are: the mesh is finest at the nipple. */
const edge = (i) =>
  [...near.get(i)].reduce((sum, j) => sum + far(full[i], full[j]), 0) / near.get(i).size
const breast = [...near.keys()].filter(
  (i) => full[i][2] > full[tip][2] - 0.05 && Math.abs(full[i][1]) < 0.06 && full[i][0] > 0.04,
)
const finest = breast.reduce((a, b) => (edge(b) < edge(a) ? b : a))
console.log('nipple at', full[finest].map((v) => v.toFixed(3)).join(' '))
const nipple = [...full[finest]]

/**
 * A mannequin has no nipples: the skin there becomes a smooth cap, the one that best goes on from the
 * ring of skin around it, 3 to 5 cm away: a height over a plane, with the curves of a paraboloid.
 */
function capped(points, normals) {
  const [CAP, RING] = [0.03, 0.05] // meters from the nipple
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  for (const side of [1, -1]) {
    const on = points.flatMap((p, i) => (p[0] * side > 0 ? [i] : []))
    const aim = [nipple[0] * side, nipple[1], nipple[2]]
    const middle = points[on.reduce((a, b) => (far(points[b], aim) < far(points[a], aim) ? b : a))]
    const around = on.filter((i) => far(points[i], middle) < RING)
    const ring = around.filter((i) => far(points[i], middle) > CAP)
    const up = [0, 1, 2].map((k) => ring.reduce((sum, i) => sum + normals[i][k], 0))
    const long = Math.hypot(...up)
    for (let k = 0; k < 3; k++) up[k] /= long
    const across = [up[2], 0, -up[0]].map((v) => v / Math.hypot(up[0], up[2]))
    const along = [0, 1, 2].map((k) => {
      const [a, b] = [(k + 1) % 3, (k + 2) % 3]
      return up[a] * across[b] - up[b] * across[a]
    })
    const seen = (p) => {
      const d = p.map((v, k) => v - middle[k])
      return [dot(d, across), dot(d, along), dot(d, up)]
    }
    const terms = (x, y) => [1, x * 30, y * 30, x * x * 900, x * y * 900, y * y * 900]
    // least squares: six numbers
    const rows = Array.from({ length: 6 }, () => new Array(7).fill(0))
    for (const i of ring) {
      const [x, y, z] = seen(points[i])
      const t = terms(x, y)
      for (let a = 0; a < 6; a++) {
        for (let b = 0; b < 6; b++) rows[a][b] += t[a] * t[b]
        rows[a][6] += t[a] * z
      }
    }
    for (let a = 0; a < 6; a++) {
      const best = [...rows.keys()]
        .slice(a)
        .reduce((m, b) => (Math.abs(rows[b][a]) > Math.abs(rows[m][a]) ? b : m))
      ;[rows[a], rows[best]] = [rows[best], rows[a]]
      for (let b = 0; b < 6; b++) {
        if (b === a) continue
        const f = rows[b][a] / rows[a][a]
        for (let c = a; c < 7; c++) rows[b][c] -= f * rows[a][c]
      }
    }
    const fit = rows.map((row, a) => row[6] / row[a])
    const center = [...middle]
    for (const i of around) {
      const [x, y, z] = seen(points[i])
      const wanted = terms(x, y).reduce((sum, t, a) => sum + t * fit[a], 0)
      const t = Math.min(Math.max((RING - far(points[i], center)) / (RING - CAP), 0), 1)
      const by = t * t * (3 - 2 * t) * (wanted - z)
      points[i] = points[i].map((v, k) => v + up[k] * by)
    }
  }
}

/** Each quad as four, rounder (Catmull and Clark 1978). */
function rounder({ points, faces }) {
  const edges = new Map()
  const middles = faces.map((face) =>
    [0, 1, 2].map((k) => face.reduce((sum, i) => sum + points[i][k], 0) / face.length),
  )
  const out = [...points.map(() => null), ...middles]
  const of = points.map(() => ({ middles: [], edges: [], open: [] }))
  faces.forEach((face, f) => {
    face.forEach((i, k) => {
      const j = face[(k + 1) % face.length]
      const key = Math.min(i, j) * points.length + Math.max(i, j)
      if (!edges.has(key)) edges.set(key, { ends: [i, j], sides: [] })
      edges.get(key).sides.push(f)
      of[i].middles.push(middles[f])
    })
  })
  const mean = (list) => [0, 1, 2].map((k) => list.reduce((sum, p) => sum + p[k], 0) / list.length)
  for (const edge of edges.values()) {
    const ends = edge.ends.map((i) => points[i])
    const half = mean(ends)
    edge.at = out.length
    out.push(edge.sides.length === 2 ? mean([...ends, ...edge.sides.map((f) => middles[f])]) : half)
    for (const i of edge.ends) (edge.sides.length === 2 ? of[i].edges : of[i].open).push(half)
  }
  points.forEach((p, i) => {
    const { middles: m, edges: e, open } = of[i]
    if (open.length) out[i] = mean([...open, p, p])
    else if (!m.length) out[i] = p
    else {
      const [a, b, n] = [mean(m), mean(e), m.length]
      out[i] = p.map((v, k) => (a[k] + 2 * b[k] + (n - 3) * v) / n)
    }
  })
  const quads = faces.flatMap((face, f) =>
    face.map((i, k) => {
      const [j, h] = [face[(k + 1) % face.length], face[(k + face.length - 1) % face.length]]
      const edge = (a, b) => edges.get(Math.min(a, b) * points.length + Math.max(a, b)).at
      return [i, edge(i, j), points.length + f, edge(h, i)]
    }),
  )
  return { points: out, faces: quads }
}
function normalsOf({ points, faces }) {
  const normals = points.map(() => [0, 0, 0])
  for (const [a, b, c, d] of faces) {
    const [u, v] = [
      [c, a],
      [d, b],
    ].map(([to, from]) => points[to].map((x, k) => x - points[from][k]))
    const out = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (const i of [a, b, c, d]) for (let k = 0; k < 3; k++) normals[i][k] += out[k]
  }
  return normals
}
for (const [name, points] of [
  ['full', full],
  ['flat', flat],
]) {
  const number = new Map()
  const own = []
  const few = faces.map((face) =>
    face.map((i) => {
      if (!number.has(i)) number.set(i, own.push(points[i]) - 1)
      return number.get(i)
    }),
  )
  const skin = rounder(rounder({ points: own, faces: few }))
  let normals = normalsOf(skin)
  capped(skin.points, normals)
  normals = normalsOf(skin)
  const rows = skin.points.flatMap((p, i) => {
    const long = Math.hypot(...normals[i])
    return long > 0 ? [...p, ...normals[i].map((v) => v / long)] : []
  })
  writeFileSync(new URL(`${name}.points`, work), Float32Array.from(rows))
  console.log(`${name}: ${rows.length / 6} points`)
}
