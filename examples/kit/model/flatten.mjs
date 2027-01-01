// Lays a skin flat for a pattern: every triangle as near as possible to its true size and shape
// (ARAP, Liu and others 2008), after cuts where nobody looks.

/**
 * `points`: three numbers each, in meters. `tri`: three points a triangle. `sideOf(middle, out)`: a
 * number for each triangle, by its middle and its normal; between two triangles with two numbers
 * there is a cut, where `cutAt(place, one, other)` says so. `start`: near what the pattern is truest.
 * Gives the points again, those on a cut more than once: `whose` point each was, `uv` in meters, and
 * the triangles on them.
 */
export function flatten(points, tri, { sideOf, cutAt = () => true, start }) {
  const n = points.length / 3,
    faces = tri.length / 3
  const at = (i) => [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]]
  const mid = (f) => {
    const [a, b, c] = [0, 1, 2].map((k) => at(tri[f * 3 + k]))
    return a.map((v, k) => (v + b[k] + c[k]) / 3)
  }
  const side = Int32Array.from({ length: faces }, (_, f) => {
    const [a, b, c] = [0, 1, 2].map((k) => at(tri[f * 3 + k]))
    const [u, v] = [b.map((x, k) => x - a[k]), c.map((x, k) => x - a[k])]
    const out = [0, 1, 2].map((k) => {
      const [i, j] = [(k + 1) % 3, (k + 2) % 3]
      return u[i] * v[j] - u[j] * v[i]
    })
    const long = Math.hypot(...out) || 1
    return sideOf(
      mid(f),
      out.map((x) => x / long),
    )
  })
  const edges = new Map()
  for (let f = 0; f < faces; f++)
    for (let k = 0; k < 3; k++) {
      const a = tri[f * 3 + k],
        b = tri[f * 3 + ((k + 1) % 3)]
      const key = Math.min(a, b) * n + Math.max(a, b)
      if (!edges.has(key)) edges.set(key, [])
      edges.get(key).push(f * 3 + k)
    }
  const parent = Int32Array.from({ length: faces * 3 }, (_, i) => i)
  const root = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const join = (a, b) => {
    parent[root(a)] = root(b)
  }
  let cut = 0
  for (const [, list] of edges) {
    if (list.length !== 2) continue
    const [c, d] = list,
      [f, g] = [Math.floor(c / 3), Math.floor(d / 3)]
    if (side[f] !== side[g] && cutAt(at(tri[c]), side[f], side[g])) {
      cut++
      continue
    }
    const next = (e) => 3 * Math.floor(e / 3) + (((e % 3) + 1) % 3)
    join(c, next(d))
    join(next(c), d)
  }
  const name = new Map(),
    corner = new Int32Array(faces * 3),
    whose = []
  for (let i = 0; i < faces * 3; i++) {
    const r = root(i)
    if (!name.has(r)) {
      name.set(r, whose.length)
      whose.push(tri[i])
    }
    corner[i] = name.get(r)
  }
  const m = whose.length
  // each triangle laid flat alone, and how much each of its edges counts (cotangents)
  const flat = new Float64Array(faces * 6),
    cot = new Float64Array(faces * 3)
  const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    length = (a) => Math.sqrt(dot(a, a))
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  const near = Array.from({ length: m }, () => new Map())
  for (let f = 0; f < faces; f++) {
    const [a, b, c] = [0, 1, 2].map((k) => at(tri[f * 3 + k]))
    const u = minus(b, a),
      v = minus(c, a),
      l = length(u) || 1e-9,
      x = dot(u, v) / l
    flat.set([0, 0, l, 0, x, Math.sqrt(Math.max(dot(v, v) - x * x, 1e-14))], f * 6)
    const P = [a, b, c]
    for (let k = 0; k < 3; k++) {
      // the edge k, k + 1 is seen from k + 2
      const o = P[(k + 2) % 3],
        s = minus(P[k], o),
        t = minus(P[(k + 1) % 3], o)
      const w = Math.min(Math.max(dot(s, t) / Math.max(length(cross(s, t)), 1e-12), 0.02), 20)
      cot[f * 3 + k] = w
      const [i, j] = [corner[f * 3 + k], corner[f * 3 + ((k + 1) % 3)]]
      near[i].set(j, (near[i].get(j) ?? 0) + w)
      near[j].set(i, (near[j].get(i) ?? 0) + w)
    }
  }
  // a start: from triangle to triangle, each unfolded on the one before, nearest to `from` first
  const byEdge = new Map()
  for (let f = 0; f < faces; f++)
    for (let k = 0; k < 3; k++) {
      const [i, j] = [corner[f * 3 + k], corner[f * 3 + ((k + 1) % 3)]]
      const key = Math.min(i, j) * m + Math.max(i, j)
      if (!byEdge.has(key)) byEdge.set(key, [])
      byEdge.get(key).push(f)
    }
  const uv = new Float64Array(m * 2),
    set = new Uint8Array(m),
    seen = new Uint8Array(faces)
  const order = (goal) => {
    // the pieces, each from its own middle
    let best = -1,
      d = 1e9
    for (let f = 0; f < faces; f++)
      if (!seen[f]) {
        const e = length(minus(mid(f), goal))
        if (e < d) {
          d = e
          best = f
        }
      }
    return best
  }
  let pieces = 0
  for (let f0 = order(start); f0 >= 0; f0 = order(start)) {
    pieces++
    const far = new Float64Array(faces).fill(1e9),
      heap = [[0, f0, -1]]
    far[f0] = 0
    const push = (x) => {
      heap.push(x)
      let i = heap.length - 1
      while (i) {
        const p = (i - 1) >> 1
        if (heap[p][0] <= heap[i][0]) break
        ;[heap[p], heap[i]] = [heap[i], heap[p]]
        i = p
      }
    }
    const pop = () => {
      const top = heap[0],
        last = heap.pop()
      if (heap.length) {
        heap[0] = last
        let i = 0
        for (;;) {
          let c = 2 * i + 1
          if (c >= heap.length) break
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++
          if (heap[i][0] <= heap[c][0]) break
          ;[heap[c], heap[i]] = [heap[i], heap[c]]
          i = c
        }
      }
      return top
    }
    while (heap.length) {
      const [d, f] = pop()
      if (seen[f]) continue
      seen[f] = 1
      const c = [corner[f * 3], corner[f * 3 + 1], corner[f * 3 + 2]]
      const k = [0, 1, 2].find((k) => set[c[k]] && set[c[(k + 1) % 3]])
      if (k === undefined)
        for (let x = 0; x < 3; x++) {
          uv[c[x] * 2] = flat[f * 6 + x * 2] + pieces * 5 - 5
          uv[c[x] * 2 + 1] = flat[f * 6 + x * 2 + 1]
          set[c[x]] = 1
        }
      else {
        const [i, j, o] = [c[k], c[(k + 1) % 3], c[(k + 2) % 3]]
        if (!set[o]) {
          const F = (x) => [flat[f * 6 + x * 2], flat[f * 6 + x * 2 + 1]],
            [A, B, O] = [F(k), F((k + 1) % 3), F((k + 2) % 3)]
          const e = [B[0] - A[0], B[1] - A[1]],
            q = [O[0] - A[0], O[1] - A[1]],
            l = Math.hypot(...e) || 1e-9
          const s = (q[0] * e[0] + q[1] * e[1]) / l,
            t = (e[0] * q[1] - e[1] * q[0]) / l
          const g = [uv[j * 2] - uv[i * 2], uv[j * 2 + 1] - uv[i * 2 + 1]],
            gl = Math.hypot(...g) || 1e-9
          uv[o * 2] = uv[i * 2] + (g[0] * s - g[1] * t) / gl
          uv[o * 2 + 1] = uv[i * 2 + 1] + (g[1] * s + g[0] * t) / gl
          set[o] = 1
        }
      }
      for (let x = 0; x < 3; x++) {
        const [i, j] = [c[x], c[(x + 1) % 3]]
        for (const g of byEdge.get(Math.min(i, j) * m + Math.max(i, j)))
          if (!seen[g]) {
            const w = d + length(minus(mid(f), mid(g)))
            if (w < far[g]) {
              far[g] = w
              push([w, g])
            }
          }
      }
    }
  }
  // turn each triangle to fit, then find the points that fit them all, again and again
  const list = near.map((s) => [...s.keys()]),
    weight = near.map((s) => [...s.values()]),
    diag = weight.map((w) => w.reduce((a, b) => a + b, 1e-9))
  const mul = (x, y) => {
    for (let i = 0; i < m; i++) {
      let s0 = diag[i] * x[i * 2],
        s1 = diag[i] * x[i * 2 + 1]
      const L = list[i],
        W = weight[i]
      for (let k = 0; k < L.length; k++) {
        s0 -= W[k] * x[L[k] * 2]
        s1 -= W[k] * x[L[k] * 2 + 1]
      }
      y[i * 2] = s0
      y[i * 2 + 1] = s1
    }
  }
  const b = new Float64Array(m * 2),
    r = new Float64Array(m * 2),
    z = new Float64Array(m * 2),
    p = new Float64Array(m * 2),
    Ap = new Float64Array(m * 2)
  const turnEach = () => {
    let e = 0,
      area = 0
    b.fill(0)
    for (let f = 0; f < faces; f++) {
      let c = 0,
        s = 0
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3,
          [I, J] = [corner[f * 3 + k], corner[f * 3 + j]],
          w = cot[f * 3 + k]
        const [x, y] = [
            flat[f * 6 + k * 2] - flat[f * 6 + j * 2],
            flat[f * 6 + k * 2 + 1] - flat[f * 6 + j * 2 + 1],
          ],
          [u, v] = [uv[I * 2] - uv[J * 2], uv[I * 2 + 1] - uv[J * 2 + 1]]
        c += w * (u * x + v * y)
        s += w * (v * x - u * y)
      }
      const l = Math.hypot(c, s) || 1
      c /= l
      s /= l
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3,
          [I, J] = [corner[f * 3 + k], corner[f * 3 + j]],
          w = cot[f * 3 + k]
        const [x, y] = [
            flat[f * 6 + k * 2] - flat[f * 6 + j * 2],
            flat[f * 6 + k * 2 + 1] - flat[f * 6 + j * 2 + 1],
          ],
          X = w * (c * x - s * y),
          Y = w * (s * x + c * y)
        b[I * 2] += X
        b[I * 2 + 1] += Y
        b[J * 2] -= X
        b[J * 2 + 1] -= Y
        e +=
          w *
          ((uv[I * 2] - uv[J * 2] - c * x + s * y) ** 2 +
            (uv[I * 2 + 1] - uv[J * 2 + 1] - s * x - c * y) ** 2)
        area += w * (x * x + y * y)
      }
    }
    return e / area
  }
  for (let round = 0; round < 400; round++) {
    const e = turnEach()
    if (round % 80 === 0 || round === 399)
      console.log('round', round, 'off by', Math.sqrt(e).toFixed(4))
    mul(uv, Ap)
    let rz = 0
    for (let i = 0; i < m * 2; i++) {
      r[i] = b[i] - Ap[i]
      z[i] = r[i] / diag[i >> 1]
      p[i] = z[i]
      rz += r[i] * z[i]
    }
    for (let it = 0; it < 40 && rz > 1e-14; it++) {
      mul(p, Ap)
      let pa = 0
      for (let i = 0; i < m * 2; i++) pa += p[i] * Ap[i]
      const a = rz / pa
      let next = 0
      for (let i = 0; i < m * 2; i++) {
        uv[i] += a * p[i]
        r[i] -= a * Ap[i]
        z[i] = r[i] / diag[i >> 1]
        next += r[i] * z[i]
      }
      const q = next / rz
      rz = next
      for (let i = 0; i < m * 2; i++) p[i] = z[i] + q * p[i]
    }
  }
  // how much each triangle is wider or narrower than the true one
  const grow = []
  for (let f = 0; f < faces; f++) {
    const [i, j, k] = [corner[f * 3], corner[f * 3 + 1], corner[f * 3 + 2]]
    const A =
      ((uv[j * 2] - uv[i * 2]) * (uv[k * 2 + 1] - uv[i * 2 + 1]) -
        (uv[k * 2] - uv[i * 2]) * (uv[j * 2 + 1] - uv[i * 2 + 1])) /
      (flat[f * 6 + 2] * flat[f * 6 + 5])
    grow.push(A)
  }
  const sorted = [...grow].sort((a, b) => a - b),
    q = (t) => sorted[Math.floor(t * (sorted.length - 1))].toFixed(2)
  console.log(
    'points',
    n,
    'after the cuts',
    m,
    'cut edges',
    cut,
    'pieces',
    pieces,
    '| area now over true: 1%',
    q(0.01),
    '10%',
    q(0.1),
    'half',
    q(0.5),
    '90%',
    q(0.9),
    '99%',
    q(0.99),
    'inside out',
    grow.filter((g) => g <= 0).length,
  )
  // each piece turned upright: what is higher on the thing is higher on the pattern
  const piece = Int32Array.from({ length: m }, (_, i) => i)
  const pieceOf = (i) => {
    while (piece[i] !== i) {
      piece[i] = piece[piece[i]]
      i = piece[i]
    }
    return i
  }
  for (let i = 0; i < faces * 3; i += 3) {
    for (let k = 1; k < 3; k++) piece[pieceOf(corner[i])] = pieceOf(corner[i + k])
  }
  const members = new Map()
  for (let i = 0; i < m; i++) {
    const of = pieceOf(i)
    if (!members.has(of)) members.set(of, [])
    members.get(of).push(i)
  }
  for (const list of members.values()) {
    const mean = [0, 0, 0]
    const row = (i) => [uv[i * 2], uv[i * 2 + 1], points[whose[i] * 3 + 1]]
    for (const i of list) {
      const at = row(i)
      for (let k = 0; k < 3; k++) mean[k] += at[k] / list.length
    }
    let [x, y] = [0, 0] // the way up on the pattern
    for (const i of list) {
      const [u, v, up] = row(i).map((value, k) => value - mean[k])
      x += u * up
      y += v * up
    }
    const long = Math.hypot(x, y) || 1
    const [co, si] = [y / long, x / long]
    for (const i of list) {
      const [u, v] = [uv[i * 2] - mean[0], uv[i * 2 + 1] - mean[1]]
      uv[i * 2] = co * u - si * v + mean[0]
      uv[i * 2 + 1] = si * u + co * v + mean[1]
    }
  }
  return { whose, uv: Float32Array.from(uv), corners: corner }
}
