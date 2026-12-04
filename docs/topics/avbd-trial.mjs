// Our step against AVBD (Augmented Vertex Block Descent, Giles, Diaz and Yuksel 2025), on the CPU,
// on six scenes of particles, springs and cloths. One table at the end. Chapter 084.
// Run with: node docs/topics/avbd-trial.mjs [names of scenes], about a minute for all of them.
//
// OURS, a small copy of the page's step (examples/heap-simulation/main.ts): 3 substeps of 1/180 s;
// predict with gravity; 4 passes over the springs, XPBD with a running total (decision 039), edges
// rigid and fold springs with a give; the levels of decision 028 (c = 1.5), made once a step; 3
// rounds of pushes where each particle moves by half the sum and half the average of what its
// contacts ask (decision 015), along the line two particles of different bodies were on when the
// substep began (decision 046); the speed limit of three quarters of a radius per substep
// (decision 045). No friction, no drag.
//
// AVBD for particles, as the authors' own code does it (github.com/savant117/avbd-demo3d,
// solver.cpp and manifold.cpp): a particle at a time, it gathers its inertia, its springs and its
// contacts into a 3 × 3 system and moves by force over stiffness. Contacts are found once a step,
// with a margin, and kept from step to step with their force λ and stiffness K (warm starting,
// λ times α γ, K times γ); a contact only pushes. Edges are hard constraints with their own λ and
// K; fold springs are plain springs. The first guess is adaptive: free fall for a particle that
// was falling, where it was for one at rest. Colors on the particles, made again every step.
// α = 0.99, γ = 0.999, β = 10 000 as in solver.cpp; K starts at 1. No friction, no speed limit.
//
// All masses are 1 kg. Times are 8 s at 60 steps a second unless a scene says otherwise.
//
// Corrected in chapter 086: 1 − α now applies to overlaps only. Contacts here are found up to a
// diameter apart, and applied to a gap as well it braked bodies before they touched; the authors'
// code finds contacts only once shapes touch. CUSHION=1 gives back the numbers of chapter 084.

import { convert } from '../../examples/tshirt/convert.ts'
import { tshirt } from '../../examples/tshirt/pattern.ts'

const G = 9.81
const STEP = 1 / 60

// ---- a world -------------------------------------------------------------------------------------
/**
 * Particles (x, v, radius r, fixed or not, body: 0 loose, 1 and on a cloth), springs
 * [i, j, rest, give in m/N] where a give of 0 is a rigid edge, and planes {n, d}: a particle
 * stays where n · x ≥ d + r.
 */
function world(r) {
  return { r, x: [], v: [], fixed: [], body: [], springs: [], planes: [], gravity: true }
}
const addParticle = (w, p, body = 0, fixed = false) => {
  w.x.push([...p])
  w.v.push([0, 0, 0])
  w.fixed.push(fixed)
  w.body.push(body)
  return w.x.length - 1
}
const FLOOR = { n: [0, 1, 0], d: 0 }

/** A cloth of columns × rows, a spring along every side and against folding two places on. */
function addCloth(w, columns, rows, at, body, held = () => false, give = 0.001) {
  const first = w.x.length
  for (let b = 0; b < rows; b++)
    for (let a = 0; a < columns; a++) addParticle(w, at(a, b), body, held(a, b))
  const name = (a, b) => first + a + b * columns
  const rest = 2 * w.r
  for (let b = 0; b < rows; b++)
    for (let a = 0; a < columns; a++) {
      if (a + 1 < columns) w.springs.push([name(a, b), name(a + 1, b), rest, 0])
      if (b + 1 < rows) w.springs.push([name(a, b), name(a, b + 1), rest, 0])
      if (a + 1 < columns && b + 1 < rows) {
        w.springs.push([name(a, b), name(a + 1, b + 1), rest * Math.SQRT2, 0])
        w.springs.push([name(a + 1, b), name(a, b + 1), rest * Math.SQRT2, 0])
      }
      if (a + 2 < columns) w.springs.push([name(a, b), name(a + 2, b), 2 * rest, give])
      if (b + 2 < rows) w.springs.push([name(a, b), name(a, b + 2), 2 * rest, give])
    }
  return first
}

// ---- vectors -------------------------------------------------------------------------------------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a) => Math.hypot(a[0], a[1], a[2])

/** Pairs of particles closer than `reach`, from a grid of cells that wide. */
function pairs(x, reach) {
  const cells = new Map()
  const key = (p) => p.map((c) => Math.floor(c / reach)).join()
  x.forEach((p, i) => {
    const k = key(p)
    if (!cells.has(k)) cells.set(k, [])
    cells.get(k).push(i)
  })
  const found = []
  x.forEach((p, i) => {
    const [cx, cy, cz] = p.map((c) => Math.floor(c / reach))
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of cells.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? [])
            if (j > i && len(sub(p, x[j])) < reach) found.push([i, j])
  })
  return found
}

// ---- our step ------------------------------------------------------------------------------------
function oursStep(w, substeps = 3, levelsOn = true) {
  const h = STEP / substeps
  const limit = ((substeps >= 3 ? 0.75 : 1) * w.r) / h
  const n = w.x.length
  const d2 = 2 * w.r
  // the levels, once a step: 0 on the floor, one more than the lowest particle under it
  let levels = new Int32Array(n).fill(-1)
  if (levelsOn && w.gravity) {
    const touching = pairs(w.x, d2 * 1.01)
    const under = Array.from({ length: n }, () => [])
    for (const [i, j] of touching) {
      under[i].push(j)
      under[j].push(i)
    }
    for (let i = 0; i < n; i++) if (w.x[i][1] - w.r < 0.001) levels[i] = 0
    for (let pass = 0; pass < 40; pass++) {
      const now = levels.slice()
      for (let i = 0; i < n; i++)
        for (const j of under[i]) {
          if (levels[j] < 0) continue
          const up = w.x[i][1] - w.x[j][1]
          if (up > 0.5 * len(sub(w.x[i], w.x[j])))
            now[i] = now[i] < 0 ? levels[j] + 1 : Math.min(now[i], levels[j] + 1)
        }
      levels = now
    }
  }
  for (let s = 0; s < substeps; s++) {
    const start = w.x.map((p) => [...p])
    const p = w.x.map((xi, i) => {
      if (w.fixed[i]) return [...xi]
      if (w.gravity) w.v[i][1] -= G * h
      return [0, 1, 2].map((k) => xi[k] + w.v[i][k] * h)
    })
    // the springs, XPBD, a running total each
    const totals = new Float64Array(w.springs.length)
    for (let pass = 0; pass < 4; pass++)
      w.springs.forEach(([i, j, rest, give], k) => {
        const wi = w.fixed[i] ? 0 : 1
        const wj = w.fixed[j] ? 0 : 1
        const d = sub(p[i], p[j])
        const far = len(d)
        const soft = give / (h * h)
        if (far === 0 || wi + wj + soft === 0) return
        const ask = (-(far - rest) - soft * totals[k]) / (wi + wj + soft)
        totals[k] += ask
        for (let c = 0; c < 3; c++) {
          p[i][c] += (d[c] / far) * ask * wi
          p[j][c] -= (d[c] / far) * ask * wj
        }
      })
    // the pushes: 3 rounds, half the sum and half the average
    const near = pairs(p, d2 + w.r)
    const nbr = Array.from({ length: n }, () => [])
    for (const [i, j] of near) {
      nbr[i].push(j)
      nbr[j].push(i)
    }
    let cur = p
    for (let round = 0; round < 3; round++) {
      cur = cur.map((pi, i) => {
        if (w.fixed[i]) return pi
        const sum = [0, 0, 0]
        let count = 0
        for (const plane of w.planes) {
          const overlap = w.r - (dot(pi, plane.n) - plane.d)
          if (overlap <= 0) continue
          for (let c = 0; c < 3; c++) sum[c] += plane.n[c] * overlap
          count++
        }
        for (const j of nbr[i]) {
          const away = sub(pi, cur[j])
          const far = len(away)
          if (far >= d2 || far === 0) continue
          let out = away.map((c) => c / far)
          let overlap = d2 - far
          const apart = w.body[i] === 0 || w.body[i] !== w.body[j]
          if (apart) {
            const was = sub(start[i], start[j])
            const wasFar = len(was)
            if (wasFar > 0) {
              out = was.map((c) => c / wasFar)
              overlap = d2 - dot(away, out)
            }
          }
          if (overlap <= 0) continue
          let tilt = 1
          if (levels[i] >= 0 && levels[j] >= 0) tilt = Math.exp(1.5 * (levels[i] - levels[j]))
          const wj = w.fixed[j] ? 0 : 1
          const share = tilt / (tilt + wj)
          for (let c = 0; c < 3; c++) sum[c] += out[c] * overlap * share
          count++
        }
        if (!count) return pi
        return pi.map((c, k) => c + sum[k] * (0.5 + 0.5 / count))
      })
    }
    // velocities from the move, under the speed limit
    for (let i = 0; i < n; i++) {
      if (w.fixed[i]) continue
      const vel = sub(cur[i], start[i]).map((c) => c / h)
      const speed = len(vel)
      const cut = speed > limit ? limit / speed : 1
      w.v[i] = vel.map((c) => c * cut)
      w.x[i] = start[i].map((c, k) => c + w.v[i][k] * h)
    }
  }
}

// ---- AVBD for particles --------------------------------------------------------------------------
// The authors' values (solver.cpp). Their code says β depends on the units of the simulation:
// with our spheres of 10 cm their contacts learned too slowly, and a column of 10 sank by 3 to 7 cm.
// So the table uses α of the paper, 0.95, and a β of 1 000 000 for particles of 10 cm, larger for
// smaller ones by as much (K grows by β times an error in meters). `node ... sensitivity` shows both.
const REFERENCE = { alpha: 0.99, gamma: 0.999, beta: 10000, kMin: 1 }
const TUNED = { alpha: 0.95, gamma: 0.999, beta: 1e6, kMin: 1 }
const K_MAX = 1e10

/** Solves the symmetric 3 × 3 system a · x = b. */
function solve3(a, b) {
  const [m00, m01, m02, m11, m12, m22] = [a[0], a[1], a[2], a[4], a[5], a[8]]
  const c00 = m11 * m22 - m12 * m12
  const c01 = m02 * m12 - m01 * m22
  const c02 = m01 * m12 - m02 * m11
  const det = m00 * c00 + m01 * c01 + m02 * c02
  if (Math.abs(det) < 1e-12) return [0, 0, 0]
  const c11 = m00 * m22 - m02 * m02
  const c12 = m01 * m02 - m00 * m12
  const c22 = m00 * m11 - m01 * m01
  return [
    (c00 * b[0] + c01 * b[1] + c02 * b[2]) / det,
    (c01 * b[0] + c11 * b[1] + c12 * b[2]) / det,
    (c02 * b[0] + c12 * b[1] + c22 * b[2]) / det,
  ]
}
/** Adds k n nᵀ, and for a distance a diagonal of |force| / length across it (section 3.5). */
function stamp(H, n, k, across = 0) {
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) H[a * 3 + b] += k * n[a] * n[b]
  if (across > 0)
    for (let a = 0; a < 3; a++) {
      // the column of I − n nᵀ, its length
      const col = [0, 1, 2].map((b) => (a === b ? 1 : 0) - n[a] * n[b])
      H[a * 4] += across * len(col)
    }
}

function avbdStep(w, substeps = 1, iterations = 10, params = TUNED) {
  const { alpha: ALPHA, gamma: GAMMA, kMin: K_MIN } = params
  const BETA = (params.beta * 0.1) / w.r
  const h = STEP / substeps
  const n = w.x.length
  const d2 = 2 * w.r
  const mh2 = 1 / (h * h) // mass 1
  w.contacts ??= new Map() // kept from step to step: key → { λ, K }
  w.edgeState ??= w.springs.map(() => ({ λ: 0, K: K_MIN }))
  w.prevV ??= w.v.map((v) => [...v])
  for (let s = 0; s < substeps; s++) {
    const start = w.x.map((p) => [...p])
    // contacts found once, with a margin of a diameter, kept with what they learned
    const found = new Map()
    for (const [i, j] of pairs(start, d2 + d2)) {
      const key = `${i},${j}`
      const old = w.contacts.get(key)
      const away = sub(start[i], start[j])
      const far = len(away)
      if (far === 0) continue
      found.set(key, {
        i,
        j,
        nrm: away.map((c) => c / far),
        C0: far - d2,
        λ: old ? old.λ * ALPHA * GAMMA : 0,
        K: old ? Math.min(Math.max(old.K * GAMMA, K_MIN), K_MAX) : K_MIN,
      })
    }
    w.planes.forEach((plane, q) => {
      for (let i = 0; i < n; i++) {
        if (w.fixed[i]) continue
        const gap = dot(start[i], plane.n) - plane.d - w.r
        if (gap > d2) continue
        const key = `${i},p${q}`
        const old = w.contacts.get(key)
        found.set(key, {
          i,
          j: -1,
          nrm: plane.n,
          C0: gap,
          λ: old ? old.λ * ALPHA * GAMMA : 0,
          K: old ? Math.min(Math.max(old.K * GAMMA, K_MIN), K_MAX) : K_MIN,
        })
      }
    })
    w.contacts = found
    for (const e of w.edgeState) {
      e.λ *= ALPHA * GAMMA
      e.K = Math.min(Math.max(e.K * GAMMA, K_MIN), K_MAX)
    }
    const edgeStart = w.springs.map(([i, j, rest]) => len(sub(start[i], start[j])) - rest)
    // who acts on each particle
    const acts = Array.from({ length: n }, () => [])
    for (const c of found.values()) {
      acts[c.i].push(['c', c, 1])
      if (c.j >= 0) acts[c.j].push(['c', c, -1])
    }
    w.springs.forEach((spring, k) => {
      acts[spring[0]].push(['s', k, 1])
      acts[spring[1]].push(['s', k, -1])
    })
    // colors: two particles joined by a spring or a contact never share one
    const color = new Int32Array(n).fill(-1)
    let colors = 0
    for (let i = 0; i < n; i++) {
      const used = new Set()
      for (const [kind, it] of acts[i]) {
        const other =
          kind === 'c'
            ? it.i === i
              ? it.j
              : it.i
            : w.springs[it][0] === i
              ? w.springs[it][1]
              : w.springs[it][0]
        if (other >= 0) used.add(color[other])
      }
      let c = 0
      while (used.has(c)) c++
      color[i] = c
      colors = Math.max(colors, c + 1)
    }
    w.colors = Math.max(w.colors ?? 0, colors)
    const byColor = Array.from({ length: colors }, () => [])
    for (let i = 0; i < n; i++) if (!w.fixed[i]) byColor[color[i]].push(i)
    // where it would go alone, and the first guess: adaptive (VBD, section 3.7)
    const gv = w.gravity ? [0, -G, 0] : [0, 0, 0]
    const y = start.map((p, i) =>
      w.fixed[i] ? p : p.map((c, k) => c + w.v[i][k] * h + gv[k] * h * h),
    )
    const x = start.map((p, i) => {
      if (w.fixed[i]) return [...p]
      let weight = 0
      if (w.gravity) {
        const a = (w.prevV[i][1] - w.v[i][1]) / h // downward acceleration of the last step
        weight = Math.min(Math.max(a / G, 0), 1)
        if (!Number.isFinite(weight)) weight = 0
      }
      return p.map((c, k) => c + w.v[i][k] * h + gv[k] * weight * h * h)
    })
    const contactC = (c) => {
      const dq = sub(x[c.i], start[c.i])
      const dqj = c.j >= 0 ? sub(x[c.j], start[c.j]) : [0, 0, 0]
      // only an overlap is an error to put right slowly; a gap is no error at all (chapter 086)
      const old = process.env.CUSHION || c.C0 < 0 ? c.C0 * (1 - ALPHA) : c.C0
      return old + dot(c.nrm, sub(dq, dqj))
    }
    const edgeC = (k) => {
      const [i, j, rest] = w.springs[k]
      return len(sub(x[i], x[j])) - rest - ALPHA * edgeStart[k]
    }
    for (let it = 0; it < iterations; it++) {
      for (const group of byColor)
        for (const i of group) {
          const H = [mh2, 0, 0, 0, mh2, 0, 0, 0, mh2]
          const f = [0, 1, 2].map((k) => -mh2 * (x[i][k] - y[i][k]))
          for (const [kind, item, sign] of acts[i]) {
            if (kind === 'c') {
              const F = Math.min(item.K * contactC(item) + item.λ, 0)
              const nrm = item.nrm.map((c) => c * sign)
              for (let k = 0; k < 3; k++) f[k] -= nrm[k] * F
              stamp(H, nrm, item.K)
            } else {
              const [a, b, rest, give] = w.springs[item]
              const d = sub(x[a], x[b])
              const far = len(d)
              if (far === 0) continue
              const nrm = d.map((c) => (c / far) * sign)
              let F
              let K
              if (give === 0) {
                const e = w.edgeState[item]
                K = e.K
                F = K * edgeC(item) + e.λ
              } else {
                K = 1 / give
                F = K * (far - rest)
              }
              for (let k = 0; k < 3; k++) f[k] -= nrm[k] * F
              stamp(H, nrm, K, Math.abs(F) / far)
            }
          }
          const dx = solve3(H, f)
          for (let k = 0; k < 3; k++) x[i][k] += dx[k]
        }
      // what each contact and edge has learned
      for (const c of found.values()) {
        const C = contactC(c)
        const F = Math.min(c.K * C + c.λ, 0)
        c.λ = F
        if (F < 0) c.K = Math.min(c.K + BETA * Math.abs(C), K_MAX)
      }
      w.springs.forEach(([, , , give], k) => {
        if (give !== 0) return
        const e = w.edgeState[k]
        const C = edgeC(k)
        e.λ = e.K * C + e.λ
        e.K = Math.min(e.K + BETA * Math.abs(C), K_MAX)
      })
    }
    for (let i = 0; i < n; i++) {
      w.prevV[i] = [...w.v[i]]
      if (w.fixed[i]) continue
      w.v[i] = sub(x[i], start[i]).map((c) => c / h)
      w.x[i] = x[i]
    }
  }
}

// ---- the scenes ----------------------------------------------------------------------------------
const random = (seed) => () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

const SCENES = {
  column() {
    const w = world(0.1)
    for (let k = 0; k < 10; k++) addParticle(w, [0, 0.1 + 0.2 * k, 0])
    w.planes.push(FLOOR)
    return { w, seconds: 8 }
  },
  box() {
    const w = world(0.1)
    const next = random(3)
    for (let a = 0; a < 6; a++)
      for (let b = 0; b < 6; b++)
        for (let c = 0; c < 6; c++)
          addParticle(w, [
            -0.525 + a * 0.21 + (next() - 0.5) * 0.01,
            0.5 + b * 0.21,
            -0.525 + c * 0.21 + (next() - 0.5) * 0.01,
          ])
    w.planes.push(FLOOR, { n: [1, 0, 0], d: -0.7 }, { n: [-1, 0, 0], d: -0.7 })
    w.planes.push({ n: [0, 0, 1], d: -0.7 }, { n: [0, 0, -1], d: -0.7 })
    return { w, seconds: 8 }
  },
  hanging() {
    const w = world(0.1)
    addCloth(
      w,
      16,
      8,
      (a, b) => [(a - 7.5) * 0.2, 4, b * 0.2],
      1,
      (_, b) => b === 0,
    )
    return { w, seconds: 8 }
  },
  tshirt() {
    const radius = 0.0125
    const w = world(radius)
    const cloth = convert(tshirt(2 * radius), 'pattern', radius)
    for (let i = 0; i < cloth.positions.length / 3; i++)
      addParticle(w, [...cloth.positions.subarray(3 * i, 3 * i + 3)], 1)
    for (const [a, b, , rest, bend] of cloth.links)
      w.springs.push([a, b, rest, bend ? 0.000125 : 0])
    w.gravity = false
    return { w, seconds: 5 }
  },
  // The T-shirt dropped upright, its hem 10 cm up, so that it crumples on itself; levels off, as
  // on its page.
  drop() {
    const radius = 0.0125
    const w = world(radius)
    const cloth = convert(tshirt(2 * radius), 'pattern', radius)
    const a = 0.15
    const turned = []
    for (let i = 0; i < cloth.positions.length / 3; i++) {
      const [px, py, pz] = cloth.positions.subarray(3 * i, 3 * i + 3)
      turned.push([px, py * Math.cos(a) - pz * Math.sin(a), py * Math.sin(a) + pz * Math.cos(a)])
    }
    const low = Math.min(...turned.map((p) => p[1]))
    for (const p of turned) addParticle(w, [p[0], p[1] - low + 0.1, p[2]], 1)
    for (const [i, j, , rest, bend] of cloth.links) w.springs.push([i, j, rest, bend ? 0.0006 : 0])
    w.planes.push(FLOOR)
    return { w, seconds: 4, levels: false }
  },
  pile() {
    const w = world(0.1)
    for (let k = 0; k < 6; k++) {
      const turn = k * 0.5
      const tilt = 0.08 * (k % 2 ? 1 : -1)
      addCloth(
        w,
        10,
        10,
        (a, b) => {
          const u = (a - 4.5) * 0.2
          const v = (b - 4.5) * 0.2
          return [
            u * Math.cos(turn) - v * Math.sin(turn) + (k % 3) * 0.1,
            0.6 + k * 0.5 + u * tilt,
            u * Math.sin(turn) + v * Math.cos(turn),
          ]
        },
        k + 1,
      )
    }
    w.planes.push(FLOOR)
    return { w, seconds: 8 }
  },
  net() {
    const w = world(0.1)
    const side = 20
    addCloth(
      w,
      side,
      side,
      (a, b) => [(a - 9.5) * 0.2, 3.5, (b - 9.5) * 0.2],
      1,
      (a, b) => (a === 0 || a === side - 1) && (b === 0 || b === side - 1),
    )
    const next = random(7)
    for (let a = 0; a < 5; a++)
      for (let b = 0; b < 6; b++)
        for (let c = 0; c < 5; c++)
          addParticle(w, [
            (a - 2) * 0.21 + (next() - 0.5) * 0.01,
            4.2 + b * 0.21,
            (c - 2) * 0.21 + (next() - 0.5) * 0.01,
          ])
    w.planes.push(FLOOR)
    return { w, seconds: 8 }
  },
}

// ---- what we measure -----------------------------------------------------------------------------
function measure(name, w, history) {
  const n = w.x.length
  const d2 = 2 * w.r
  const lastSecond = history.slice(-60)
  const speed = (i) => Math.max(...lastSecond.map((v) => len(v[i])))
  const loose = [...Array(n).keys()].filter((i) => !w.fixed[i])
  const moving = loose.filter((i) => speed(i) > 0.1).length
  let deepest = 0
  let deepestApart = 0
  for (const [i, j] of pairs(w.x, d2)) {
    const overlap = d2 - len(sub(w.x[i], w.x[j]))
    deepest = Math.max(deepest, overlap)
    if (w.body[i] !== w.body[j] || w.body[i] === 0) deepestApart = Math.max(deepestApart, overlap)
  }
  for (const plane of w.planes)
    for (const i of loose) deepest = Math.max(deepest, w.r - (dot(w.x[i], plane.n) - plane.d))
  const stretch = w.springs
    .filter((s) => s[3] === 0)
    .map(([i, j, rest]) => (len(sub(w.x[i], w.x[j])) - rest) / rest)
  const meanStretch = stretch.length ? stretch.reduce((a, b) => a + b, 0) / stretch.length : 0
  const worstStretch = stretch.length ? Math.max(...stretch) : 0
  const mm = (m) => `${(m * 1000).toFixed(1)} mm`
  const pc = (f) => `${(f * 100).toFixed(1)}%`
  if (name === 'column')
    return `top ${(w.x[9][1]).toFixed(3)} m of 1.900, ${moving} of 10 moving, sideways ${mm(Math.hypot(w.x[9][0], w.x[9][2]))}`
  if (name === 'box') return `deepest ${mm(deepest)}, ${moving} of ${n} moving`
  if (name === 'hanging')
    return `stretch ${pc(meanStretch)}, worst ${pc(worstStretch)}, ${moving} moving`
  if (name === 'drop') {
    // two particles of the T-shirt, joined by no spring, closer than a radius: a layer sunk into
    // another by more than half its thickness
    const joined = new Set(w.springs.map(([i, j]) => `${Math.min(i, j)},${Math.max(i, j)}`))
    const close = (share) =>
      pairs(w.x, share * d2).filter(([i, j]) => !joined.has(`${i},${j}`)).length
    return `${close(0.75)} pairs closer than ¾ of a diameter, ${close(0.5)} closer than half, ${moving} of ${n} moving`
  }
  if (name === 'tshirt') {
    const mid = [0, 1, 2].map((k) => w.x.reduce((s, p) => s + p[k], 0) / n)
    const was = w.start
    const moved = len(sub(mid, was))
    return `middle moved ${(moved * 100).toFixed(2)} cm, stretch ${pc(meanStretch)}, worst ${pc(worstStretch)}`
  }
  if (name === 'pile') {
    // a particle of a cloth dropped later found under a cloth dropped earlier: it went through
    let through = 0
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if (w.body[j] >= w.body[i]) continue
        const across = Math.hypot(w.x[i][0] - w.x[j][0], w.x[i][2] - w.x[j][2])
        if (across < w.r && w.x[j][1] - w.x[i][1] > w.r) {
          through++
          break
        }
      }
    const mean = loose.reduce((s, i) => s + len(w.v[i]), 0) / loose.length
    return `${through} particles under an earlier cloth, deepest between cloths ${mm(deepestApart)}, still sliding at ${(mean * 100).toFixed(0)} cm/s (no friction)`
  }
  if (name === 'net') {
    const netY = Math.min(...w.x.filter((_, i) => w.body[i] === 1).map((p) => p[1]))
    const grains = loose.filter((i) => w.body[i] === 0)
    const under = grains.filter((i) => w.x[i][1] < netY - d2)
    const inside = (i) => Math.abs(w.x[i][0]) < 1.9 && Math.abs(w.x[i][2]) < 1.9
    const through = under.filter(inside).length
    const off = under.length - through
    const grainsMoving = grains.filter((i) => speed(i) > 0.1).length
    const middle = w.x[9 + 9 * 20][1]
    return `${through} grains through, ${off} off the side, middle of the net at ${middle.toFixed(2)} m, worst stretch ${pc(worstStretch)}, ${grainsMoving} of ${grains.length} grains moving`
  }
  return ''
}

const WAYS = [
  { name: 'ours, 3 substeps', step: (w) => oursStep(w, 3, w.levels) },
  { name: 'AVBD, 3 substeps × 3 iterations', step: (w) => avbdStep(w, 3, 3) },
  { name: 'AVBD, 1 step × 10 iterations', step: (w) => avbdStep(w, 1, 10) },
]
// node docs/topics/avbd-trial.mjs sensitivity: the authors' values against ours, on two scenes
if (process.argv[2] === 'sensitivity') {
  WAYS.length = 0
  for (const [label, params] of [
    ['authors', REFERENCE],
    ['table', TUNED],
  ])
    for (const [sub, it] of [
      [3, 3],
      [1, 10],
    ])
      WAYS.push({
        name: `AVBD ${label}, ${sub} × ${it}`,
        step: (w) => avbdStep(w, sub, it, params),
      })
  process.argv.splice(2, 1, 'column', 'box')
}

const asked = process.argv.slice(2)
const names = asked.length ? asked : Object.keys(SCENES)
const rows = []
for (const name of names) {
  for (const way of WAYS) {
    const { w, seconds, levels = true } = SCENES[name]()
    w.levels = levels
    w.start = [0, 1, 2].map((k) => w.x.reduce((s, p) => s + p[k], 0) / w.x.length)
    const history = []
    const began = performance.now()
    for (let step = 0; step < 60 * seconds; step++) {
      way.step(w)
      history.push(w.v.map((v) => [...v]))
    }
    const ms = (performance.now() - began) / (60 * seconds)
    const colors = w.colors ? `, ${w.colors} colors` : ''
    rows.push(
      `| ${name} | ${way.name} | ${measure(name, w, history)}${colors} | ${ms.toFixed(1)} |`,
    )
    console.error(`${name}, ${way.name}: done`)
  }
}
console.log('| Scene | Way | After the run | CPU ms a step |')
console.log('| --- | --- | --- | --- |')
for (const row of rows) console.log(row)
