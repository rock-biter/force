// Soft body lab (chapter 194): four ways to hold the shape of a block of particles, on the same
// scenes, which are in soft-body-scenes.mjs.
// CPU, double precision, written to mirror what the GPU would do: substeps, a predict, a few
// passes of the shape constraints (Gauss-Seidel in colours, or Jacobi where the method is one),
// then the floor, then speeds from positions.
//
// Methods: S springs (lattice edges, face and body diagonals), T tets (edges + XPBD volume),
// M shape matching in clusters, V vertex block descent with stable neo-Hookean tets.

const G = 9.81

// ---------- small vector / matrix helpers ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const len = (a) => Math.hypot(a[0], a[1], a[2])
// matrices as 9 numbers, row major
const matVec = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
]
const det3 = (m) =>
  m[0] * (m[4] * m[8] - m[5] * m[7]) -
  m[1] * (m[3] * m[8] - m[5] * m[6]) +
  m[2] * (m[3] * m[7] - m[4] * m[6])
function inv3(m) {
  const d = det3(m)
  return [
    (m[4] * m[8] - m[5] * m[7]) / d,
    (m[2] * m[7] - m[1] * m[8]) / d,
    (m[1] * m[5] - m[2] * m[4]) / d,
    (m[5] * m[6] - m[3] * m[8]) / d,
    (m[0] * m[8] - m[2] * m[6]) / d,
    (m[2] * m[3] - m[0] * m[5]) / d,
    (m[3] * m[7] - m[4] * m[6]) / d,
    (m[1] * m[6] - m[0] * m[7]) / d,
    (m[0] * m[4] - m[1] * m[3]) / d,
  ]
}
const quatRot = (q, v) => {
  const u = [q[0], q[1], q[2]]
  const t = mul(cross(u, v), 2)
  return add(add(v, mul(t, q[3])), cross(u, t))
}
const quatMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]

// ---------- the block ----------
export function block(nx, ny, nz, h, origin = [0, 0, 0], mass = 1) {
  const x = []
  const id = (i, j, k) => i + nx * (j + ny * k)
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) x.push([origin[0] + i * h, origin[1] + j * h, origin[2] + k * h])
  // 5 tets a cell, mirrored on odd cells so that the diagonals of shared faces agree
  const tets = []
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const c = (di, dj, dk) => id(i + di, j + dj, k + dk)
        const p = [
          c(0, 0, 0),
          c(1, 0, 0),
          c(0, 1, 0),
          c(1, 1, 0),
          c(0, 0, 1),
          c(1, 0, 1),
          c(0, 1, 1),
          c(1, 1, 1),
        ]
        const even = (i + j + k) % 2 === 0
        const five = even
          ? [
              [0, 1, 2, 4],
              [1, 3, 2, 7],
              [1, 5, 7, 4],
              [2, 7, 6, 4],
              [1, 2, 4, 7],
            ]
          : [
              [0, 1, 3, 5],
              [0, 3, 2, 6],
              [0, 5, 6, 4],
              [3, 5, 7, 6],
              [0, 3, 6, 5],
            ]
        for (const t of five) tets.push(t.map((q) => p[q]))
      }
  // make every tet positively oriented
  for (const t of tets) {
    const v = dot(cross(sub(x[t[1]], x[t[0]]), sub(x[t[2]], x[t[0]])), sub(x[t[3]], x[t[0]]))
    if (v < 0) [t[2], t[3]] = [t[3], t[2]]
  }
  const edgeSet = new Map()
  const edge = (a, b) =>
    edgeSet.set(a < b ? `${a},${b}` : `${b},${a}`, [Math.min(a, b), Math.max(a, b)])
  for (const t of tets) for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) edge(t[a], t[b])
  const tetEdges = [...edgeSet.values()]
  // springs of a lattice: axes, both diagonals of every face, the four of every cell
  const lattice = []
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        for (const [di, dj, dk] of [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
          [1, 1, 0],
          [1, -1, 0],
          [1, 0, 1],
          [1, 0, -1],
          [0, 1, 1],
          [0, 1, -1],
          [1, 1, 1],
          [1, 1, -1],
          [1, -1, 1],
          [1, -1, -1],
        ]) {
          const a = i + di,
            b = j + dj,
            c = k + dk
          if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue
          lattice.push([id(i, j, k), id(a, b, c)])
        }
  return { n: x.length, x, tets, tetEdges, lattice, dims: [nx, ny, nz], h, id, mass }
}

function colour(items, n) {
  // greedy: each item takes the first colour none of its particles has
  const taken = Array.from({ length: n }, () => new Set())
  const groups = []
  for (const it of items) {
    let g = 0
    while (it.some((p) => taken[p].has(g))) g++
    for (const p of it) taken[p].add(g)
    groups[g] ??= []
    groups[g].push(it)
  }
  return groups
}

// ---------- the world of one body ----------
export function makeSim(body, opt) {
  const { method, substeps = 2, passes = 3, dt = 1 / 60, radius = body.h / 2, floor = true } = opt
  const n = body.n
  const x = body.x.map((p) => [...p])
  const rest = body.x.map((p) => [...p])
  const v = x.map(() => [0, 0, 0])
  const w = new Float64Array(n).fill(1 / body.mass)
  const mass = new Float64Array(n).fill(body.mass)
  const h = dt / substeps
  for (const i of opt.pins ?? []) {
    w[i] = 0
    mass[i] = body.mass * 1000
  }
  const stats = { launches: 0, reads: 0 }
  let solve

  if (method === 'S' || method === 'T') {
    const pairs = method === 'S' ? body.lattice : body.tetEdges
    const springs = pairs.map(([a, b]) => ({ a, b, rest: len(sub(x[a], x[b])), total: 0 }))
    const sGroups = colour(
      springs.map((s) => [s.a, s.b]),
      n,
    )
    const byKey = new Map(springs.map((s) => [`${s.a},${s.b}`, s]))
    const groups = sGroups.map((g) => g.map(([a, b]) => byKey.get(`${a},${b}`)))
    const compliance = opt.compliance ?? 0
    const vols = method === 'T' ? body.tets.map((t) => ({ t, rest: tetVol(x, t), total: 0 })) : []
    const vGroups = colour(
      vols.map((q) => q.t),
      n,
    ).map((g) => g.map((t) => vols.find((q) => q.t === t)))
    const volCompliance = opt.volCompliance ?? 0
    stats.groups = groups.length + vGroups.length
    solve = () => {
      for (const s of springs) s.total = 0
      for (const q of vols) q.total = 0
      for (let pass = 0; pass < passes; pass++) {
        for (const g of groups) {
          stats.launches++
          for (const s of g) {
            const d = sub(x[s.a], x[s.b])
            const far = len(d)
            const soft = compliance / (h * h)
            const light = w[s.a] + w[s.b]
            if (far === 0 || light + soft === 0) continue
            const ask = (-(far - s.rest) - soft * s.total) / (light + soft)
            s.total += ask
            x[s.a] = add(x[s.a], mul(d, (ask * w[s.a]) / far))
            x[s.b] = sub(x[s.b], mul(d, (ask * w[s.b]) / far))
          }
        }
        for (const g of vGroups) {
          stats.launches++
          for (const q of g) {
            const [a, b, c, d] = q.t
            const grads = [
              cross(sub(x[d], x[b]), sub(x[c], x[b])),
              cross(sub(x[c], x[a]), sub(x[d], x[a])),
              cross(sub(x[d], x[a]), sub(x[b], x[a])),
              cross(sub(x[b], x[a]), sub(x[c], x[a])),
            ].map((gq) => mul(gq, 1 / 6))
            let ww = 0
            for (let k = 0; k < 4; k++) ww += w[q.t[k]] * dot(grads[k], grads[k])
            const soft = volCompliance / (h * h)
            if (ww + soft === 0) continue
            const C = tetVol(x, q.t) - q.rest
            const ask = (-C - soft * q.total) / (ww + soft)
            q.total += ask
            for (let k = 0; k < 4; k++) x[q.t[k]] = add(x[q.t[k]], mul(grads[k], ask * w[q.t[k]]))
          }
        }
      }
    }
  }

  if (method === 'M') {
    // clusters: one around every `stride`-th lattice point, of the particles within `reach` cells
    const { stride = 2, reach = 1.8, stiffness = 1, rotIters = 4 } = opt
    const [nx, ny, nz] = body.dims
    const clusters = []
    const pick = (m) => {
      const out = []
      for (let i = 0; i < m; i += stride) out.push(i)
      if (out[out.length - 1] !== m - 1) out.push(m - 1)
      return out
    }
    for (const k of pick(nz))
      for (const j of pick(ny))
        for (const i of pick(nx)) {
          const members = []
          const c = rest[body.id(i, j, k)]
          for (let p = 0; p < n; p++)
            if (len(sub(rest[p], c)) <= reach * body.h + 1e-9) members.push(p)
          let m = 0
          let c0 = [0, 0, 0]
          for (const p of members) {
            m += mass[p]
            c0 = add(c0, mul(rest[p], mass[p]))
          }
          c0 = mul(c0, 1 / m)
          clusters.push({ members, c0, q: [0, 0, 0, 1], c: c0 })
        }
    const of = Array.from({ length: n }, () => [])
    clusters.forEach((cl, ci) => {
      for (const p of cl.members) of[p].push(ci)
    })
    stats.clusters = clusters.length
    stats.perCluster = clusters.reduce((s, c) => s + c.members.length, 0) / clusters.length
    stats.perParticle = of.reduce((s, c) => s + c.length, 0) / n
    stats.groups = 2
    solve = () => {
      for (let pass = 0; pass < passes; pass++) {
        stats.launches += 2
        for (const cl of clusters) {
          let m = 0
          let c = [0, 0, 0]
          for (const p of cl.members) {
            m += mass[p]
            c = add(c, mul(x[p], mass[p]))
          }
          c = mul(c, 1 / m)
          const A = new Float64Array(9)
          for (const p of cl.members) {
            const a = sub(x[p], c)
            const b = sub(rest[p], cl.c0)
            const mm = mass[p]
            for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) A[r * 3 + s] += mm * a[r] * b[s]
          }
          // Müller et al. 2016: turn q toward the rotation nearest to A
          let q = cl.q
          for (let it = 0; it < rotIters; it++) {
            const r0 = quatRot(q, [1, 0, 0]),
              r1 = quatRot(q, [0, 1, 0]),
              r2 = quatRot(q, [0, 0, 1])
            const a0 = [A[0], A[3], A[6]],
              a1 = [A[1], A[4], A[7]],
              a2 = [A[2], A[5], A[8]]
            const num = add(add(cross(r0, a0), cross(r1, a1)), cross(r2, a2))
            const den = Math.abs(dot(r0, a0) + dot(r1, a1) + dot(r2, a2)) + 1e-9
            const om = mul(num, 1 / den)
            const ang = len(om)
            if (ang < 1e-9) break
            const s = Math.sin(ang / 2) / ang
            q = quatMul([om[0] * s, om[1] * s, om[2] * s, Math.cos(ang / 2)], q)
            const l = Math.hypot(...q)
            q = q.map((e) => e / l)
          }
          cl.q = q
          cl.c = c
        }
        const next = x.map((p, i) => {
          if (w[i] === 0 || of[i].length === 0) return p
          let goal = [0, 0, 0]
          for (const ci of of[i]) {
            const cl = clusters[ci]
            goal = add(goal, add(cl.c, quatRot(cl.q, sub(rest[i], cl.c0))))
          }
          goal = mul(goal, 1 / of[i].length)
          return add(p, mul(sub(goal, p), stiffness))
        })
        for (let i = 0; i < n; i++) x[i] = next[i]
      }
    }
  }

  if (method === 'R') {
    // Regions: shape matching in overlapping clusters, each particle's mass shared among its
    // clusters (so momentum is kept), a goal that may stretch while keeping its volume (`squash`),
    // and the whole body as one more cluster made from the sums of the others (`firm`).
    const {
      stride = 2,
      reach = 1.8,
      hertz = 0,
      stiffness = 1,
      squash = 0,
      firm = 0,
      rotIters = 3,
      vol = 0,
    } = opt
    const [nx, ny, nz] = body.dims
    const pick = (m) => {
      const out = []
      for (let i = 0; i < m; i += stride) out.push(i)
      if (out[out.length - 1] !== m - 1) out.push(m - 1)
      return out
    }
    const lists = []
    for (const k of pick(nz))
      for (const j of pick(ny))
        for (const i of pick(nx)) {
          const c = rest[body.id(i, j, k)]
          const members = []
          for (let p = 0; p < n; p++)
            if (len(sub(rest[p], c)) <= reach * body.h + 1e-9) members.push(p)
          lists.push(members)
        }
    const of = Array.from({ length: n }, () => [])
    lists.forEach((l, ci) => {
      for (const p of l) of[p].push(ci)
    })
    const share = (p) => mass[p] / of[p].length
    const clusters = lists.map((members) => {
      let m = 0,
        c0 = [0, 0, 0]
      for (const p of members) {
        m += share(p)
        c0 = add(c0, mul(rest[p], share(p)))
      }
      c0 = mul(c0, 1 / m)
      const Q = new Float64Array(9)
      for (const p of members) {
        const b = sub(rest[p], c0)
        for (let r = 0; r < 3; r++)
          for (let s = 0; s < 3; s++) Q[r * 3 + s] += share(p) * b[r] * b[s]
      }
      const ok = det3(Q) > 1e-12 * (m * body.h * body.h) ** 3
      return {
        members,
        m,
        c0,
        dQ: det3(Q),
        Qi: ok ? inv3(Q) : null,
        q: [0, 0, 0, 1],
        c: c0,
        T: [1, 0, 0, 0, 1, 0, 0, 0, 1],
        A: new Float64Array(9),
      }
    })
    let M = 0,
      C0 = [0, 0, 0]
    for (const cl of clusters) {
      M += cl.m
      C0 = add(C0, mul(cl.c0, cl.m))
    }
    C0 = mul(C0, 1 / M)
    const whole = { q: [0, 0, 0, 1], c: C0 }
    stats.clusters = clusters.length
    stats.perCluster = clusters.reduce((s, c) => s + c.members.length, 0) / clusters.length
    stats.perParticle = of.reduce((s, c) => s + c.length, 0) / n
    stats.groups = firm > 0 ? 3 : 2
    const turn = (q, A) => {
      for (let it = 0; it < rotIters; it++) {
        const r0 = quatRot(q, [1, 0, 0]),
          r1 = quatRot(q, [0, 1, 0]),
          r2 = quatRot(q, [0, 0, 1])
        const a0 = [A[0], A[3], A[6]],
          a1 = [A[1], A[4], A[7]],
          a2 = [A[2], A[5], A[8]]
        const num = add(add(cross(r0, a0), cross(r1, a1)), cross(r2, a2))
        const den = Math.abs(dot(r0, a0) + dot(r1, a1) + dot(r2, a2)) + 1e-9
        const om = mul(num, 1 / den)
        const ang = len(om)
        if (ang < 1e-9) break
        const s = Math.sin(ang / 2) / ang
        q = quatMul([om[0] * s, om[1] * s, om[2] * s, Math.cos(ang / 2)], q)
        const l = Math.hypot(...q)
        q = q.map((e) => e / l)
      }
      return q
    }
    const rotMat = (q) => {
      const a = quatRot(q, [1, 0, 0]),
        b = quatRot(q, [0, 1, 0]),
        c = quatRot(q, [0, 0, 1])
      return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]
    }
    const mm = (a, b) => {
      const o = new Float64Array(9)
      for (let r = 0; r < 3; r++)
        for (let s = 0; s < 3; s++)
          for (let k = 0; k < 3; k++) o[r * 3 + s] += a[r * 3 + k] * b[k * 3 + s]
      return o
    }
    // one pass takes this share of the way to the goal, so that all passes of a substep take `s`
    const s =
      hertz > 0 ? (2 * Math.PI * hertz * h) ** 2 / (1 + (2 * Math.PI * hertz * h) ** 2) : stiffness
    const each = 1 - (1 - s) ** (1 / passes)
    solve = () => {
      for (let pass = 0; pass < passes; pass++) {
        stats.launches += stats.groups
        for (const cl of clusters) {
          let c = [0, 0, 0]
          for (const p of cl.members) c = add(c, mul(x[p], share(p)))
          c = mul(c, 1 / cl.m)
          const A = cl.A.fill(0)
          for (const p of cl.members) {
            const a = sub(x[p], c),
              b = sub(rest[p], cl.c0)
            for (let r = 0; r < 3; r++)
              for (let q = 0; q < 3; q++) A[r * 3 + q] += share(p) * a[r] * b[q]
          }
          cl.q = turn(cl.q, A)
          cl.c = c
          let T = rotMat(cl.q)
          if (squash > 0 && cl.Qi) {
            const L = mm(A, cl.Qi)
            const d = det3(L)
            if (d > 0.05) {
              const k = 1 / Math.cbrt(d)
              T = T.map((e, i) => (1 - squash) * e + squash * k * L[i])
            }
          }
          if (vol > 0 && cl.Qi) {
            // how much of its volume the cluster has left; its goal grows by what is missing
            const J = Math.min(Math.max(det3(A) / cl.dQ, 0.2), 2)
            const k = Math.min(Math.max(J ** (-vol / 3), 0.8), 1.4)
            T = T.map((e) => e * k)
          }
          cl.T = T
        }
        if (firm > 0) {
          let c = [0, 0, 0]
          for (const cl of clusters) c = add(c, mul(cl.c, cl.m))
          c = mul(c, 1 / M)
          const A = new Float64Array(9)
          for (const cl of clusters) {
            const a = sub(cl.c, c),
              b = sub(cl.c0, C0)
            for (let r = 0; r < 3; r++)
              for (let q = 0; q < 3; q++) A[r * 3 + q] += cl.A[r * 3 + q] + cl.m * a[r] * b[q]
          }
          whole.q = turn(whole.q, A)
          whole.c = c
        }
        const next = x.map((p, i) => {
          if (w[i] === 0) return p
          let goal = [0, 0, 0]
          for (const ci of of[i]) {
            const cl = clusters[ci]
            goal = add(goal, add(cl.c, matVec(cl.T, sub(rest[i], cl.c0))))
          }
          goal = mul(goal, 1 / of[i].length)
          if (firm > 0) {
            const g2 = add(whole.c, quatRot(whole.q, sub(rest[i], C0)))
            goal = add(mul(goal, 1 - firm), mul(g2, firm))
          }
          return add(p, mul(sub(goal, p), each))
        })
        for (let i = 0; i < n; i++) x[i] = next[i]
      }
    }
  }

  if (method === 'N') {
    // A neo-Hookean material in XPBD (Macklin and Müller 2021): each tetrahedron has two
    // constraints, one on its shape (deviatoric) and one on its volume (hydrostatic), with
    // compliances from the shear and bulk stiffness of the material and the volume of the
    // tetrahedron. Solved cell by cell: a thread of the GPU would take the five tetrahedra of a
    // cube of the lattice, and cubes of the same parity share no particle, so 8 launches a pass.
    const { young = 1e5, poisson = 0.45 } = opt
    const mu = young / (2 * (1 + poisson))
    const lam = (young * poisson) / ((1 + poisson) * (1 - 2 * poisson))
    const gamma = 1 + mu / lam
    const [nx, ny, nz] = body.dims
    const tets = body.tets.map((t) => {
      // edges from the fourth corner, as columns; Q is the inverse at rest
      const Dm = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => rest[t[c]][r] - rest[t[3]][r]))
      return { t, Q: inv3(Dm), vol: Math.abs(det3(Dm)) / 6, lD: 0, lH: 0 }
    })
    const colours = Array.from({ length: 8 }, () => [])
    let cell = 0
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          colours[(i % 2) + 2 * (j % 2) + 4 * (k % 2)].push(tets.slice(cell * 5, cell * 5 + 5))
          cell++
        }
    stats.groups = 8
    const solveOne = (q, hydro) => {
      const [a, b, c, d] = q.t
      const X = [0, 1, 2].flatMap((r) => [x[a][r] - x[d][r], x[b][r] - x[d][r], x[c][r] - x[d][r]])
      const F = new Float64Array(9)
      for (let r = 0; r < 3; r++)
        for (let col = 0; col < 3; col++)
          for (let m = 0; m < 3; m++) F[r * 3 + col] += X[r * 3 + m] * q.Q[m * 3 + col]
      const f = [0, 1, 2].map((col) => [F[col], F[3 + col], F[6 + col]])
      let C
      let G // the gradient by F, as three columns
      let alpha
      if (hydro) {
        C = det3(F) - gamma
        G = [cross(f[1], f[2]), cross(f[2], f[0]), cross(f[0], f[1])]
        alpha = 1 / (lam * q.vol)
      } else {
        C = Math.sqrt(dot(f[0], f[0]) + dot(f[1], f[1]) + dot(f[2], f[2]))
        if (C < 1e-9) return
        G = f.map((col) => mul(col, 1 / C))
        alpha = 1 / (mu * q.vol)
      }
      // gradients by the three first corners: G Qᵀ, column n = Σ G[col] × Q[n][col]
      const g = [0, 1, 2].map((n) =>
        add(add(mul(G[0], q.Q[n * 3]), mul(G[1], q.Q[n * 3 + 1])), mul(G[2], q.Q[n * 3 + 2])),
      )
      g.push(mul(add(add(g[0], g[1]), g[2]), -1))
      let ww = 0
      for (let n = 0; n < 4; n++) ww += w[q.t[n]] * dot(g[n], g[n])
      const soft = alpha / (h * h)
      if (ww + soft === 0) return
      const total = hydro ? q.lH : q.lD
      const ask = (-C - soft * total) / (ww + soft)
      if (hydro) q.lH += ask
      else q.lD += ask
      for (let n = 0; n < 4; n++) x[q.t[n]] = add(x[q.t[n]], mul(g[n], ask * w[q.t[n]]))
    }
    // The two constraints of a tetrahedron solved together, as a block of 2 × 2: the first always
    // pulls the tetrahedron smaller and the second holds its volume, so one after the other they
    // undo each other's work, and with few passes a stiff block was left swollen or shrunk.
    const solveBoth = (q) => {
      const [a, b, c, d] = q.t
      const X = [0, 1, 2].flatMap((r) => [x[a][r] - x[d][r], x[b][r] - x[d][r], x[c][r] - x[d][r]])
      const F = new Float64Array(9)
      for (let r = 0; r < 3; r++)
        for (let col = 0; col < 3; col++)
          for (let m = 0; m < 3; m++) F[r * 3 + col] += X[r * 3 + m] * q.Q[m * 3 + col]
      const f = [0, 1, 2].map((col) => [F[col], F[3 + col], F[6 + col]])
      const cD = Math.sqrt(dot(f[0], f[0]) + dot(f[1], f[1]) + dot(f[2], f[2]))
      if (cD < 1e-9) return
      const cH = det3(F) - gamma
      const GD = f.map((col) => mul(col, 1 / cD))
      const GH = [cross(f[1], f[2]), cross(f[2], f[0]), cross(f[0], f[1])]
      const grads = (G) => {
        const g = [0, 1, 2].map((n) =>
          add(add(mul(G[0], q.Q[n * 3]), mul(G[1], q.Q[n * 3 + 1])), mul(G[2], q.Q[n * 3 + 2])),
        )
        g.push(mul(add(add(g[0], g[1]), g[2]), -1))
        return g
      }
      const gD = grads(GD)
      const gH = grads(GH)
      let aDD = 0
      let aDH = 0
      let aHH = 0
      for (let n = 0; n < 4; n++) {
        aDD += w[q.t[n]] * dot(gD[n], gD[n])
        aDH += w[q.t[n]] * dot(gD[n], gH[n])
        aHH += w[q.t[n]] * dot(gH[n], gH[n])
      }
      const sD = 1 / (mu * q.vol * h * h)
      const sH = 1 / (lam * q.vol * h * h)
      const m00 = aDD + sD
      const m11 = aHH + sH
      const det = m00 * m11 - aDH * aDH
      if (!(det > 1e-12 * m00 * m11)) return
      const rD = -cD - sD * q.lD
      const rH = -cH - sH * q.lH
      const dD = (rD * m11 - rH * aDH) / det
      const dH = (rH * m00 - rD * aDH) / det
      q.lD += dD
      q.lH += dH
      for (let n = 0; n < 4; n++)
        x[q.t[n]] = add(x[q.t[n]], mul(add(mul(gD[n], dD), mul(gH[n], dH)), w[q.t[n]]))
    }
    solve = () => {
      for (const q of tets) {
        q.lD = 0
        q.lH = 0
      }
      for (let pass = 0; pass < passes; pass++) {
        for (const group of colours) {
          stats.launches++
          for (const five of group)
            for (const q of five) {
              if (opt.coupled === false) {
                solveOne(q, false)
                solveOne(q, true)
              } else solveBoth(q)
            }
        }
      }
    }
  }

  let target
  if (method === 'V') {
    const { young = 1e5, poisson = 0.45 } = opt
    const mu = young / (2 * (1 + poisson))
    const lam = (young * poisson) / ((1 + poisson) * (1 - 2 * poisson))
    const alpha = 1 + mu / lam
    const tets = body.tets.map((t) => {
      const Dm = [0, 1, 2].flatMap((r) => [1, 2, 3].map((c) => rest[t[c]][r] - rest[t[0]][r]))
      const B = inv3(Dm) // rows of B: gradients for vertices 1..3 are its rows
      const b = [null, [B[0], B[1], B[2]], [B[3], B[4], B[5]], [B[6], B[7], B[8]]]
      b[0] = mul(add(add(b[1], b[2]), b[3]), -1)
      return { t, b, vol: det3(Dm) / 6 }
    })
    const of = Array.from({ length: n }, () => [])
    tets.forEach((q, ti) => {
      q.t.forEach((p, k) => {
        of[p].push([ti, k])
      })
    })
    // colours of vertices: no two of a colour share a tet
    const colourOf = new Int32Array(n).fill(-1)
    const near = Array.from({ length: n }, () => new Set())
    for (const q of tets) for (const a of q.t) for (const b of q.t) if (a !== b) near[a].add(b)
    let colours = 0
    for (let i = 0; i < n; i++) {
      let c = 0
      const used = new Set([...near[i]].map((j) => colourOf[j]))
      while (used.has(c)) c++
      colourOf[i] = c
      colours = Math.max(colours, c + 1)
    }
    const byColour = Array.from({ length: colours }, (_, c) =>
      [...Array(n).keys()].filter((i) => colourOf[i] === c),
    )
    stats.groups = colours
    stats.perParticle = of.reduce((s, c) => s + c.length, 0) / n
    solve = () => {
      for (let pass = 0; pass < passes; pass++) {
        for (const group of byColour) {
          stats.launches++
          for (const i of group) {
            if (w[i] === 0) continue
            const m = 1 / w[i]
            let f = mul(sub(x[i], target[i]), -m / (h * h))
            const H = [m / (h * h), 0, 0, 0, m / (h * h), 0, 0, 0, m / (h * h)]
            for (const [ti, k] of of[i]) {
              const q = tets[ti]
              const F = new Float64Array(9)
              for (let a = 0; a < 4; a++) {
                const p = x[q.t[a]]
                const b = q.b[a]
                for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) F[r * 3 + s] += p[r] * b[s]
              }
              const J = det3(F)
              const b = q.b[k]
              // cof(F) b: the gradient of J by this vertex
              const c0 = [F[0], F[3], F[6]],
                c1 = [F[1], F[4], F[7]],
                c2 = [F[2], F[5], F[8]]
              const cof = [cross(c1, c2), cross(c2, c0), cross(c0, c1)] // columns of cof(F)
              const g = add(add(mul(cof[0], b[0]), mul(cof[1], b[1])), mul(cof[2], b[2]))
              const Fb = matVec(F, b)
              f = sub(f, mul(add(mul(Fb, mu), mul(g, lam * (J - alpha))), q.vol))
              const bb = dot(b, b)
              for (let r = 0; r < 3; r++) {
                H[r * 3 + r] += q.vol * mu * bb
                for (let s = 0; s < 3; s++) H[r * 3 + s] += q.vol * lam * g[r] * g[s]
              }
            }
            x[i] = add(x[i], matVec(inv3(H), f))
          }
        }
      }
    }
  }

  const pinned = new Set()
  const sim = {
    x,
    v,
    w,
    mass,
    rest,
    stats,
    body,
    radius,
    pin(i) {
      w[i] = 0
      mass[i] = body.mass * 1000
      pinned.add(i)
    },
    step() {
      for (let s = 0; s < substeps; s++) {
        const start = x.map((p) => [...p])
        for (let i = 0; i < n; i++) {
          if (w[i] === 0) continue
          v[i][1] -= G * h * (opt.gravity ?? 1)
          x[i] = add(x[i], mul(v[i], h))
        }
        target = x.map((p) => [...p])
        solve()
        if (floor)
          for (let i = 0; i < n; i++) {
            if (x[i][1] < radius && w[i] > 0) {
              x[i][1] = radius
              // friction as the engine's: a slide shorter than µ × depth is undone
              x[i][0] = start[i][0]
              x[i][2] = start[i][2]
            }
          }
        if (opt.lid !== undefined)
          for (let i = 0; i < n; i++)
            if (x[i][1] > opt.lid() - radius && w[i] > 0) x[i][1] = opt.lid() - radius
        for (let i = 0; i < n; i++) v[i] = mul(sub(x[i], start[i]), 1 / h)
      }
    },
    volume() {
      let s = 0
      for (const t of body.tets) s += tetVol(x, t)
      return s
    },
    inverted() {
      let k = 0
      for (const t of body.tets) if (tetVol(x, t) <= 0) k++
      return k
    },
    speed() {
      let m = 0
      for (const q of v) m = Math.max(m, len(q))
      return m
    },
  }
  return sim
}

function tetVol(x, t) {
  return dot(cross(sub(x[t[1]], x[t[0]]), sub(x[t[2]], x[t[0]])), sub(x[t[3]], x[t[0]])) / 6
}
