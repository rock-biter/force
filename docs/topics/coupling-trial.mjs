// Particles touching rigid crates: who moves whom, and when. Eight ways, on the CPU, on twelve
// scenes, one table at the end. Chapter 086.
// Run with: node docs/topics/coupling-trial.mjs [names of scenes] [names of ways], about four
// minutes for all; TRACE=1 prints the crates every quarter of a second.
//
// A, all AVBD, as three-avbd does it (its docs/DEFORMABLES_DESIGN.md, sections 2.3 and 5): each
// crate is a block of 6 numbers, 3 to move and 3 to turn, solved in one loop with the particles
// and colored with them; every contact, particle against particle too, is an AVBD contact as in
// chapter 084 (avbd-trial.mjs). Two crates touch where a corner of one is in or near the other.
// B, AVBD first, as Jolt does with its soft bodies (docs/Architecture.md, "Soft Body Simulate"
// and "Soft Body Finalize"): at each substep, AVBD on the crates alone, against the floor, the
// walls and each other; then our substep on the particles, where a particle touching a crate takes
// a share of the overlap by lightness, 1 / m against the crate's generalized lightness at that
// point, 1 / M + (r × n) · I⁻¹ (r × n) (Müller and others 2020, section 3.3.1). A crate meets its
// N contacts of a round as N copies of itself, each N times lighter, and moves by what its copies
// moved, averaged: mass splitting, as in chapter 018, since a plain average would lose push. Its
// velocity is all it moved in the substep, in both stages.
// Br, the other way round: our substep on the particles first, then AVBD on the crates.
// B0 and Br0: the same, with α = 0 for the crates. AVBD puts right only 1 − α of an overlap a
// contact already had when the substep began, so a crate the other stage pushed into the floor
// comes out slowly; with α = 0 all at once.
// Brα: as Br, with α = 0.95, but the overlap counted as old is the one the crates had at the start
// of the substep, before anything moved: what the substep itself made is put right at once, an
// overlap really left from before comes out slowly.
// C, all particles, as FleX does (Macklin and others 2014, section 5): a crate is a grid of
// particles of the same radius, pushed like any other, and put back into a rigid pose after each
// round of pushes (shape matching).
// Cs, as C, but the particles only find who is near: a particle near a crate's particles is
// pushed out of the crate's box, the box its particles were put back into, as one contact; a
// particle of the crate is pushed back along the same normal. FleX (section 5.1) stores a sampled
// distance to the surface and its direction on each particle of a rigid shape for the same
// purpose; for a box we can use the box itself.
//
// Our substep is chapter 084's, with masses: 3 substeps of 1/180 s, 4 passes over the springs, the
// levels (decision 028), 3 rounds of pushes by half the sum and half the average (decision 015),
// the side two bodies came from kept (decision 046), the speed limit (decision 045). AVBD: 3
// substeps of 3 iterations, α 0.95, γ 0.999, β 1 000 000 for particles of 10 cm (chapter 084).
// α applies to overlaps only. Contacts are found with a margin of a diameter, and AVBD's own code
// (avbd-demo3d, manifold.cpp) applies 1 − α to every contact it finds, but it finds them only once
// shapes touch, with a margin of 1 cm. Applied to a gap of up to 20 cm, it braked bodies before
// they touched: a grain falling on the floor took 1 s instead of 0.43. CUSHION=1 brings that back.
// Particles of 10 cm radius and 1 kg. No friction.

const G = 9.81
const STEP = 1 / 60
const SUBSTEPS = 3
const H = STEP / SUBSTEPS

// ---- vectors and quaternions [x, y, z, w] ------------------------------------------------------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const AXES = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]

const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
const conj = (q) => [-q[0], -q[1], -q[2], q[3]]
const qnorm = (q) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3])
  return q.map((c) => c / l)
}
const rotate = (q, v) => {
  const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), conj(q))
  return [p[0], p[1], p[2]]
}
/** The quaternion of a rotation vector: its direction is the axis, its length the angle. */
const fromRotvec = (t) => {
  const a = len(t)
  if (a < 1e-12) return qnorm([t[0] / 2, t[1] / 2, t[2] / 2, 1])
  const s = Math.sin(a / 2) / a
  return [t[0] * s, t[1] * s, t[2] * s, Math.cos(a / 2)]
}
const toRotvec = (q) => {
  const sign = q[3] < 0 ? -1 : 1
  const v = [q[0] * sign, q[1] * sign, q[2] * sign]
  const s = len(v)
  if (s < 1e-12) return scale(v, 2)
  return scale(v, (2 * Math.atan2(s, q[3] * sign)) / s)
}
/** Turns q by the rotation vector t, given in world space. */
const turn = (q, t) => qnorm(qmul(fromRotvec(t), q))
/** How far q has turned from q0, as a rotation vector in world space. */
const turned = (q, q0) => toRotvec(qmul(q, conj(q0)))

// ---- a world -------------------------------------------------------------------------------------
/**
 * Particles (x, v, mass m, fixed or not, body: 0 loose, 1 and on a cloth or a crate's grid,
 * crateOf: the crate whose grid it belongs to in ways C and Cs, whose particles never push each
 * other), springs [i, j, rest, give in m/N] where a give of 0 is a rigid edge, planes {n, d} where
 * a particle stays at n · x ≥ d + r, and crates.
 */
function world(r) {
  return {
    r,
    x: [],
    v: [],
    m: [],
    fixed: [],
    body: [],
    crateOf: [],
    springs: [],
    planes: [],
    crates: [],
    g: [0, -G, 0], // turned, it makes the floor a slope
  }
}
function addParticle(w, p, { body = 0, fixed = false, mass = 1, crate = -1 } = {}) {
  w.x.push([...p])
  w.v.push([0, 0, 0])
  w.m.push(mass)
  w.fixed.push(fixed)
  w.body.push(body)
  w.crateOf.push(crate)
  return w.x.length - 1
}
const FLOOR = { n: [0, 1, 0], d: 0 }

/**
 * A crate of half sizes `half` and mass `mass`: a rigid box for ways A and B; for ways C and Cs a
 * grid of particles that fills the same box, at a diameter from each other. A fixed crate never
 * moves, as if it were the ground.
 */
function addCrate(w, way, center, half, mass, fixed = false) {
  const index = w.crates.length
  if (way === 'C' || way === 'Cs') {
    const counts = half.map((h) => Math.max(1, Math.round(h / w.r)))
    const total = counts[0] * counts[1] * counts[2]
    const ids = []
    const rest = []
    for (let a = 0; a < counts[0]; a++)
      for (let b = 0; b < counts[1]; b++)
        for (let c = 0; c < counts[2]; c++) {
          const o = [a, b, c].map((k, axis) => (k - (counts[axis] - 1) / 2) * 2 * w.r)
          rest.push(o)
          ids.push(
            addParticle(w, add(center, o), {
              body: 100 + index,
              mass: mass / total,
              crate: index,
              fixed,
            }),
          )
        }
    w.crates.push({
      mode: 'particles',
      fixed,
      surface: way === 'Cs',
      half: counts.map((k) => k * w.r),
      M: mass,
      ids,
      rest,
      c: [...center],
      q: [0, 0, 0, 1],
    })
    return
  }
  const [hx, hy, hz] = half
  w.crates.push({
    mode: 'rigid',
    fixed,
    half,
    M: mass,
    // the moments of a solid box about its axes
    I: [
      (mass / 3) * (hy * hy + hz * hz),
      (mass / 3) * (hx * hx + hz * hz),
      (mass / 3) * (hx * hx + hy * hy),
    ],
    c: [...center],
    q: [0, 0, 0, 1],
    v: [0, 0, 0],
    om: [0, 0, 0],
  })
}

/** A cloth of columns × rows, a spring along every side and against folding two places on. */
function addCloth(w, columns, rows, at, body, held = () => false, give = 0.001) {
  const first = w.x.length
  for (let b = 0; b < rows; b++)
    for (let a = 0; a < columns; a++) addParticle(w, at(a, b), { body, fixed: held(a, b) })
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

/** Pairs of particles closer than `reach`, from a grid of cells that wide; not two of one crate. */
function pairs(w, x, reach, sameCrate = false) {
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
          for (const j of cells.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
            if (j <= i || len(sub(p, x[j])) >= reach) continue
            if (!sameCrate && w.crateOf[i] >= 0 && w.crateOf[i] === w.crateOf[j]) continue
            found.push([i, j])
          }
  })
  return found
}

// ---- a box ---------------------------------------------------------------------------------------
/** A rigid crate's inertia in world space, turned by q, times v; and its inverse. */
const inertia = (B, q, v) =>
  rotate(
    q,
    rotate(conj(q), v).map((c, k) => c * B.I[k]),
  )
const inverseInertia = (B, q, v) =>
  rotate(
    q,
    rotate(conj(q), v).map((c, k) => c / B.I[k]),
  )
/** How easily a rigid crate gives at a point `arm` from its center, pushed along n. */
const lightness = (B, q, arm, n) => {
  const rn = cross(arm, n)
  return 1 / B.M + dot(rn, inverseInertia(B, q, rn))
}
const CORNERS = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => [a, b, c])))
const cornerOf = (B, c, q, k) =>
  add(
    c,
    rotate(
      q,
      CORNERS[k].map((s, a) => s * B.half[a]),
    ),
  )

/**
 * A sphere of radius r at p against a box of half sizes `half` at (c, q): the normal out of the
 * box toward the sphere and the point of the box it touches, both in the box's own space, and the
 * gap (negative: overlap). This is the box's signed distance, minus r. A center inside the box
 * goes out through the face it is least deep under.
 */
function boxContact(B, c, q, p, r) {
  const l = rotate(conj(q), sub(p, c))
  const at = l.map((v, k) => Math.min(Math.max(v, -B.half[k]), B.half[k]))
  const d = sub(l, at)
  const dist = len(d)
  // outside; a point on the surface itself goes on below, through the face it is on
  if (dist > 1e-9) return { nLocal: scale(d, 1 / dist), anchorLocal: at, gap: dist - r }
  let axis = 0
  let least = Infinity
  for (let k = 0; k < 3; k++) {
    const depth = B.half[k] - Math.abs(l[k])
    if (depth < least) {
      least = depth
      axis = k
    }
  }
  const nLocal = [0, 0, 0]
  nLocal[axis] = Math.sign(l[axis]) || 1
  const anchorLocal = [...l]
  anchorLocal[axis] = nLocal[axis] * B.half[axis]
  return { nLocal, anchorLocal, gap: -least - r }
}

/**
 * Two boxes, b and o, near each other: the axis of a face, of either box, along which they overlap
 * least, pointing from o to b; then the corners of each box near the other's face across that
 * axis, as points of contact. Only the axes of faces, no edge against edge: a simpler form of what
 * engines do with their separating axes, enough for crates that lie flat on each other.
 */
function boxPair(B, cb, qb, O, co, qo, margin) {
  const d = sub(cb, co)
  const axesB = AXES.map((e) => rotate(qb, e))
  const axesO = AXES.map((e) => rotate(qo, e))
  const extent = (axes, half, n) => axes.reduce((s, a, k) => s + Math.abs(dot(a, n)) * half[k], 0)
  let best = null
  for (const a of [...axesO, ...axesB]) {
    const n = dot(a, d) < 0 ? scale(a, -1) : a
    const sep = dot(n, d) - extent(axesB, B.half, n) - extent(axesO, O.half, n)
    if (!best || sep > best.sep) best = { n, sep }
  }
  if (best.sep > margin) return []
  const n = best.n
  /** Whether a point lies over the face of box (c, q) that faces along ±n, give or take 1 mm. */
  const over = (X, c, q, p) => {
    const l = rotate(conj(q), sub(p, c))
    const along = rotate(conj(q), n).map(Math.abs)
    const skip = along.indexOf(Math.max(...along))
    return l.every((v, k) => k === skip || Math.abs(v) <= X.half[k] + 0.001)
  }
  const list = []
  const faceO = dot(n, co) + extent(axesO, O.half, n) // o's face toward b: n · p = faceO
  const faceB = dot(n, cb) - extent(axesB, B.half, n) // b's face toward o: n · p = faceB
  CORNERS.forEach((_, k) => {
    const p = cornerOf(B, cb, qb, k)
    const gap = dot(n, p) - faceO
    if (gap < margin && over(O, co, qo, p))
      list.push({ k: `b${k}`, gap, arm: sub(p, cb), armO: sub(sub(p, scale(n, gap)), co) })
    const pO = cornerOf(O, co, qo, k)
    const gapO = faceB - dot(n, pO)
    if (gapO < margin && over(B, cb, qb, pO))
      list.push({ k: `o${k}`, gap: gapO, arm: sub(add(pO, scale(n, gapO)), cb), armO: sub(pO, co) })
  })
  return list.map((c) => ({ ...c, nrm: n }))
}

// ---- a crate of particles: shape matching ------------------------------------------------------
/**
 * Puts a crate's particles back into a rigid pose: the center of mass where they are, turned by
 * the rotation closest to how they lie, found by turning the last rotation a little at a time
 * toward it.
 */
function shapeMatch(S, x) {
  const c = [0, 0, 0]
  for (const i of S.ids) for (let k = 0; k < 3; k++) c[k] += x[i][k] / S.ids.length
  // the columns of A = Σ (x − c) restᵀ
  const A = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  S.ids.forEach((i, k) => {
    const d = sub(x[i], c)
    for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) A[b][a] += d[a] * S.rest[k][b]
  })
  let q = S.q
  for (let it = 0; it < 20; it++) {
    const R = AXES.map((e) => rotate(q, e))
    let omega = [0, 0, 0]
    let along = 0
    for (let b = 0; b < 3; b++) {
      omega = add(omega, cross(R[b], A[b]))
      along += dot(R[b], A[b])
    }
    omega = scale(omega, 1 / (Math.abs(along) + 1e-9))
    if (len(omega) < 1e-9) break
    q = turn(q, omega)
  }
  S.q = q
  S.c = c
  S.ids.forEach((i, k) => {
    x[i] = add(c, rotate(q, S.rest[k]))
  })
}

// ---- our substep, with masses and crates ---------------------------------------------------------
/** The levels of decision 028, once a step: 0 on the floor, one more than the lowest one under. */
function levelsOf(w) {
  const n = w.x.length
  let levels = new Int32Array(n).fill(-1)
  const touching = pairs(w, w.x, 2 * w.r * 1.01, true) // a crate's own grid stacks too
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
  return levels
}

/**
 * Our substep on the particles. Rigid crates are moved by their shares of the pushes, and, with
 * `keepSpeed`, keep what they moved as velocity; crates of particles are put back into shape.
 */
function oursSubstep(w, levels, keepSpeed = true) {
  const h = H
  const r = w.r
  const limit = (0.75 * r) / h
  const n = w.x.length
  const d2 = 2 * r
  const rigid = w.crates.filter((B) => B.mode === 'rigid')
  const shaped = w.crates.filter((S) => S.mode === 'particles')
  const inv = (i) => (w.fixed[i] ? 0 : 1 / w.m[i])
  const tiltOf = (i, j) =>
    levels[i] >= 0 && levels[j] >= 0 ? Math.exp(1.5 * (levels[i] - levels[j])) : 1
  const start = w.x.map((p) => [...p])
  const p = w.x.map((xi, i) => {
    if (w.fixed[i]) return [...xi]
    w.v[i] = add(w.v[i], scale(w.g, h))
    return add(xi, scale(w.v[i], h))
  })
  // the springs, XPBD, a running total each
  const totals = new Float64Array(w.springs.length)
  for (let pass = 0; pass < 4; pass++)
    w.springs.forEach(([i, j, rest, give], k) => {
      const wi = inv(i)
      const wj = inv(j)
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
  // the rigid crates' contacts, found once, on the side each particle was on when the substep began
  const before = rigid.map((B) => ({ c: [...B.c], q: [...B.q] }))
  const touch = rigid.map((B) => {
    const list = []
    for (let i = 0; i < n; i++) {
      const t = boxContact(B, B.c, B.q, start[i], r)
      if (t.gap >= d2) continue
      t.i = i
      list.push(t)
    }
    return list
  })
  /** A contact with a rigid crate where it is now: overlap, normal, arm, both lightnesses. */
  const against = (B, t, pi) => {
    const nW = rotate(B.q, t.nLocal)
    const anchor = add(B.c, rotate(B.q, t.anchorLocal))
    const arm = sub(anchor, B.c)
    return {
      overlap: r - dot(nW, sub(pi, anchor)),
      nW,
      arm,
      wp: inv(t.i),
      wc: B.fixed ? 0 : lightness(B, B.q, arm, nW),
    }
  }
  // the pushes: 3 rounds, half the sum and half the average
  const near = pairs(w, p, d2 + r)
  const nbr = Array.from({ length: n }, () => [])
  for (const [i, j] of near) {
    nbr[i].push(j)
    nbr[j].push(i)
  }
  let cur = p
  for (let round = 0; round < 3; round++) {
    // the rigid crates' contacts that push in this round, from where everything is at its start
    const hits = rigid.map((B, b) =>
      touch[b].map((t) => ({ ...against(B, t, cur[t.i]), i: t.i })).filter((k) => k.overlap > 0),
    )
    const hitsOf = Array.from({ length: n }, () => [])
    hits.forEach((list) => {
      for (const k of list) hitsOf[k.i].push({ k, copies: list.length })
    })
    // crates with surfaces: their box where their particles are now
    for (const S of shaped) if (S.surface && !S.fixed) shapeMatch(S, cur)
    const next = cur.map((pi, i) => {
      if (w.fixed[i]) return pi
      const sum = [0, 0, 0]
      let count = 0
      const push = (out, overlap, share) => {
        for (let c = 0; c < 3; c++) sum[c] += out[c] * overlap * share
        count++
      }
      for (const plane of w.planes) {
        const overlap = r - (dot(pi, plane.n) - plane.d)
        if (overlap > 0) push(plane.n, overlap, 1)
      }
      const gi = w.crateOf[i]
      const nearCrates = new Map() // crate with a surface → its particle nearest to i
      for (const j of nbr[i]) {
        const away = sub(pi, cur[j])
        const far = len(away)
        const gj = w.crateOf[j]
        const Sj = gj >= 0 ? w.crates[gj] : null
        const Si = gi >= 0 ? w.crates[gi] : null
        if (Sj?.surface) {
          // i against the box of j's crate, once per crate, below. The box's face lies a radius
          // out from its particles' centers: a particle can touch it touching no particle of the
          // crate, so any particle of the crate in reach will do
          if (far < d2 + r && (!nearCrates.has(gj) || far < nearCrates.get(gj).far))
            nearCrates.set(gj, { j, far })
          continue
        }
        if (Si?.surface) {
          // j is not of a crate: i, of a crate, is pushed back along the normal j gets
          if (far >= d2 + r) continue
          const t = boxContact(Si, Si.c, Si.q, cur[j], r)
          if (t.gap >= 0) continue
          const share = (inv(i) * tiltOf(i, j)) / (inv(i) * tiltOf(i, j) + inv(j))
          push(scale(rotate(Si.q, t.nLocal), -1), -t.gap, share)
          continue
        }
        if (far >= d2 || far === 0) continue
        let out = scale(away, 1 / far)
        let overlap = d2 - far
        const apart = w.body[i] === 0 || w.body[i] !== w.body[j]
        if (apart) {
          const was = sub(start[i], start[j])
          const wasFar = len(was)
          if (wasFar > 0) {
            out = scale(was, 1 / wasFar)
            overlap = d2 - dot(away, out)
          }
        }
        if (overlap <= 0) continue
        const tilt = tiltOf(i, j)
        push(out, overlap, (inv(i) * tilt) / (inv(i) * tilt + inv(j)))
      }
      for (const [g, { j }] of nearCrates) {
        const S = w.crates[g]
        const t = boxContact(S, S.c, S.q, pi, r)
        if (t.gap >= 0) continue
        const tilt = tiltOf(i, j)
        push(rotate(S.q, t.nLocal), -t.gap, (inv(i) * tilt) / (inv(i) * tilt + inv(j)))
      }
      // against a rigid crate: the particle takes its share against a copy of the crate
      for (const { k, copies } of hitsOf[i]) push(k.nW, k.overlap, k.wp / (k.wp + copies * k.wc))
      if (!count) return pi
      return pi.map((c, k) => c + sum[k] * (0.5 + 0.5 / count))
    })
    // a rigid crate: each copy, of mass M / copies, takes its share; the copies averaged are the
    // crate moved by the sum of the shares over its whole mass
    rigid.forEach((B, b) => {
      const copies = hits[b].length
      if (!copies || B.fixed) return
      let move = [0, 0, 0]
      let spin = [0, 0, 0]
      for (const k of hits[b]) {
        const impulse = k.overlap / (k.wp + copies * k.wc) // mass times meters, along −n for the crate
        move = add(move, scale(k.nW, -impulse / B.M))
        spin = add(spin, scale(inverseInertia(B, B.q, cross(k.arm, k.nW)), -impulse))
      }
      B.c = add(B.c, move)
      B.q = turn(B.q, spin)
    })
    for (const S of shaped) if (!S.fixed) shapeMatch(S, next)
    cur = next
  }
  // velocities from the move, under the speed limit
  for (let i = 0; i < n; i++) {
    if (w.fixed[i]) continue
    const vel = scale(sub(cur[i], start[i]), 1 / h)
    const speed = len(vel)
    const cut = speed > limit ? limit / speed : 1
    w.v[i] = scale(vel, cut)
    w.x[i] = add(start[i], scale(w.v[i], h))
  }
  // a rigid crate keeps, as velocity, what the particles moved it, on top of what AVBD moved it
  if (keepSpeed)
    rigid.forEach((B, b) => {
      B.v = add(B.v, scale(sub(B.c, before[b].c), 1 / h))
      B.om = add(B.om, scale(turned(B.q, before[b].q), 1 / h))
    })
}

// ---- AVBD, particles and crates ------------------------------------------------------------------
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
/** Solves the 6 × 6 system a · x = b, by elimination. */
function solve6(a, b) {
  const m = a.map((row, i) => [...row, b[i]])
  for (let col = 0; col < 6; col++) {
    let pivot = col
    for (let r = col + 1; r < 6; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r
    ;[m[col], m[pivot]] = [m[pivot], m[col]]
    const d = m[col][col]
    if (Math.abs(d) < 1e-14) return [0, 0, 0, 0, 0, 0]
    for (let r = col + 1; r < 6; r++) {
      const k = m[r][col] / d
      for (let c = col; c < 7; c++) m[r][c] -= k * m[col][c]
    }
  }
  const x = new Array(6).fill(0)
  for (let r = 5; r >= 0; r--) {
    let s = m[r][6]
    for (let c = r + 1; c < 6; c++) s -= m[r][c] * x[c]
    x[r] = s / m[r][r]
  }
  return x
}
/** Adds k n nᵀ, and for a distance a diagonal of |force| / length across it (section 3.5). */
function stamp(H3, n, k, across = 0) {
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) H3[a * 3 + b] += k * n[a] * n[b]
  if (across > 0)
    for (let a = 0; a < 3; a++) {
      const col = [0, 1, 2].map((b) => (a === b ? 1 : 0) - n[a] * n[b])
      H3[a * 4] += across * len(col)
    }
}

/**
 * One AVBD substep. With `particles`, the particles and the crates in one loop (way A); without,
 * the crates alone, against the planes and each other (a stage of ways B and Br). With
 * `predicted`, the crates have already moved on with their speed and gravity, and been pushed by
 * the particles (way Br): AVBD holds them to where they are and only adds its contacts; the caller
 * works out their velocity. With `before`, the crates' poses at the start of the substep, the
 * overlap counted as old is the one they had there (way Brα).
 */
function avbdSubstep(w, iterations, particles, params = TUNED, predicted = false, before = null) {
  const { alpha: ALPHA, gamma: GAMMA, kMin: K_MIN } = params
  const BETA = (params.beta * 0.1) / w.r
  const h = H
  const n = w.x.length
  const d2 = 2 * w.r
  const crates = w.crates
  const block = (b) => n + b
  w.contacts ??= new Map() // kept from substep to substep: key → { λ, K }
  w.edgeState ??= w.springs.map(() => ({ λ: 0, K: K_MIN }))
  w.prevV ??= w.v.map((v) => [...v])
  for (const B of crates) B.prevV ??= [...B.v]
  const start = w.x.map((p) => [...p])
  const c0 = crates.map((B) => [...B.c])
  const q0 = crates.map((B) => [...B.q])
  /** How far a point of crate b, `arm` from its center, moved along n from `before` to now. */
  const moved = (b, arm, nrm) =>
    dot(nrm, sub(c0[b], before[b].c)) + dot(cross(arm, nrm), turned(q0[b], before[b].q))
  // contacts found once, with a margin of a diameter, kept with what they learned
  const found = new Map()
  const keep = (key, item) => {
    const old = w.contacts.get(key)
    item.λ = old ? old.λ * ALPHA * GAMMA : 0
    item.K = old ? Math.min(Math.max(old.K * GAMMA, K_MIN), K_MAX) : K_MIN
    found.set(key, item)
  }
  if (particles) {
    for (const [i, j] of pairs(w, start, d2 + d2)) {
      const away = sub(start[i], start[j])
      const far = len(away)
      if (far === 0) continue
      keep(`${i},${j}`, { kind: 'pp', i, j, nrm: scale(away, 1 / far), C0: far - d2 })
    }
    w.planes.forEach((plane, q) => {
      for (let i = 0; i < n; i++) {
        if (w.fixed[i]) continue
        const gap = dot(start[i], plane.n) - plane.d - w.r
        if (gap < d2) keep(`${i},p${q}`, { kind: 'pl', i, nrm: plane.n, C0: gap })
      }
    })
    crates.forEach((B, b) => {
      for (let i = 0; i < n; i++) {
        const t = boxContact(B, c0[b], q0[b], start[i], w.r)
        if (t.gap >= d2) continue
        const nrm = rotate(q0[b], t.nLocal)
        const arm = rotate(q0[b], t.anchorLocal)
        keep(`b${b},${i}`, { kind: 'bx', b, i, nrm, arm, C0: t.gap })
      }
    })
  }
  crates.forEach((B, b) => {
    w.planes.forEach((plane, q) => {
      CORNERS.forEach((_, k) => {
        const corner = cornerOf(B, c0[b], q0[b], k)
        const gap = dot(corner, plane.n) - plane.d
        if (gap < d2)
          keep(`b${b},p${q},${k}`, {
            kind: 'bp',
            b,
            nrm: plane.n,
            arm: sub(corner, c0[b]),
            C0: gap,
            Cold: before ? gap - moved(b, sub(corner, c0[b]), plane.n) : undefined,
          })
      })
    })
    // crate b against each crate o after it: the normal from o to b, a point on each
    crates.forEach((O, o) => {
      if (o <= b) return
      for (const t of boxPair(B, c0[b], q0[b], O, c0[o], q0[o], d2))
        keep(`b${b},b${o},${t.k}`, {
          kind: 'bb',
          b,
          o,
          nrm: t.nrm,
          arm: t.arm,
          armO: t.armO,
          C0: t.gap,
          Cold: before ? t.gap - moved(b, t.arm, t.nrm) + moved(o, t.armO, t.nrm) : undefined,
        })
    })
  })
  w.contacts = found
  if (particles)
    for (const e of w.edgeState) {
      e.λ *= ALPHA * GAMMA
      e.K = Math.min(Math.max(e.K * GAMMA, K_MIN), K_MAX)
    }
  const edgeStart = w.springs.map(([i, j, rest]) => len(sub(start[i], start[j])) - rest)
  // who acts on each particle, and on each crate (block n + b)
  const acts = Array.from({ length: n + crates.length }, () => [])
  for (const c of found.values()) {
    if (c.kind === 'pp') {
      acts[c.i].push(['c', c, 1, c.j])
      acts[c.j].push(['c', c, -1, c.i])
    } else if (c.kind === 'pl') acts[c.i].push(['c', c, 1, -1])
    else if (c.kind === 'bx') {
      acts[c.i].push(['c', c, 1, block(c.b)])
      acts[block(c.b)].push(['b', c, 0, c.i])
    } else if (c.kind === 'bp') acts[block(c.b)].push(['b', c, 0, -1])
    else {
      acts[block(c.b)].push(['b', c, 0, block(c.o)])
      acts[block(c.o)].push(['b', c, 0, block(c.b)])
    }
  }
  if (particles)
    w.springs.forEach((spring, k) => {
      acts[spring[0]].push(['s', k, 1, spring[1]])
      acts[spring[1]].push(['s', k, -1, spring[0]])
    })
  // colors: two blocks joined by a spring or a contact never share one; the crates last
  const first = particles ? 0 : n
  const last = n + crates.length
  const color = new Int32Array(last).fill(-1)
  let colors = 0
  for (let k = first; k < last; k++) {
    const used = new Set()
    for (const [, , , other] of acts[k]) if (other >= 0) used.add(color[other])
    let c = 0
    while (used.has(c)) c++
    color[k] = c
    colors = Math.max(colors, c + 1)
  }
  if (particles) w.colors = Math.max(w.colors ?? 0, colors)
  const byColor = Array.from({ length: colors }, () => [])
  for (let k = first; k < last; k++)
    if (k >= n ? !crates[k - n].fixed : !w.fixed[k]) byColor[color[k]].push(k)
  // where each would go alone, and the first guess: adaptive (VBD, section 3.7)
  const gv = w.g
  const weightOf = (prev, now) => {
    const a = dot(sub(now, prev), gv) / len(gv) / h // acceleration along gravity, last substep
    const weight = Math.min(Math.max(a / len(gv), 0), 1)
    return Number.isFinite(weight) ? weight : 0
  }
  const y = start.map((p, i) => (w.fixed[i] ? p : add(add(p, scale(w.v[i], h)), scale(gv, h * h))))
  const x = particles
    ? start.map((p, i) =>
        w.fixed[i]
          ? [...p]
          : add(add(p, scale(w.v[i], h)), scale(gv, weightOf(w.prevV[i], w.v[i]) * h * h)),
      )
    : start
  const yc = crates.map((B, b) =>
    predicted ? c0[b] : add(add(c0[b], scale(B.v, h)), scale(gv, h * h)),
  )
  const qTilde = crates.map((B, b) => (predicted ? q0[b] : turn(q0[b], scale(B.om, h))))
  if (!predicted)
    crates.forEach((B, b) => {
      if (B.fixed) return
      B.c = add(add(c0[b], scale(B.v, h)), scale(gv, weightOf(B.prevV, B.v) * h * h))
      B.q = qTilde[b]
    })
  /** How far a point of crate b, `arm` from its center, has moved along n in this substep. */
  const boxMove = (b, arm, nrm) =>
    dot(nrm, sub(crates[b].c, c0[b])) + dot(cross(arm, nrm), turned(crates[b].q, q0[b]))
  const contactC = (c) => {
    // only an overlap is an error to put right slowly; a gap is no error at all
    const base = c.C0 - ALPHA * Math.min(c.Cold ?? c.C0, process.env.CUSHION ? Infinity : 0)
    if (c.kind === 'pp')
      return base + dot(c.nrm, sub(sub(x[c.i], start[c.i]), sub(x[c.j], start[c.j])))
    if (c.kind === 'pl') return base + dot(c.nrm, sub(x[c.i], start[c.i]))
    if (c.kind === 'bp') return base + boxMove(c.b, c.arm, c.nrm)
    if (c.kind === 'bx')
      return base + dot(c.nrm, sub(x[c.i], start[c.i])) - boxMove(c.b, c.arm, c.nrm)
    return base + boxMove(c.b, c.arm, c.nrm) - boxMove(c.o, c.armO, c.nrm)
  }
  const edgeC = (k) => {
    const [i, j, rest] = w.springs[k]
    return len(sub(x[i], x[j])) - rest - ALPHA * edgeStart[k]
  }
  const Iw = crates.map((B, b) => AXES.map((e) => inertia(B, q0[b], e)))
  for (let it = 0; it < iterations; it++) {
    for (const group of byColor)
      for (const i of group) {
        if (i >= n) {
          // a crate: 6 numbers, 3 to move and 3 to turn
          const b = i - n
          const B = crates[b]
          const Mh2 = B.M / (h * h)
          const A = Array.from({ length: 6 }, () => new Array(6).fill(0))
          for (let a = 0; a < 3; a++) {
            A[a][a] = Mh2
            for (let e = 0; e < 3; e++) A[3 + a][3 + e] = Iw[b][e][a] / (h * h)
          }
          const f = [
            ...scale(sub(B.c, yc[b]), -Mh2),
            ...scale(inertia(B, q0[b], turned(B.q, qTilde[b])), -1 / (h * h)),
          ]
          for (const [, c] of acts[i]) {
            // J: how C grows as this crate moves and turns
            let J
            if (c.kind === 'bp' || (c.kind === 'bb' && c.b === b))
              J = [...c.nrm, ...cross(c.arm, c.nrm)]
            else if (c.kind === 'bx') J = [...scale(c.nrm, -1), ...scale(cross(c.arm, c.nrm), -1)]
            else J = [...scale(c.nrm, -1), ...scale(cross(c.armO, c.nrm), -1)]
            const F = Math.min(c.K * contactC(c) + c.λ, 0)
            for (let a = 0; a < 6; a++) {
              f[a] -= J[a] * F
              for (let e = 0; e < 6; e++) A[a][e] += c.K * J[a] * J[e]
            }
          }
          const dx = solve6(A, f)
          B.c = add(B.c, dx.slice(0, 3))
          B.q = turn(B.q, dx.slice(3))
          continue
        }
        const mh2 = w.m[i] / (h * h)
        const H3 = [mh2, 0, 0, 0, mh2, 0, 0, 0, mh2]
        const f = scale(sub(x[i], y[i]), -mh2)
        for (const [kind, item, sign] of acts[i]) {
          if (kind === 'c') {
            const F = Math.min(item.K * contactC(item) + item.λ, 0)
            const nrm = scale(item.nrm, sign)
            for (let k = 0; k < 3; k++) f[k] -= nrm[k] * F
            stamp(H3, nrm, item.K)
          } else {
            const [a, b, rest, give] = w.springs[item]
            const d = sub(x[a], x[b])
            const far = len(d)
            if (far === 0) continue
            const nrm = scale(d, sign / far)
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
            stamp(H3, nrm, K, Math.abs(F) / far)
          }
        }
        const dx = solve3(H3, f)
        for (let k = 0; k < 3; k++) x[i][k] += dx[k]
      }
    // what each contact and edge has learned
    for (const c of found.values()) {
      const C = contactC(c)
      const F = Math.min(c.K * C + c.λ, 0)
      c.λ = F
      if (F < 0) c.K = Math.min(c.K + BETA * Math.abs(C), K_MAX)
    }
    if (particles)
      w.springs.forEach(([, , , give], k) => {
        if (give !== 0) return
        const e = w.edgeState[k]
        const C = edgeC(k)
        e.λ = e.K * C + e.λ
        e.K = Math.min(e.K + BETA * Math.abs(C), K_MAX)
      })
  }
  if (particles)
    for (let i = 0; i < n; i++) {
      w.prevV[i] = [...w.v[i]]
      if (w.fixed[i]) continue
      w.v[i] = scale(sub(x[i], start[i]), 1 / h)
      w.x[i] = x[i]
    }
  if (!predicted)
    crates.forEach((B, b) => {
      B.prevV = [...B.v]
      B.v = scale(sub(B.c, c0[b]), 1 / h)
      B.om = scale(turned(B.q, q0[b]), 1 / h)
    })
}

// ---- the ways --------------------------------------------------------------------------------------
/** AVBD on the crates and our substep on the particles, one after the other, at each substep. */
function staged(particlesFirst, alpha, oldFromStart = false) {
  const params = { ...TUNED, alpha }
  return (w) => {
    const levels = levelsOf(w)
    for (let s = 0; s < SUBSTEPS; s++) {
      if (!particlesFirst) {
        avbdSubstep(w, 3, false, params)
        oursSubstep(w, levels)
        continue
      }
      // everything moves on first, crates with their speed and gravity as the particles do in
      // our substep; then the particles push, crates included; then AVBD, crates against the
      // floor, the walls and each other; a crate's velocity is all it moved
      const before = w.crates.map((B) => ({ c: [...B.c], q: [...B.q] }))
      for (const B of w.crates) {
        if (B.fixed) continue
        B.v = add(B.v, scale(w.g, H))
        B.c = add(B.c, scale(B.v, H))
        B.q = turn(B.q, scale(B.om, H))
      }
      oursSubstep(w, levels, false)
      avbdSubstep(w, 3, false, params, true, oldFromStart ? before : null)
      w.crates.forEach((B, b) => {
        B.v = scale(sub(B.c, before[b].c), 1 / H)
        B.om = scale(turned(B.q, before[b].q), 1 / H)
      })
    }
  }
}
const allParticles = (w) => {
  const levels = levelsOf(w)
  for (let s = 0; s < SUBSTEPS; s++) oursSubstep(w, levels)
}

const WAYS = [
  {
    key: 'A',
    name: 'A, all AVBD',
    step(w) {
      for (let s = 0; s < SUBSTEPS; s++) avbdSubstep(w, 3, true)
    },
  },
  { key: 'B', name: 'B, AVBD on the crates, then our particles', step: staged(false, 0.95) },
  { key: 'B0', name: 'B0, the same, α = 0 for the crates', step: staged(false, 0) },
  { key: 'Br', name: 'Br, our particles, then AVBD on the crates', step: staged(true, 0.95) },
  { key: 'Br0', name: 'Br0, the same, α = 0 for the crates', step: staged(true, 0) },
  {
    key: 'Bra',
    name: 'Brα, as Br, the old overlap from the start of the substep',
    step: staged(true, 0.95, true),
  },
  { key: 'C', name: 'C, all particles', step: allParticles },
  { key: 'Cs', name: "Cs, all particles, pushed out of the crate's box", step: allParticles },
]

// ---- what we look at -------------------------------------------------------------------------------
/** A crate's pose, for either kind of crate: center, rotation, half sizes. */
function crateNow(w, k = 0) {
  const B = w.crates[k]
  if (B.mode === 'rigid') return { c: B.c, q: B.q, half: B.half }
  const c = [0, 0, 0]
  for (const i of B.ids) for (let a = 0; a < 3; a++) c[a] += w.x[i][a] / B.ids.length
  return { c, q: B.q, half: B.half }
}
const cornersOf = (s) =>
  CORNERS.map((k) =>
    add(
      s.c,
      rotate(
        s.q,
        k.map((c, a) => c * s.half[a]),
      ),
    ),
  )
const bottomOf = (s) => Math.min(...cornersOf(s).map((p) => p[1]))
const topOf = (s) => Math.max(...cornersOf(s).map((p) => p[1]))
const insideOf = (s, p) => {
  const l = rotate(conj(s.q), sub(p, s.c))
  return l.every((v, k) => Math.abs(v) < s.half[k])
}
/** The particles that are not a crate's. */
const othersOf = (w) => [...w.x.keys()].filter((i) => w.crateOf[i] < 0)

const mm = (m) => `${(m * 1000).toFixed(1)} mm`
const pc = (f) => `${(f * 100).toFixed(1)}%`
const worstStretchOf = (w) =>
  Math.max(
    0,
    ...w.springs
      .filter((s) => s[3] === 0)
      .map(([i, j, rest]) => (len(sub(w.x[i], w.x[j])) - rest) / rest),
  )

// ---- the scenes ------------------------------------------------------------------------------------
/**
 * Grains packed as oranges in a box: square layers of `wide` × `wide` at a diameter from each
 * other, and between them layers of (wide − 1) × (wide − 1) in the hollows of four, so that
 * nothing can roll even with no friction, held by walls on four sides. Returns the top of the pile.
 */
function packed(w, wide, layers, bottom) {
  const rise = Math.SQRT2 * w.r // a grain in a hollow of four sits this much higher
  for (let b = 0; b < layers; b++) {
    const k = b % 2 ? wide - 1 : wide
    for (let a = 0; a < k; a++)
      for (let c = 0; c < k; c++)
        addParticle(w, [
          (a - (k - 1) / 2) * 2 * w.r,
          bottom + w.r + b * rise,
          (c - (k - 1) / 2) * 2 * w.r,
        ])
  }
  const half = wide * w.r
  w.planes.push({ n: [1, 0, 0], d: -half }, { n: [-1, 0, 0], d: -half })
  w.planes.push({ n: [0, 0, 1], d: -half }, { n: [0, 0, -1], d: -half })
  return bottom + 2 * w.r + (layers - 1) * rise
}

/**
 * A crate of 1 m × 1 m, 40 cm high, 10 kg, on the floor between four walls; 41 grains packed in 2
 * layers, 5 × 5 and 4 × 4, fall on it from 40 cm.
 */
function sandOnCrate(way) {
  const w = world(0.1)
  w.planes.push(FLOOR)
  addCrate(w, way, [0, 0.2, 0], [0.49, 0.2, 0.49], 10)
  packed(w, 5, 2, 0.8)
  return {
    w,
    seconds: 2,
    watch(s, w) {
      s.deepest = Math.max(s.deepest ?? 0, -bottomOf(crateNow(w)))
    },
    report(s, w) {
      const top = topOf(crateNow(w))
      const on = othersOf(w).filter((i) => w.x[i][1] > top).length
      return `crate into the floor: ${mm(s.deepest)} at most, ${mm(Math.max(0, -bottomOf(crateNow(w))))} at the end; ${on} of 41 grains on it`
    },
  }
}

/**
 * 11 layers of grains packed between walls, 341 in all, their top at 1.614 m; a lid of 10 kg or
 * 1000 kg as wide as the box, 1 cm above them. With `height`, the lid is far above: the sand alone.
 */
function crateOnSand(mass, height) {
  return (way) => {
    const w = world(0.1)
    w.planes.push(FLOOR)
    const top = packed(w, 6, 11, 0)
    addCrate(w, way, [0, height ?? top + 0.11, 0], [0.59, 0.1, 0.59], mass)
    return {
      w,
      seconds: 4,
      watch(s, w) {
        s.deepest = Math.max(s.deepest ?? -1, top - bottomOf(crateNow(w)))
      },
      report(s, w) {
        const grains = othersOf(w)
        const moving = grains.filter((i) => len(w.v[i]) > 0.1).length
        const sandTop = Math.max(...grains.map((i) => w.x[i][1])) + w.r
        if (height)
          return `top of the sand ${mm(top - sandTop)} lower; ${moving} of ${grains.length} grains moving`
        return `crate below the top of the sand: ${mm(s.deepest)} at most, ${mm(top - bottomOf(crateNow(w)))} at the end; ${moving} of ${grains.length} grains moving`
      },
    }
  }
}

/**
 * 3 crates of 1 m × 1 m, 40 cm high, 10 kg each, stacked on the floor between four walls; 41 grains
 * packed in 2 layers fall on the top one from 40 cm. The stack should stay 1.2 m high.
 */
function stack(way) {
  const w = world(0.1)
  w.planes.push(FLOOR)
  for (let k = 0; k < 3; k++) addCrate(w, way, [0, 0.2 + 0.4 * k, 0], [0.49, 0.2, 0.49], 10)
  packed(w, 5, 2, 1.6)
  return {
    w,
    seconds: 2,
    watch(s, w) {
      s.lost = Math.max(s.lost ?? 0, 1.2 - topOf(crateNow(w, 2)))
    },
    report(s, w) {
      const top = topOf(crateNow(w, 2))
      const on = othersOf(w).filter((i) => w.x[i][1] > top).length
      return `stack lower by ${mm(s.lost)} at most, ${mm(1.2 - top)} at the end; ${on} of 41 grains on top`
    },
  }
}

/**
 * 3 crates, of 1 m, 80 cm and 60 cm across, 40 cm high, 10 kg each, stacked on the floor: in ways
 * C and Cs the particles of each lie between those of the one under it, half a diameter aside.
 * As boxes, the top should stay at 1.2 m.
 */
function pyramid(way) {
  const w = world(0.1)
  w.planes.push(FLOOR)
  ;[0.49, 0.39, 0.29].forEach((h, k) => {
    addCrate(w, way, [0, 0.2 + 0.4 * k, 0], [h, 0.2, h], 10)
  })
  return {
    w,
    seconds: 2,
    watch(s, w) {
      s.lost = Math.max(s.lost ?? 0, 1.2 - topOf(crateNow(w, 2)))
    },
    report(s, w) {
      const top = crateNow(w, 2)
      const aside = Math.hypot(top.c[0], top.c[2])
      return `top ${mm(s.lost)} lower than boxes at most, ${mm(1.2 - topOf(top))} at the end; top crate ${mm(aside)} aside`
    },
  }
}

/**
 * A crate of 60 cm across and 10 kg on a crate of 2 m × 1 m that never moves, on a slope of
 * `degrees`: gravity is turned instead, so that everything stays square to the axes. In ways C
 * and Cs the particles of the small crate lie half a diameter aside of those under them, along
 * the slope. With no friction, a crate slides ½ g sin θ t² in t seconds.
 */
function slide(degrees) {
  return (way) => {
    const w = world(0.1)
    const a = (degrees * Math.PI) / 180
    w.g = [G * Math.sin(a), -G * Math.cos(a), 0]
    w.planes.push(FLOOR)
    addCrate(w, way, [0, 0.2, 0], [1.0, 0.2, 0.5], 100, true)
    addCrate(w, way, [-0.4, 0.61, 0], [0.29, 0.2, 0.29], 10)
    const seconds = 0.8
    return {
      w,
      seconds,
      watch() {},
      report(_, w) {
        const slid = crateNow(w, 1).c[0] + 0.4
        const free = 0.5 * G * Math.sin(a) * seconds * seconds
        return `slid ${mm(slid)} of the ${mm(free)} it slides with no friction, in ${seconds} s`
      },
    }
  }
}

/**
 * The net of chapter 084, 20 × 20, held by its corners at 3.5 m; a crate of 100 kg falls on it off
 * center. With `aside`, the crate is moved by a radius both ways, so that in ways C and Cs its
 * particles do not lie over the knots of the net.
 */
function crateOnNet(aside = 0) {
  return (way) => crateOnNetScene(way, aside)
}
function crateOnNetScene(way, aside) {
  const w = world(0.1)
  w.planes.push(FLOOR)
  const side = 20
  addCloth(
    w,
    side,
    side,
    (a, b) => [(a - 9.5) * 0.2, 3.5, (b - 9.5) * 0.2],
    1,
    (a, b) => (a === 0 || a === side - 1) && (b === 0 || b === side - 1),
  )
  addCrate(w, way, [0.5 + aside, 4.2, 0.3 + aside], [0.3, 0.2, 0.3], 100)
  return {
    w,
    seconds: 5,
    watch(s, w) {
      const box = crateNow(w)
      const inside = othersOf(w).filter((i) => insideOf(box, w.x[i])).length
      s.most = Math.max(s.most ?? 0, inside)
    },
    report(s, w) {
      const box = crateNow(w)
      const net = othersOf(w)
      const inside = net.filter((i) => insideOf(box, w.x[i])).length
      const lowest = Math.min(...net.map((i) => w.x[i][1]))
      const through = box.c[1] < lowest - 0.1
      const tilt = (Math.acos(Math.min(1, Math.abs(rotate(box.q, [0, 1, 0])[1]))) * 180) / Math.PI
      return `net particles inside the crate: ${s.most} at most, ${inside} at the end; crate ${through ? 'through the net' : 'held'}, tilted ${tilt.toFixed(0)}°; worst stretch ${pc(worstStretchOf(w))}`
    },
  }
}

/** A crate of 80 × 80 cm, 60 cm high, 10 kg, on the floor; a cloth of 16 × 16 falls on it from 30 cm. */
function clothOnCrate(way) {
  const w = world(0.1)
  w.planes.push(FLOOR)
  addCrate(w, way, [0, 0.3, 0], [0.4, 0.3, 0.4], 10)
  addCloth(w, 16, 16, (a, b) => [(a - 7.5) * 0.2, 1.0, (b - 7.5) * 0.2], 1)
  return {
    w,
    seconds: 5,
    watch(s, w) {
      const box = crateNow(w)
      const inside = othersOf(w).filter((i) => insideOf(box, w.x[i])).length
      s.most = Math.max(s.most ?? 0, inside)
      s.deepest = Math.max(s.deepest ?? 0, -bottomOf(box))
    },
    report(s, w) {
      const box = crateNow(w)
      const inside = othersOf(w).filter((i) => insideOf(box, w.x[i])).length
      return `cloth particles inside the crate: ${s.most} at most, ${inside} at the end; crate into the floor ${mm(s.deepest)} at most; worst stretch ${pc(worstStretchOf(w))}`
    },
  }
}

/**
 * 2 crates of 1 m × 1 m, 40 cm high, 10 kg each, made 10 cm into each other, as a game may place
 * them by mistake: how fast and how high the top one is thrown out.
 */
function spawnedInside(way) {
  const w = world(0.1)
  w.planes.push(FLOOR)
  addCrate(w, way, [0, 0.2, 0], [0.49, 0.2, 0.49], 10)
  addCrate(w, way, [0, 0.5, 0], [0.49, 0.2, 0.49], 10)
  return {
    w,
    seconds: 2,
    watch(s, w) {
      const top = crateNow(w, 1)
      const y = top.c[1]
      if (s.y !== undefined) s.fastest = Math.max(s.fastest ?? 0, (y - s.y) * 60)
      s.y = y
      s.highest = Math.max(s.highest ?? -1, bottomOf(top) - topOf(crateNow(w, 0)))
    },
    report(s, w) {
      const inside = topOf(crateNow(w, 0)) - bottomOf(crateNow(w, 1))
      return `top crate out at up to ${s.fastest.toFixed(2)} m/s, ${mm(Math.max(0, s.highest))} above the other at most; ${mm(Math.max(0, inside))} inside at the end`
    },
  }
}

const SCENES = {
  'sand-on-crate': sandOnCrate,
  stack,
  pyramid,
  'slide-10': slide(10),
  'slide-20': slide(20),
  'sand-alone': crateOnSand(10, 100),
  'crate-on-sand-10': crateOnSand(10),
  'crate-on-sand-1000': crateOnSand(1000),
  'crate-on-net': crateOnNet(),
  'crate-on-net-aside': crateOnNet(0.1),
  'cloth-on-crate': clothOnCrate,
  'spawned-inside': spawnedInside,
}

// ---- run -----------------------------------------------------------------------------------------
const asked = process.argv.slice(2)
const names = asked.filter((a) => SCENES[a])
const keys = asked.filter((a) => WAYS.some((way) => way.key === a))
const rows = []
for (const name of names.length ? names : Object.keys(SCENES)) {
  for (const way of WAYS) {
    if (keys.length && !keys.includes(way.key)) continue
    const scene = SCENES[name](way.key)
    const { w } = scene
    const seen = {}
    const began = performance.now()
    for (let step = 0; step < 60 * scene.seconds; step++) {
      way.step(w)
      scene.watch(seen, w)
      if (process.env.TRACE && step % 15 === 0) {
        const boxes = w.crates.map((_, k) => {
          const box = crateNow(w, k)
          const tilt =
            (Math.acos(Math.min(1, Math.abs(rotate(box.q, [0, 1, 0])[1]))) * 180) / Math.PI
          return `bottom ${bottomOf(box).toFixed(3)} top ${topOf(box).toFixed(3)} tilt ${tilt.toFixed(1)}°`
        })
        const fast = Math.max(0, ...othersOf(w).map((i) => len(w.v[i])))
        console.error(
          `  ${(step / 60).toFixed(2)} s: ${boxes.join(' | ')}; fastest particle ${fast.toFixed(2)} m/s`,
        )
      }
    }
    const ms = (performance.now() - began) / (60 * scene.seconds)
    const colors = w.colors ? `, ${w.colors} colors` : ''
    rows.push(`| ${name} | ${way.name} | ${scene.report(seen, w)}${colors} | ${ms.toFixed(1)} |`)
    console.error(`${name}, ${way.name}: done`)
  }
}
console.log('| Scene | Way | After the run | CPU ms a step |')
console.log('| --- | --- | --- | --- |')
for (const row of rows) console.log(row)
