// How near is the surface a soft body collides with to the surface it is drawn with?
// Run it with: node docs/topics/soft-body-surface.mjs   (a minute)
//
// Four ways to meet a soft body, on the same bodies, at rest and bent:
//
// - spheres: the body is met as the spheres it is filled with, one diameter apart, the outer ones
//   moved to touch its surface from inside (decision 132 as first written);
// - normals: the same spheres, each met as a piece of a plane, along the normal of the surface
//   there, blended over the ones in reach: what we do for a cloth (decisions 047 and 094);
// - triangles: the outer corners of the lattice moved onto the surface, and the triangles between
//   them (the cage of the article "Squishies", Rapier, Bullet);
// - field: the lattice as it is, a little larger than the body; a point is looked for among its
//   deformed tetrahedra, brought back to where it would be in the body at rest, and there the
//   distance from the surface at rest is read (McAdams and others, 2011).
//
// A probe, a sphere of radius q, comes down on the body along the normal of its true surface, at
// many places. Where does each way say they touch? The error is how far that is from where the
// probe touches the true surface, in millimeters; and the angle between the push and the normal.

import { CUBE_TETS } from '../../src/cage.ts'

/** The points of a lattice so far apart, centered on the body, whose place is in it. */
function fill(shape, apart) {
  const n = shape.half.map((h) => Math.max(Math.floor((2 * h) / apart + 1e-6), 1))
  const points = []
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) {
        const p = [i, j, k].map((v, a) => (v - (n[a] - 1) / 2) * apart)
        if (shape.far(p) < 0) points.push(p)
      }
  return points
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const unit = (a) => add([0, 0, 0], a, 1 / Math.max(len(a), 1e-12))
let seed = 1
const random = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

// ---- the bodies: a signed distance each, below 0 inside
const SHAPES = {
  ball: { half: [0.36, 0.36, 0.36], far: (p) => len(p) - 0.36 },
  doughnut: {
    half: [0.51, 0.51, 0.17],
    far: (p) => Math.hypot(Math.hypot(p[0], p[1]) - 0.34, p[2]) - 0.17,
  },
  box: {
    half: [0.32, 0.2, 0.24],
    far: (p) => {
      const q = [Math.abs(p[0]) - 0.32, Math.abs(p[1]) - 0.2, Math.abs(p[2]) - 0.24]
      return len(q.map((v) => Math.max(v, 0))) + Math.min(Math.max(q[0], q[1], q[2]), 0)
    },
  },
}
const gradient = (far, p, e = 1e-5) =>
  unit(
    [0, 1, 2].map((a) => {
      const step = [0, 0, 0]
      step[a] = e
      return far(add(p, step)) - far(add(p, step, -1))
    }),
  )
/** The point of the surface at rest nearest to p. */
const nearest = (far, p) => {
  let at = p
  for (let k = 0; k < 6; k++) at = add(at, gradient(far, at), -far(at))
  return at
}

// ---- how a body is bent: pressed to 3/4, wider, and curved
const BENDS = {
  'at rest': (p) => p,
  bent: ([x, y, z]) => [
    1.12 * x + 0.12 * Math.sin(4 * y),
    0.75 * y + 0.35 * x * x,
    1.12 * z + 0.1 * Math.sin(3 * x),
  ],
}
const jacobian = (bend, p, e = 1e-5) =>
  [0, 1, 2].map((a) => {
    const step = [0, 0, 0]
    step[a] = e
    return add([0, 0, 0], sub(bend(add(p, step)), bend(add(p, step, -1))), 1 / (2 * e))
  })
/** A normal at rest, on the bent body: by the cofactors of the bend. */
const turned = (bend, p, n) => {
  const [a, b, c] = jacobian(bend, p)
  const [u, v, w] = [cross(b, c), cross(c, a), cross(a, b)]
  return unit([0, 1, 2].map((k) => u[k] * n[0] + v[k] * n[1] + w[k] * n[2]))
}

// ---- the four ways: each gives, for a probe at p, how far it is from touching, and the way out
function spheres(shape, bend, r, q) {
  const at = fill(shape, 2 * r).map((p) => {
    const far = shape.far(p)
    if (-far >= 2 * r) return bend(p)
    const on = nearest(shape.far, p)
    return bend(add(on, gradient(shape.far, on), -r))
  })
  const gap = (p) => {
    let least = 1e9
    let out
    for (const c of at) {
      const away = sub(p, c)
      const far = len(away) - r - q
      if (far < least) {
        least = far
        out = away
      }
    }
    return { far: least, out: unit(out) }
  }
  return { gap, elements: at.length }
}

function normals(shape, bend, r, q, reach = r + q) {
  // as a cloth with a thickness has it: the particles a little under the surface, by a third of a
  // radius, so that a probe that rests on the surface is still in reach of them. `reach`: how far
  // a probe looks for them; the round of the engine sees only two spheres that touch.
  const under = 0.3 * r
  const outer = []
  for (const p of fill(shape, 2 * r)) {
    if (-shape.far(p) >= 2 * r) continue
    const on = nearest(shape.far, p)
    const n = gradient(shape.far, on)
    const at = add(on, n, -under)
    outer.push({ at: bend(at), n: turned(bend, at, n) })
  }
  const gap = (p) => {
    let weight = 0
    let far = 0
    let out = [0, 0, 0]
    for (const { at, n } of outer) {
      const away = sub(p, at)
      if (len(away) >= reach) continue
      const height = dot(away, n)
      const w = Math.max(1 - Math.sqrt(Math.max(dot(away, away) - height * height, 0)) / reach, 0)
      weight += w
      far += height * w
      out = add(out, n, w)
    }
    if (weight === 0) return { far: 1, out: [0, 0, 0] } // it sees nothing
    return { far: far / weight - under - q, out: unit(out) }
  }
  return { gap, elements: outer.length }
}

/** The point of a triangle nearest to p. */
function onTriangle(p, a, b, c) {
  const ab = sub(b, a),
    ac = sub(c, a),
    ap = sub(p, a)
  const d1 = dot(ab, ap),
    d2 = dot(ac, ap)
  if (d1 <= 0 && d2 <= 0) return a
  const bp = sub(p, b),
    d3 = dot(ab, bp),
    d4 = dot(ac, bp)
  if (d3 >= 0 && d4 <= d3) return b
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, ab, d1 / (d1 - d3))
  const cp = sub(p, c),
    d5 = dot(ab, cp),
    d6 = dot(ac, cp)
  if (d6 >= 0 && d5 <= d6) return c
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, ac, d2 / (d2 - d6))
  const va = d3 * d6 - d5 * d4
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0)
    return add(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)))
  const s = 1 / (va + vb + vc)
  return add(add(a, ab, vb * s), ac, vc * s)
}

function triangles(shape, bend, L, q) {
  const cells = cage(shape, L)
  const names = new Map()
  const corners = []
  const faces = new Map()
  for (const { origin, odd } of cells) {
    const own = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => {
      const p = add(origin, [c & 1, (c >> 1) & 1, c >> 2], L)
      const name = p.map((v) => Math.round((v / L) * 2)).join()
      if (!names.has(name)) {
        names.set(name, corners.length)
        corners.push(p)
      }
      return names.get(name)
    })
    for (const tet of CUBE_TETS[odd]) {
      const c = tet.map((k) => own[k])
      for (let k = 0; k < 4; k++) {
        const face = c.filter((_, m) => m !== k)
        const name = [...face].sort((a, b) => a - b).join()
        if (faces.has(name)) faces.delete(name)
        else faces.set(name, { face, inside: c[k] })
      }
    }
  }
  const outer = new Set([...faces.values()].flatMap(({ face }) => face))
  const at = corners.map((p, i) => bend(outer.has(i) ? nearest(shape.far, p) : p))
  const list = [...faces.values()].map(({ face, inside }) => {
    const [a, b, c] = face.map((i) => at[i])
    let n = unit(cross(sub(b, a), sub(c, a)))
    if (dot(n, sub(at[inside], a)) > 0) n = add([0, 0, 0], n, -1)
    return { a, b, c, n }
  })
  const gap = (p) => {
    let least = 1e9
    let best
    for (const t of list) {
      const away = sub(p, onTriangle(p, t.a, t.b, t.c))
      const far = len(away)
      if (far < least) {
        least = far
        best = { away, n: t.n }
      }
    }
    const side = dot(best.away, best.n) >= 0 ? 1 : -1
    return {
      far: side * least - q,
      out: least > 1e-9 ? add([0, 0, 0], best.away, side / least) : best.n,
    }
  }
  return { gap, elements: list.length }
}

/** The lattice that covers a body: every cube it touches, and none of its corners moved. */
function cage(shape, L) {
  const n = shape.half.map((h) => Math.max(Math.ceil((2 * h) / L - 1e-6), 1))
  const low = n.map((m) => (-m * L) / 2)
  const cells = []
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) {
        const origin = [low[0] + i * L, low[1] + j * L, low[2] + k * L]
        let inside = 0
        for (let s = 0; s < 64; s++) {
          const p = add(
            origin,
            [((s & 3) + 0.5) / 4, (((s >> 2) & 3) + 0.5) / 4, ((s >> 4) + 0.5) / 4],
            L,
          )
          if (shape.far(p) < 0) inside++
        }
        if (inside) cells.push({ origin, odd: (i + j + k) & 1 })
      }
  return cells
}

function field(shape, bend, L, q, texel) {
  const cells = cage(shape, L)
  const tets = cells.flatMap(({ origin, odd }) =>
    CUBE_TETS[odd].map((tet) => {
      const rest = tet.map((c) => add(origin, [c & 1, (c >> 1) & 1, c >> 2], L))
      const now = rest.map(bend)
      const e = [sub(now[0], now[3]), sub(now[1], now[3]), sub(now[2], now[3])]
      const six = dot(e[0], cross(e[1], e[2]))
      return {
        rest,
        now,
        inverse: [cross(e[1], e[2]), cross(e[2], e[0]), cross(e[0], e[1])].map((v) =>
          add([0, 0, 0], v, 1 / six),
        ),
      }
    }),
  )
  // the distance at rest: exact, or read from a grid of so many meters a texel, with the straight
  // line between texels a texture gives
  const cache = new Map()
  const texelAt = (i, j, k) => {
    const name = `${i},${j},${k}`
    let v = cache.get(name)
    if (v === undefined) {
      v = shape.far([i * texel, j * texel, k * texel])
      cache.set(name, v)
    }
    return v
  }
  const far = texel
    ? (p) => {
        const g = p.map((v) => v / texel)
        const b = g.map(Math.floor)
        const f = g.map((v, a) => v - b[a])
        let sum = 0
        for (let c = 0; c < 8; c++) {
          const d = [c & 1, (c >> 1) & 1, c >> 2]
          sum +=
            texelAt(b[0] + d[0], b[1] + d[1], b[2] + d[2]) *
            d.reduce((w, v, a) => w * (v ? f[a] : 1 - f[a]), 1)
        }
        return sum
      }
    : shape.far
  const gap = (p) => {
    // the tetrahedron the point is in, or the one it is the least out of
    let best = -1e9
    let found
    let w
    for (const tet of tets) {
      const away = sub(p, tet.now[3])
      const b = tet.inverse.map((row) => dot(row, away))
      b.push(1 - b[0] - b[1] - b[2])
      const least = Math.min(...b)
      if (least > best) {
        best = least
        found = tet
        w = b
      }
    }
    const rest = found.rest.reduce((s, c, k) => add(s, c, w[k]), [0, 0, 0])
    const d = far(rest)
    const g = gradient(far, rest, texel ? texel / 2 : 1e-5)
    // the normal and the distance, by the bend of that tetrahedron
    const e = [0, 1, 2].map((k) => sub(found.rest[k], found.rest[3]))
    const pulled = e.map((v) => dot(v, g)) // how the distance changes along each edge
    const n = [0, 1, 2].map((a) => pulled.reduce((s, v, k) => s + v * found.inverse[k][a], 0))
    const steep = len(n)
    return { far: d / steep - q, out: add([0, 0, 0], n, 1 / steep) }
  }
  return { gap, elements: cells.length }
}

/** Points of the surface, about so far apart, carried by the cubes of the lattice they are in. */
function points(shape, bend, L, q, apart) {
  const cells = cage(shape, L)
  const inCube = (p) => {
    // the cube it is in, or the nearest one
    let cell
    let least = 1e9
    for (const one of cells) {
      const out = Math.max(...p.map((v, a) => Math.abs(v - one.origin[a] - L / 2))) - L / 2
      if (out < least) {
        least = out
        cell = one
      }
    }
    let best = -1e9
    let at
    for (const tet of CUBE_TETS[cell.odd]) {
      const c = tet.map((k) => add(cell.origin, [k & 1, (k >> 1) & 1, k >> 2], L))
      const e = [sub(c[0], c[3]), sub(c[1], c[3]), sub(c[2], c[3])]
      const six = dot(e[0], cross(e[1], e[2]))
      const b = [cross(e[1], e[2]), cross(e[2], e[0]), cross(e[0], e[1])].map(
        (v) => dot(v, sub(p, c[3])) / six,
      )
      b.push(1 - b[0] - b[1] - b[2])
      if (Math.min(...b) > best) {
        best = Math.min(...b)
        at = c.reduce((s, v, k) => add(s, bend(v), b[k]), [0, 0, 0])
      }
    }
    return at
  }
  // thrown on the surface, and kept where no other is nearer than `apart` × 0.7
  const rest = []
  for (let k = 0; k < 40000; k++) {
    const p = shape.half.map((h) => (random() * 2 - 1) * h * 1.05)
    if (Math.abs(shape.far(p)) > 0.02) continue
    const on = nearest(shape.far, p)
    if (!rest.some((o) => len(sub(o, on)) < apart * 0.7)) rest.push(on)
  }
  const at = rest.map(inCube)
  const gap = (p) => {
    let least = 1e9
    let out
    for (const c of at) {
      const away = sub(p, c)
      if (len(away) < least) {
        least = len(away)
        out = away
      }
    }
    return { far: least - q, out: unit(out) }
  }
  return { gap, elements: at.length }
}

// ---- the probe
const pick = (list, part) => list[Math.min(Math.floor(list.length * part), list.length - 1)]
function probe(shape, bend, way, q, many = 400) {
  const off = []
  const angles = []
  let holes = 0
  seed = 7
  while (off.length + holes < many) {
    const p = shape.half.map((h) => (random() * 2 - 1) * h * 1.1)
    if (Math.abs(shape.far(p)) > 0.04) continue
    const on = nearest(shape.far, p)
    const n = gradient(shape.far, add(on, gradient(shape.far, p), 1e-4))
    // a probe that does not fit there, as a large one in the hole of the doughnut
    if (shape.far(add(on, n, q)) < q - 1e-4) continue
    const surface = bend(on)
    const up = turned(bend, on, n)
    // the last height, coming down, where the two are apart
    let low = q - 0.03
    let high = q + 0.06
    if (way.gap(add(surface, up, q - 0.03)).far > 0) {
      holes++ // 3 cm deep in the body, and nothing says so
      continue
    }
    for (let k = 0; k < 26; k++) {
      const middle = (low + high) / 2
      if (way.gap(add(surface, up, middle)).far > 0) high = middle
      else low = middle
    }
    off.push(Math.abs(high - q) * 1000)
    angles.push(
      (Math.acos(Math.min(dot(way.gap(add(surface, up, high)).out, up), 1)) * 180) / Math.PI,
    )
  }
  off.sort((a, b) => a - b)
  angles.sort((a, b) => a - b)
  return { off, angles, holes: holes / many }
}

const WAYS = [
  ['spheres of 4 cm', (s, b, q) => spheres(s, b, 0.04, q)],
  ['spheres of 6 cm', (s, b, q) => spheres(s, b, 0.06, q)],
  ['spheres of 1 cm', (s, b, q) => spheres(s, b, 0.01, q)],
  ['normals, 4 cm', (s, b, q) => normals(s, b, 0.04, q)],
  ['normals, 4 cm, seen farther', (s, b, q) => normals(s, b, 0.04, q, 0.08 + q)],
  ['normals, 6 cm, seen farther', (s, b, q) => normals(s, b, 0.06, q, 0.12 + q)],
  ['triangles, cubes of 8 cm', (s, b, q) => triangles(s, b, 0.08, q)],
  ['triangles, cubes of 12 cm', (s, b, q) => triangles(s, b, 0.12, q)],
  ['field, cubes of 8 cm', (s, b, q) => field(s, b, 0.08, q)],
  ['field, cubes of 12 cm', (s, b, q) => field(s, b, 0.12, q)],
  ['field, 12 cm, texels of 2 cm', (s, b, q) => field(s, b, 0.12, q, 0.02)],
  ['points 4 cm apart, cubes 12', (s, b, q) => points(s, b, 0.12, q, 0.04)],
]
const only = process.argv[2]
for (const q of [0.04, 0.01, 0.2]) {
  for (const [bent, bend] of Object.entries(BENDS)) {
    console.log(
      `\na probe of ${q * 100} cm, bodies ${bent}: mm off, median / 95 of 100 / worst; degrees off, median / 95 of 100; holes`,
    )
    for (const [name, make] of WAYS) {
      if (only && !name.includes(only)) continue
      if (name === 'spheres of 1 cm' && q !== 0.01) continue
      if (
        name.startsWith('points') !== q > 0.1 &&
        (name.startsWith('points') || name.startsWith('field'))
      )
        continue
      const cells = [name.padEnd(29)]
      for (const [what, shape] of Object.entries(SHAPES)) {
        const way = make(shape, bend, q)
        const { off, angles, holes } = probe(
          shape,
          bend,
          way,
          q,
          name === 'spheres of 1 cm' ? 40 : 300,
        )
        const f = (v) => (v === undefined ? '-' : v.toFixed(1))
        cells.push(
          `${what} ${String(way.elements).padStart(5)}: ${f(pick(off, 0.5))} / ${f(pick(off, 0.95))} / ${f(off.at(-1))} mm, ${f(pick(angles, 0.5))} / ${f(pick(angles, 0.95))}°${holes ? `, holes ${Math.round(holes * 100)}%` : ''}`.padEnd(
            62,
          ),
        )
      }
      console.log(cells.join('| '))
    }
  }
}
