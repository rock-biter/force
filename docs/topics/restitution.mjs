// How to give bodies a bounce: three ways, on the CPU, on the same scenes, one table each.
// Run with: node docs/topics/restitution.mjs [names of scenes], a few seconds.
//
// The solver is a small copy of src/shaders/bodies.wgsl: AVBD (Augmented Vertex Block Descent),
// 3 substeps of 1/180 s, each solving every body 3 times, a body at a time (on the GPU, a color
// at a time). A contact is three rules, one along its normal and two across; it remembers its
// force and its stiffness (times α γ and γ at each substep, α 0.99, γ 0.999, β 1 000 000), begins
// as stiff as mass ÷ substep² (decision 058), is found from 10 cm away, and forgets its force
// when its points part (decision 061). Balls and boxes, against planes and each other. Numbers
// here are 64-bit; the GPU counts in 32.
//
// The ways:
//
//   none      today: no bounce.
//   row       the rule along the normal asks for more than "do not overlap": in the substep where
//             two points would meet, faster than a threshold, it asks that they end the substep
//             e × that speed × h apart from where they began. No new pass. It is the candidate of
//             three-avbd's docs/RESTITUTION_DESIGN.md (section 3.1), which measured it in 2D.
//   velocity  a pass after the substep's speeds are known, as Müller and others do for rigid
//             bodies in XPBD (2020, section 3.6, equation 34): each contact that pushed in this
//             substep, and whose points were meeting faster than the threshold when it began,
//             sets their speed along the normal to e × that, with a kick to the two bodies, equal
//             and opposite. A contact at a time, in turn, each from what the one before left.
//   average   the same kicks, but all worked out from the speeds as the substep left them, and
//             then given: a body takes the average of the kicks of its contacts. On a GPU, two
//             launches and no colors.
//   sum       as average, but a body takes the sum.
//   rows      as sum, but a kick is first made smaller by how much the other contacts of its two
//             bodies, kicking as hard, would move its own points: 4 corners of a box that lands
//             flat, or two contacts at the same point, then give together what one alone would.
//   before    as rows, but a body that bounces first goes back to the speed it had when the
//             substep began, with what gravity adds in a substep: the kick is then all of the
//             hit, from meeting to parting, and what the substep's own solve made of the hit is
//             left out of its speed. Where the body is stays as the solve left it.
//   single    as before, but with its friction worked out in the same go as the kicks along the
//             normal, from the speeds before any kick and what the contact's own kick does: what
//             a GPU can do in one launch over the bodies.
//   engine    as single, with the rule the engine has had since chapter 136 for which contacts
//             bounce: those that would part faster than the threshold, e × the speed of meeting,
//             and not those that only meet faster than it. Found on the GPU: with the first rule
//             a heap of 4096 crates never came to rest, even with a bounce of almost nothing.
//
// In all but row a contact that bounces forgets the force it remembers, and the speed of
// meeting is the one the two points would truly hit with: the speed when the substep began, and
// what gravity adds over the gap still between them. KEEP=1 and START=1 take each back.
//
// e is the restitution: the share of the speed of meeting that comes back. A ball dropped from
// a height h on a floor comes back to e² × h.

const G = 9.81
const STEP = 1 / 60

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
  const l = Math.hypot(...q)
  return q.map((c) => c / l)
}
const rotate = (q, v) => {
  const u = [q[0], q[1], q[2]]
  const t = scale(cross(u, v), 2)
  return add(add(v, scale(t, q[3])), cross(u, t))
}
const fromRotvec = (t) => {
  const angle = len(t)
  if (angle < 1e-12) return qnorm([t[0] / 2, t[1] / 2, t[2] / 2, 1])
  const s = Math.sin(angle / 2) / angle
  return [t[0] * s, t[1] * s, t[2] * s, Math.cos(angle / 2)]
}
const toRotvec = (q) => {
  const p = q[3] < 0 ? q.map((c) => -c) : q
  const s = Math.hypot(p[0], p[1], p[2])
  if (s < 1e-12) return [2 * p[0], 2 * p[1], 2 * p[2]]
  const angle = 2 * Math.atan2(s, p[3])
  return [(p[0] / s) * angle, (p[1] / s) * angle, (p[2] / s) * angle]
}
const turnBy = (q, t) => qnorm(qmul(fromRotvec(t), q))
const turned = (q, q0) => toRotvec(qmul(q, conj(q0)))
const directions = (n) => {
  const other = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const across = scale(cross(n, other), 1 / len(cross(n, other)))
  return [n, across, cross(n, across)]
}

// ---- a world -------------------------------------------------------------------------------------
const ALPHA = 0.99
const GAMMA = 0.999
const BETA = 1e6
const K_MIN = 1
const K_MAX = 1e10
const TOUCHING = 0.001
const SHARE = 0.2
const LET_GO = 0.0002
const MARGIN = 0.1
const STUCK = 0.00001

/**
 * Bodies, planes { n, d } (a point p is outside where n · p ≥ d), and how the bounce is made:
 * `way`, the threshold in m/s under which nothing bounces, and how many times the velocity pass
 * goes over the contacts.
 */
function world({
  way = 'none',
  threshold = null,
  passes = 1,
  gravity = G,
  substeps = 3,
  keep = !!process.env.KEEP,
  fromStart = !!process.env.START,
} = {}) {
  const h = STEP / substeps
  // `engine` is `single` with the engine's rule for what bounces
  const engine = way === 'engine'
  if (engine) way = 'single'
  return {
    engine,
    bodies: [],
    planes: [{ n: [0, 1, 0], d: 0 }],
    memory: new Map(),
    way,
    // Müller and others: twice the speed gravity adds in a substep
    threshold: threshold ?? 2 * G * h,
    passes,
    keep,
    fromStart,
    gravity,
    substeps,
    iterations: 3,
    h,
    fired: 0,
  }
}
function ball(w, c, r, { M = 1, v = [0, 0, 0], e = 0, mu = 0.5 } = {}) {
  const I = 0.4 * M * r * r
  w.bodies.push({
    ball: true,
    c: [...c],
    q: [0, 0, 0, 1],
    v: [...v],
    w: [0, 0, 0],
    r,
    M,
    I: [I, I, I],
    e,
    mu,
    fall: 0,
  })
  return w.bodies.length - 1
}
function box(w, c, half, { M = 1, v = [0, 0, 0], q = [0, 0, 0, 1], e = 0, mu = 0.5 } = {}) {
  const I = [1, 2, 0].map((a, k) => (M / 3) * (half[a] ** 2 + half[(k + 2) % 3] ** 2))
  w.bodies.push({
    ball: false,
    c: [...c],
    q: qnorm(q),
    v: [...v],
    w: [0, 0, 0],
    half,
    M,
    I,
    e,
    mu,
    fall: 0,
  })
  return w.bodies.length - 1
}
const inverseInertia = (B, q, v) =>
  rotate(
    q,
    rotate(conj(q), v).map((c, k) => c / B.I[k]),
  )
/** How easily a body gives at a point `arm` from its center, pushed along n; 0 for what never moves. */
const lightness = (B, q, arm, n) => {
  if (!B || B.M === 0) return 0
  const rn = cross(arm, n)
  return 1 / B.M + dot(rn, inverseInertia(B, q, rn))
}
const CORNERS = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => [a, b, c])))
const cornerLocal = (B, k) => CORNERS[k].map((s, a) => s * B.half[a])

// ---- finding contacts, once a step --------------------------------------------------------------
/** Two boxes: the face axis of least overlap, then the corners of each over the other's face. */
function boxPair(A, B) {
  const d = sub(A.c, B.c)
  const axesA = AXES.map((e) => rotate(A.q, e))
  const axesB = AXES.map((e) => rotate(B.q, e))
  const extent = (axes, half, n) => axes.reduce((s, a, k) => s + Math.abs(dot(a, n)) * half[k], 0)
  let best = null
  for (const a of [...axesB, ...axesA]) {
    const n = dot(a, d) < 0 ? scale(a, -1) : a
    const sep = dot(n, d) - extent(axesA, A.half, n) - extent(axesB, B.half, n)
    if (!best || sep > best.sep) best = { n, sep }
  }
  if (best.sep > MARGIN) return []
  const n = best.n
  const over = (X, p) => {
    const l = rotate(conj(X.q), sub(p, X.c))
    const along = rotate(conj(X.q), n).map(Math.abs)
    const skip = along.indexOf(Math.max(...along))
    return l.every((v, k) => k === skip || Math.abs(v) <= X.half[k] + 0.001)
  }
  const list = []
  const faceB = dot(n, B.c) + extent(axesB, B.half, n)
  const faceA = dot(n, A.c) - extent(axesA, A.half, n)
  for (let k = 0; k < 8; k++) {
    const p = add(A.c, rotate(A.q, cornerLocal(A, k)))
    const gap = dot(n, p) - faceB
    if (gap < MARGIN && over(B, p))
      list.push({
        key: `a${k}`,
        n,
        localA: cornerLocal(A, k),
        localB: rotate(conj(B.q), sub(sub(p, scale(n, gap)), B.c)),
      })
    const pB = add(B.c, rotate(B.q, cornerLocal(B, k)))
    const gapB = faceA - dot(n, pB)
    if (gapB < MARGIN && over(A, pB))
      list.push({
        key: `b${k}`,
        n,
        localA: rotate(conj(A.q), sub(add(pB, scale(n, gapB)), A.c)),
        localB: cornerLocal(B, k),
      })
  }
  return list
}

function find(w) {
  const found = []
  const { bodies } = w
  bodies.forEach((A, a) => {
    if (A.M === 0) return
    w.planes.forEach((plane, p) => {
      if (A.ball) {
        const gap = dot(plane.n, A.c) - plane.d - A.r
        if (gap < MARGIN)
          found.push({
            key: `${a}|p${p}`,
            a,
            b: -1,
            n: plane.n,
            localA: [0, 0, 0],
            localB: sub(A.c, scale(plane.n, gap + A.r)),
          })
      } else
        for (let k = 0; k < 8; k++) {
          const at = add(A.c, rotate(A.q, cornerLocal(A, k)))
          const gap = dot(plane.n, at) - plane.d
          if (gap < MARGIN)
            found.push({
              key: `${a}|p${p}|${k}`,
              a,
              b: -1,
              n: plane.n,
              localA: cornerLocal(A, k),
              localB: sub(at, scale(plane.n, gap)),
            })
        }
    })
  })
  for (let a = 0; a < bodies.length; a++)
    for (let b = a + 1; b < bodies.length; b++) {
      const A = bodies[a]
      const B = bodies[b]
      if (A.M === 0 && B.M === 0) continue
      if (A.ball && B.ball) {
        const d = sub(A.c, B.c)
        if (len(d) - A.r - B.r < MARGIN)
          found.push({
            key: `${a}|${b}`,
            a,
            b,
            n: scale(d, 1 / len(d)),
            localA: [0, 0, 0],
            localB: [0, 0, 0],
          })
      } else if (!A.ball && !B.ball)
        for (const c of boxPair(A, B)) found.push({ ...c, key: `${a}|${b}|${c.key}`, a, b })
    }
  const memory = new Map()
  for (const c of found) {
    const old = w.memory.get(c.key)
    const A = bodies[c.a]
    const B = c.b < 0 ? null : bodies[c.b]
    const lighter = !B || B.M === 0 ? A.M : A.M === 0 ? B.M : Math.min(A.M, B.M)
    const k = Math.max(K_MIN, lighter / (w.h * w.h))
    const state = old ?? {
      force: [0, 0, 0],
      stiffness: [k, k, k],
      held: false,
    }
    // a contact that holds keeps the two points that stuck together
    if (old?.held) Object.assign(c, { localA: old.localA, localB: old.localB })
    memory.set(
      c.key,
      Object.assign(state, c, {
        along: directions(c.n),
        e: Math.max(A.e, B ? B.e : 0),
        mu: Math.sqrt(A.mu * (B ? B.mu : A.mu)),
      }),
    )
  }
  w.memory = memory
  w.contacts = [...memory.values()]
}

// ---- a substep -----------------------------------------------------------------------------------
const armOf = (B, q, local, toOther) =>
  B?.ball ? scale(toOther, B.r) : B ? rotate(q, local) : local

function contactForce(c, wrong) {
  const force = [0, 1, 2].map((k) => c.stiffness[k] * wrong[k] + c.force[k])
  force[0] = Math.min(force[0], 0)
  const most = Math.abs(force[0]) * c.mu
  const across = Math.hypot(force[1], force[2])
  if (across > most && across > 0) {
    force[1] *= most / across
    force[2] *= most / across
  }
  return { force, holds: across <= most }
}

function substep(w) {
  const { bodies, contacts, h } = w
  const h2 = h * h
  const down = [0, -1, 0]
  const gravity = scale(down, w.gravity)
  // begin
  const before = bodies.map((B) => ({ v: [...B.v], w: [...B.w] }))
  const start = bodies.map((B) => ({ c: [...B.c], q: [...B.q] }))
  for (const [i, B] of bodies.entries()) {
    if (B.M === 0) continue
    const S = start[i]
    S.alone = add(add(B.c, scale(B.v, h)), scale(gravity, h2))
    S.turnAlone = turnBy(B.q, scale(B.w, h))
    const fell =
      w.gravity > 0 ? Math.min(Math.max((dot(B.v, down) + B.fall) / h / w.gravity, 0), 1) : 0
    B.c = add(add(B.c, scale(B.v, h)), scale(gravity, fell * h2))
    B.q = S.turnAlone
  }
  const pose = (j) => (j < 0 ? null : start[j])
  const arms = (c) => {
    const A = bodies[c.a]
    const B = c.b < 0 ? null : bodies[c.b]
    return [armOf(A, start[c.a].q, c.localA, scale(c.n, -1)), armOf(B, pose(c.b)?.q, c.localB, c.n)]
  }
  const pointSpeed = (B, arm) => (B && B.M > 0 ? add(B.v, cross(B.w, arm)) : [0, 0, 0])
  // prepare
  for (const c of contacts) {
    const [armA, armB] = arms(c)
    c.armA = armA
    c.armB = armB
    c.force = scale(c.force, ALPHA * GAMMA)
    c.stiffness = c.stiffness.map((k) => Math.min(Math.max(k * GAMMA, K_MIN), K_MAX))
    const apart = sub(add(start[c.a].c, armA), c.b < 0 ? armB : add(start[c.b].c, armB))
    const wrong = c.along.map((d) => dot(apart, d))
    c.goal = [
      wrong[0] - ALPHA * Math.min(wrong[0], 0),
      wrong[1] * (1 - ALPHA),
      wrong[2] * (1 - ALPHA),
    ]
    // how fast the two points are meeting as the substep begins: negative, they near each other
    c.meeting = dot(
      c.n,
      sub(pointSpeed(bodies[c.a], armA), pointSpeed(c.b < 0 ? null : bodies[c.b], armB)),
    )
    const raw = c.meeting
    // and what gravity adds before they touch: v² + 2 a × gap, a how fast gravity brings them together
    const pulled = (X) => (X && X.M > 0 ? gravity : [0, 0, 0])
    const nearing = -dot(c.n, sub(pulled(bodies[c.a]), pulled(c.b < 0 ? null : bodies[c.b])))
    if (w.way !== 'row' && !w.fromStart && c.meeting < 0 && wrong[0] > 0)
      c.meeting = -Math.sqrt(Math.max(c.meeting ** 2 + 2 * nearing * wrong[0], 0))
    c.pushed = false
    c.armed = c.e > 0 && c.meeting < -w.threshold
    // `engine`: as the engine does since chapter 136. A contact bounces only if the speed it would
    // part with is over the threshold, and if it was meeting at a quarter of it before what
    // gravity adds over the gap.
    if (w.engine) c.armed = c.e * -c.meeting > w.threshold && raw < -0.25 * w.threshold
    if (w.way === 'row' && c.armed && wrong[0] + c.meeting * h < 0) {
      c.goal[0] = Math.min(c.goal[0], c.e * c.meeting * h)
      w.fired++
    }
  }
  const movedOf = (j) => (j < 0 ? [0, 0, 0] : sub(bodies[j].c, start[j].c))
  const turnedOf = (j) => (j < 0 ? [0, 0, 0] : turned(bodies[j].q, start[j].q))
  const wrongBy = (c) => {
    const apart = sub(
      add(movedOf(c.a), cross(turnedOf(c.a), c.armA)),
      add(movedOf(c.b), cross(turnedOf(c.b), c.armB)),
    )
    return c.goal.map((g, k) => g + dot(apart, c.along[k]))
  }
  const of = bodies.map(() => [])
  for (const c of contacts) {
    of[c.a].push(c)
    if (c.b >= 0) of[c.b].push(c)
  }
  for (let round = 0; round < w.iterations; round++) {
    for (const [i, B] of bodies.entries()) {
      if (B.M === 0) continue
      const S = start[i]
      const H = Array.from({ length: 6 }, () => new Array(6).fill(0))
      const rhs = new Array(6).fill(0)
      const axes = AXES.map((e) => rotate(S.q, e))
      for (let a = 0; a < 3; a++) {
        H[a][a] = B.M / h2
        for (let b = 0; b < 3; b++)
          for (let k = 0; k < 3; k++) H[3 + a][3 + b] += (axes[k][a] * B.I[k] * axes[k][b]) / h2
      }
      const pull = scale(sub(B.c, S.alone), -B.M / h2)
      const off = turned(B.q, S.turnAlone)
      for (let a = 0; a < 3; a++) {
        rhs[a] = pull[a]
        for (let b = 0; b < 3; b++) rhs[3 + a] -= H[3 + a][3 + b] * off[b]
      }
      for (const c of of[i]) {
        const side = c.a === i ? 1 : -1
        const arm = c.a === i ? c.armA : c.armB
        const { force } = contactForce(c, wrongBy(c))
        for (let k = 0; k < 3; k++) {
          const J = [...scale(c.along[k], side), ...cross(arm, scale(c.along[k], side))]
          for (let a = 0; a < 6; a++) {
            rhs[a] -= J[a] * force[k]
            for (let b = 0; b < 6; b++) H[a][b] += c.stiffness[k] * J[a] * J[b]
          }
        }
      }
      const x = solve6(H, rhs)
      B.c = add(B.c, x.slice(0, 3))
      B.q = turnBy(B.q, x.slice(3))
    }
    // learn
    for (const c of contacts) {
      const wrong = wrongBy(c)
      const { force, holds } = contactForce(c, wrong)
      if (force[0] < 0) c.stiffness[0] = Math.min(c.stiffness[0] + BETA * Math.abs(wrong[0]), K_MAX)
      if (holds)
        for (const k of [1, 2])
          c.stiffness[k] = Math.min(c.stiffness[k] + BETA * Math.abs(wrong[k]), K_MAX)
      c.force = force
      c.pushed = force[0] < 0
      c.held = holds && force[0] < 0 && Math.hypot(wrong[1], wrong[2]) < STUCK
    }
  }
  // finish
  const moved = bodies.map((_, i) => movedOf(i))
  const turnedBy = bodies.map((_, i) => turnedOf(i))
  for (const [i, B] of bodies.entries()) {
    if (B.M === 0) continue
    B.fall = -dot(B.v, down)
    B.v = scale(moved[i], 1 / h)
    B.w = scale(turnedBy[i], 1 / h)
  }
  for (const c of contacts) {
    if (c.goal[0] > TOUCHING || c.force[0] === 0) continue
    const gained = sub(
      add(moved[c.a], cross(turnedBy[c.a], c.armA)),
      c.b < 0 ? [0, 0, 0] : add(moved[c.b], cross(turnedBy[c.b], c.armB)),
    )
    const parted = dot(c.n, gained)
    if (parted > 0) {
      const reach = Math.max((-c.force[0] / c.stiffness[0]) * SHARE, LET_GO)
      c.force = scale(c.force, Math.max(1 - parted / reach, 0))
    }
  }
  if (w.way !== 'none' && w.way !== 'row') bounce(w, start, before)
}

/** The velocity pass: contacts that pushed, and were meeting fast enough, give the speed back. */
function bounce(w, start, before) {
  const { bodies } = w
  const live = w.contacts.filter((c) => c.armed && c.pushed)
  if (live.length === 0) return
  w.fired += live.length
  // from before: a body that bounces starts again from the speed it had when the substep began,
  // and what gravity adds to it; the substep's own answer to the hit is left out
  if (w.way === 'before' || w.way === 'single') {
    const hit = new Set(live.flatMap((c) => [c.a, c.b]))
    for (const j of hit) {
      if (j < 0 || bodies[j].M === 0) continue
      bodies[j].v = add(before[j].v, [0, -w.gravity * w.h, 0])
      bodies[j].w = [...before[j].w]
    }
  }
  const kick = (j, arm, impulse) => {
    if (j < 0 || bodies[j].M === 0) return
    const B = bodies[j]
    B.v = add(B.v, scale(impulse, 1 / B.M))
    B.w = add(B.w, inverseInertia(B, start[j].q, cross(arm, impulse)))
  }
  const ask = (c) => {
    const A = bodies[c.a]
    const B = c.b < 0 ? null : bodies[c.b]
    const speed = (X, arm) => (X && X.M > 0 ? add(X.v, cross(X.w, arm)) : [0, 0, 0])
    const now = dot(c.n, sub(speed(A, c.armA), speed(B, c.armB)))
    const give =
      lightness(A, start[c.a].q, c.armA, c.n) +
      lightness(B, c.b < 0 ? null : start[c.b].q, c.armB, c.n)
    return (-c.e * c.meeting - now) / give
  }
  /** How much a kick of 1 at contact d moves the points of contact c apart, through the bodies they share. */
  const coupling = (c, d) => {
    let sum = 0
    for (const [j, armC, sideC] of [
      [c.a, c.armA, 1],
      [c.b, c.armB, -1],
    ])
      for (const [k, armD, sideD] of [
        [d.a, d.armA, 1],
        [d.b, d.armB, -1],
      ]) {
        if (j !== k || j < 0 || bodies[j].M === 0) continue
        const B = bodies[j]
        sum +=
          sideC *
          sideD *
          (dot(c.n, d.n) / B.M +
            dot(cross(armC, c.n), inverseInertia(B, start[j].q, cross(armD, d.n))))
      }
    return sum
  }
  for (let pass = 0; pass < w.passes; pass++) {
    if (w.way === 'velocity')
      for (const c of live) {
        const p = ask(c)
        kick(c.a, c.armA, scale(c.n, p))
        kick(c.b, c.armB, scale(c.n, -p))
      }
    else {
      const count = bodies.map(() => 0)
      for (const c of live) {
        count[c.a]++
        if (c.b >= 0) count[c.b]++
      }
      const asked = live.map((c) => {
        if (w.way !== 'rows' && w.way !== 'before' && w.way !== 'single') return ask(c)
        const alone = coupling(c, c)
        const all = live.reduce((sum, d) => sum + coupling(c, d), 0)
        c.less = alone / Math.max(all, alone)
        return ask(c) * c.less
      })
      // `single`: friction worked out in the same go, from the speeds before any kick and what
      // the contact's own kick does to its two points; the kicks of the others are not counted.
      const rubs =
        w.way === 'single'
          ? live.map((c, k) => {
              const after = (j, arm, impulse) => {
                if (j < 0 || bodies[j].M === 0) return [0, 0, 0]
                const B = bodies[j]
                const spin = add(B.w, inverseInertia(B, start[j].q, cross(arm, impulse)))
                return add(add(B.v, scale(impulse, 1 / B.M)), cross(spin, arm))
              }
              const own = scale(c.n, asked[k])
              const apart = sub(after(c.a, c.armA, own), after(c.b, c.armB, scale(own, -1)))
              const across = sub(apart, scale(c.n, dot(apart, c.n)))
              const fast = len(across)
              if (fast < 1e-9 || c.mu === 0) return null
              const t = scale(across, 1 / fast)
              const give =
                lightness(bodies[c.a], start[c.a].q, c.armA, t) +
                lightness(c.b < 0 ? null : bodies[c.b], c.b < 0 ? null : start[c.b].q, c.armB, t)
              return scale(t, -Math.min((fast / give) * c.less, c.mu * Math.max(asked[k], 0)))
            })
          : null
      live.forEach((c, k) => {
        if (rubs?.[k]) {
          kick(c.a, c.armA, rubs[k])
          kick(c.b, c.armB, scale(rubs[k], -1))
        }
        c.given = (pass === 0 ? 0 : c.given) + asked[k]
        const share = (j) => (w.way === 'average' ? 1 / count[j] : 1)
        kick(c.a, c.armA, scale(c.n, asked[k] * share(c.a)))
        if (c.b >= 0) kick(c.b, c.armB, scale(c.n, -asked[k] * share(c.b)))
      })
    }
  }
  // Friction in the hit, for `before`, whose bodies lost what the solve's friction did: a kick
  // across the normal that stops the slide of the two points, of at most µ times the kick along it.
  if (w.way === 'before' && !process.env.SMOOTH) {
    const slides = live.map((c) => {
      const speed = (j, arm) =>
        j >= 0 && bodies[j].M > 0 ? add(bodies[j].v, cross(bodies[j].w, arm)) : [0, 0, 0]
      const apart = sub(speed(c.a, c.armA), speed(c.b, c.armB))
      const across = sub(apart, scale(c.n, dot(apart, c.n)))
      const fast = len(across)
      if (fast < 1e-9 || c.mu === 0) return null
      const t = scale(across, 1 / fast)
      const give =
        lightness(bodies[c.a], start[c.a].q, c.armA, t) +
        lightness(c.b < 0 ? null : bodies[c.b], c.b < 0 ? null : start[c.b].q, c.armB, t)
      return scale(t, -Math.min((fast / give) * c.less, c.mu * Math.max(c.given, 0)))
    })
    live.forEach((c, k) => {
      if (!slides[k]) return
      kick(c.a, c.armA, slides[k])
      kick(c.b, c.armB, scale(slides[k], -1))
    })
  }
  if (!w.keep) for (const c of live) c.force = [0, 0, 0]
}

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

/** A step; `each` is called after every substep. */
function step(w, each = () => {}) {
  find(w)
  for (let s = 0; s < w.substeps; s++) {
    substep(w)
    each()
  }
}

// ---- what we measure -----------------------------------------------------------------------------
const energy = (w) =>
  w.bodies.reduce((sum, B) => {
    if (B.M === 0) return sum
    const spin = rotate(conj(B.q), B.w)
    return (
      sum +
      0.5 * B.M * dot(B.v, B.v) +
      0.5 * spin.reduce((s, c, k) => s + c * c * B.I[k], 0) +
      B.M * w.gravity * B.c[1]
    )
  }, 0)

/** Runs for `seconds` and returns the tops of body i's bounces: the height of its center above where it rests. */
function apexes(w, i, seconds, rest) {
  const B = w.bodies[i]
  const tops = []
  let rising = false
  let last = B.c[1]
  for (let s = 0; s < seconds / STEP; s++)
    step(w, () => {
      if (B.c[1] < last && rising) tops.push(last - rest)
      rising = B.c[1] > last
      last = B.c[1]
    })
  return tops
}

const pc = (f) => `${f >= 0 ? '+' : ''}${(f * 100).toFixed(1)}%`
const WAYS = [
  ['row', {}],
  ['velocity', {}],
  ['velocity ×4', { way: 'velocity', passes: 4 }],
  ['average', {}],
  ['sum', {}],
  ['rows', {}],
  ['rows ×2', { way: 'rows', passes: 2 }],
  ['before', {}],
  ['before ×2', { way: 'before', passes: 2 }],
  ['single', {}],
  ['engine', {}],
]
const BEFORE = WAYS.find(([name]) => name === 'before')
const MAIN = [WAYS[0], WAYS[1], BEFORE] // row, velocity, before
const make = (name, options, more = {}) => world({ way: name.split(' ')[0], ...options, ...more })
const table = (title, head, rows) => {
  console.log(`\n${title}\n| ${head.join(' | ')} |\n|${head.map(() => ' --- ').join('|')}|`)
  for (const row of rows) console.log(`| ${row.join(' | ')} |`)
}

// ---- the scenes ----------------------------------------------------------------------------------
const SCENES = {
  /** A ball of 10 cm let go with its lowest point `height` above the floor: its first top against e² × height. */
  drop() {
    const rows = []
    for (const height of [1, 3])
      for (const e of [0.2, 0.5, 0.8, 1]) {
        const row = [`${height} m`, e, `${(e * e * height).toFixed(3)} m`]
        for (const [name, options] of MAIN) {
          const w = make(name, options)
          ball(w, [0, height + 0.1, 0], 0.1, { e })
          const tops = apexes(w, 0, 12, 0.1)
          const first = tops.find((t) => t > 0.002) ?? 0
          row.push(`${first.toFixed(3)} m (${pc(first / (e * e * height) - 1)})`)
        }
        rows.push(row)
      }
    table(
      'A ball dropped on the floor: the top of its first bounce',
      ['from', 'e', 'e² × h', 'row', 'velocity', 'before'],
      rows,
    )
  },

  /** The same ball, e = 1 and e = 0.8: its fifth and tenth tops, and for how long it bounces. */
  decay() {
    const rows = []
    for (const e of [0.8, 1])
      for (const [name, options] of MAIN) {
        const w = make(name, options)
        ball(w, [0, 1.1, 0], 0.1, { e })
        const tops = apexes(w, 0, 20, 0.1).filter((t) => t > 0.0005)
        const ideal = (k) => e ** (2 * k)
        rows.push([
          e,
          name,
          tops.length,
          `${tops[4]?.toFixed(3)} m (${ideal(5).toFixed(3)})`,
          `${tops[9]?.toFixed(3) ?? '-'} m (${ideal(10).toFixed(3)})`,
          Math.max(...tops).toFixed(3),
        ])
      }
    table(
      'A ball dropped from 1 m, for 20 s: its later tops (and what they should be)',
      ['e', 'way', 'bounces', 'fifth top', 'tenth top', 'highest top'],
      rows,
    )
  },

  /** A box of 40 cm dropped flat from 1 m, e = 0.5: top, and how much it turns. Then on a corner: energy. */
  box() {
    const rows = []
    for (const [name, options] of WAYS) {
      const w = make(name, options)
      box(w, [0, 1.2, 0], [0.2, 0.2, 0.2], { e: 0.5 })
      let spin = 0
      const B = w.bodies[0]
      const tops = []
      let rising = false
      let last = B.c[1]
      for (let s = 0; s < 3 / STEP; s++)
        step(w, () => {
          if (B.c[1] < last && rising) tops.push(last - 0.2)
          rising = B.c[1] > last
          last = B.c[1]
          spin = Math.max(spin, len(B.w))
        })
      const first = tops.find((t) => t > 0.002) ?? 0
      // on a corner: turned 30° about z and 20° about x, let go at 1 m
      const t = make(name, options)
      const q = qmul(fromRotvec([0.35, 0, 0]), fromRotvec([0, 0, 0.52]))
      box(t, [0, 1.35, 0], [0.2, 0.2, 0.2], { e: 0.5, q, mu: 0.5 })
      let most = energy(t)
      const before = most
      for (let s = 0; s < 4 / STEP; s++)
        step(t, () => {
          const now = energy(t)
          most = Math.max(most, now)
        })
      rows.push([
        name,
        `${first.toFixed(3)} m (${pc(first / 0.25 - 1)})`,
        `${spin.toFixed(2)} rad/s`,
        pc(most / before - 1),
      ])
    }
    table(
      'A box of 40 cm, e = 0.5. Flat from 1 m: top (0.25 m asked) and most spin (0 asked). On a corner, for 4 s: the most energy it ever has, against the start',
      ['way', 'flat: first top', 'flat: most spin', 'corner: most energy'],
      rows,
    )
  },

  /** Things at rest with e = 0.8: a ball, a box, a tower of 5 boxes. How fast they still move, how often a bounce fires. */
  rest() {
    const rows = []
    for (const [name, options] of [['none', {}], ...WAYS]) {
      const row = [name]
      for (const scene of ['ball', 'box', 'tower', 'landed']) {
        const w = make(name, options)
        if (scene === 'ball') ball(w, [0, 0.1, 0], 0.1, { e: 0.8 })
        if (scene === 'box') box(w, [0, 0.2, 0], [0.2, 0.2, 0.2], { e: 0.8 })
        if (scene === 'tower')
          for (let k = 0; k < 5; k++) box(w, [0, 0.2 + 0.4 * k, 0], [0.2, 0.2, 0.2], { e: 0.8 })
        // a tower built 1 cm apart, which lands on itself (chapter 091)
        if (scene === 'landed')
          for (let k = 0; k < 5; k++) box(w, [0, 0.21 + 0.41 * k, 0], [0.2, 0.2, 0.2], { e: 0.8 })
        let fastest = 0
        let highest = 0
        const top = w.bodies.at(-1)
        const rest = top.c[1] - (scene === 'landed' ? 0.05 : 0)
        for (let s = 0; s < 6 / STEP; s++)
          step(w, () => {
            if (s > 2 / STEP) fastest = Math.max(fastest, ...w.bodies.map((B) => len(B.v)))
            highest = Math.max(highest, top.c[1] - rest)
          })
        row.push(
          `${(fastest * 1000).toFixed(2)} mm/s, ${(highest * 1000).toFixed(1)} mm, ${w.fired}`,
        )
      }
      rows.push(row)
    }
    table(
      'At rest for 6 s, e = 0.8: fastest speed after 2 s, how far the top rose, how many times a bounce fired',
      ['way', 'a ball', 'a box', 'a tower of 5', 'a tower built 1 cm apart'],
      rows,
    )
  },

  /**
   * A ball dropped from 1 m into a groove, two planes that meet under it, e = 0.5, no friction:
   * it touches both at once and should come straight back up to 0.25 m. Planes at 45° ask for
   * moves that do not cross; planes at 20° from level ask for almost the same move twice.
   */
  groove() {
    const rows = []
    for (const [name, options] of WAYS) {
      const row = [name]
      for (const degrees of [45, 20]) {
        const w = make(name, options)
        const t = (degrees * Math.PI) / 180
        w.planes = [-1, 1].map((side) => ({
          n: [side * Math.sin(t), Math.cos(t), 0],
          d: 0,
        }))
        const rest = 0.1 / Math.cos(t)
        ball(w, [0, 1 + rest, 0], 0.1, { e: 0.5, mu: 0 })
        const first = apexes(w, 0, 3, rest).find((top) => top > 0.002) ?? 0
        row.push(`${first.toFixed(3)} m (${pc(first / 0.25 - 1)})`)
      }
      rows.push(row)
    }
    table(
      'A ball dropped from 1 m into a groove of two planes, e = 0.5, no friction: its first top (0.25 m asked)',
      ['way', 'planes at 45°', 'planes at 20°'],
      rows,
    )
  },

  /** Three boxes, one on the other, dropped together from half a meter, e = 0.5: does energy ever grow? */
  stack() {
    const rows = []
    for (const [name, options] of [['none', {}], ...WAYS]) {
      const w = make(name, options)
      for (let k = 0; k < 3; k++) box(w, [0, 0.7 + 0.4 * k, 0], [0.2, 0.2, 0.2], { e: 0.5 })
      const before = energy(w)
      let most = before
      let highest = 0
      let fastest = 0
      let spin = 0
      for (let s = 0; s < 8 / STEP; s++)
        step(w, () => {
          most = Math.max(most, energy(w))
          if (s > 0.4 / STEP) highest = Math.max(highest, w.bodies[2].c[1] - 1)
          spin = Math.max(spin, ...w.bodies.map((B) => len(B.w)))
          if (s > 6 / STEP) fastest = Math.max(fastest, ...w.bodies.map((B) => len(B.v)))
        })
      rows.push([
        name,
        pc(most / before - 1),
        `${highest.toFixed(3)} m`,
        `${spin.toFixed(2)} rad/s`,
        `${(fastest * 1000).toFixed(2)} mm/s`,
        w.fired,
      ])
    }
    table(
      'Three boxes, one on the other, dropped together from 0.5 m, e = 0.5, for 8 s',
      [
        'way',
        'most energy against the start',
        'how far the top box rose above where it rests',
        'most spin',
        'fastest speed in the last 2 s',
        'bounces fired',
      ],
      rows,
    )
  },

  /**
   * 200 boxes, each alone, of sides between 20 and 80 cm, turned and spinning at random, dropped
   * from 1 m on the floor, or on the edge of a box that never moves, with e = 1 and no friction:
   * nothing then takes energy away, and nothing should add any. The most energy each ever has in
   * 3 s, against the start.
   */
  random() {
    let seed = 7
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const drops = Array.from({ length: 200 }, () => ({
      half: [0, 0, 0].map(() => 0.1 + 0.3 * random()),
      q: qnorm([0, 0, 0, 0].map(() => random() - 0.5)),
      spin: [0, 0, 0].map(() => 6 * (random() - 0.5)),
      aside: random() - 0.5,
    }))
    const rows = []
    for (const [name, options] of WAYS.slice(1)) {
      const row = [name]
      for (const [cubes, ledge] of [
        [true, false],
        [false, false],
        [false, true],
      ]) {
        const gains = []
        let kept = 0
        for (const drop of drops) {
          const w = make(name, options)
          if (ledge) box(w, [0, 0.5, 0], [0.5, 0.5, 0.5], { M: 0, e: 1, mu: 0 })
          const half = cubes ? [drop.half[0], drop.half[0], drop.half[0]] : drop.half
          const i = box(w, [ledge ? 0.5 + drop.aside * 0.4 : 0, ledge ? 2.6 : 1.6, 0], half, {
            q: drop.q,
            e: 1,
            mu: 0,
          })
          w.bodies[i].w = drop.spin
          const before = energy(w) - (ledge ? 0 : 0)
          let most = before
          let last = before
          for (let s = 0; s < 3 / STEP; s++)
            step(w, () => {
              last = energy(w)
              most = Math.max(most, last)
            })
          gains.push(most / before - 1)
          kept += last / before
        }
        gains.sort((a, b) => a - b)
        row.push(
          pc(gains.at(-1)),
          gains.filter((g) => g > 0.01).length,
          pc(kept / drops.length - 1),
        )
      }
      rows.push(row)
    }
    table(
      '200 boxes dropped at random, e = 1, no friction: energy against the start',
      [
        'way',
        'cubes on the floor: worst gain',
        'gained over 1%',
        'left after 3 s, mean',
        'boxes on the floor: worst gain',
        'gained over 1%',
        'left after 3 s',
        'boxes on a ledge: worst gain',
        'gained over 1%',
        'left after 3 s',
      ],
      rows,
    )
  },

  /**
   * A ball thrown level at 3 m/s from 1 m, e = 0.6, friction 0.5: after its first bounce, how fast
   * it goes forward and how fast it turns. Friction in the hit is enough to make it roll: forward
   * at 5/7 of 3 m/s, 2.14, and turning at that ÷ its radius, 21.4 rad/s.
   */
  oblique() {
    const rows = []
    for (const [name, options, smooth] of [WAYS[1], [...BEFORE, true], BEFORE, ...WAYS.slice(-2)]) {
      if (smooth) process.env.SMOOTH = '1'
      const w = make(name, options)
      ball(w, [0, 1.1, 0], 0.1, { e: 0.6, mu: 0.5, v: [3, 0, 0] })
      const B = w.bodies[0]
      let after = null
      const tops = []
      let rising = false
      let last = B.c[1]
      for (let s = 0; s < 2 / STEP; s++)
        step(w, () => {
          if (w.fired > 0 && !after) after = [B.v[0], -B.w[2]]
          if (B.c[1] < last && rising) tops.push(last - 0.1)
          rising = B.c[1] > last
          last = B.c[1]
        })
      delete process.env.SMOOTH
      rows.push([
        smooth ? 'before, no friction in the hit' : name,
        `${after[0].toFixed(2)} m/s`,
        `${after[1].toFixed(1)} rad/s`,
        `${tops[0].toFixed(3)} m (${pc(tops[0] / 0.36 - 1)})`,
      ])
    }
    table(
      'A ball thrown level at 3 m/s from 1 m, e = 0.6, friction 0.5: after its first bounce (2.14 m/s, 21.4 rad/s and 0.36 m asked)',
      ['way', 'forward', 'turning', 'first top'],
      rows,
    )
  },

  /** No gravity: a ball at 2 m/s hits one at rest, of the same mass and of 10 times its mass. */
  pair() {
    const rows = []
    for (const [M, label] of [
      [1, 'same mass'],
      [10, 'ten times heavier'],
    ])
      for (const e of [0.5, 1])
        for (const [name, options] of MAIN) {
          const w = make(name, options, { gravity: 0 })
          w.planes = []
          ball(w, [-0.5, 0, 0], 0.1, { v: [2, 0, 0], e })
          ball(w, [0, 0, 0], 0.1, { M, e })
          for (let s = 0; s < 1 / STEP; s++) step(w)
          const [a, b] = w.bodies
          const va = ((1 - e * M) / (1 + M)) * 2
          const vb = ((1 + e) / (1 + M)) * 2
          rows.push([
            label,
            e,
            name,
            `${a.v[0].toFixed(3)} (${va.toFixed(3)})`,
            `${b.v[0].toFixed(3)} (${vb.toFixed(3)})`,
            pc((a.v[0] + M * b.v[0]) / 2 - 1),
          ])
        }
    table(
      'A ball at 2 m/s hits a ball at rest, no gravity: their speeds after, in m/s (and what they should be)',
      ['target', 'e', 'way', 'the one thrown', 'the one hit', 'momentum'],
      rows,
    )
  },

  /** No gravity, e = 1: a ball at 2 m/s hits a row of three touching balls. The last should leave at 2 m/s. */
  row() {
    const rows = []
    for (const [name, options] of WAYS) {
      const w = make(name, options, { gravity: 0 })
      w.planes = []
      ball(w, [-0.5, 0, 0], 0.1, { v: [2, 0, 0], e: 1 })
      for (let k = 0; k < 3; k++) ball(w, [0.2 * k, 0, 0], 0.1, { e: 1 })
      const before = 0.5 * 4
      for (let s = 0; s < 1 / STEP; s++) step(w)
      const after = w.bodies.reduce((sum, B) => sum + 0.5 * dot(B.v, B.v), 0)
      rows.push([name, ...w.bodies.map((B) => B.v[0].toFixed(3)), pc(after / before - 1)])
    }
    table(
      'A ball at 2 m/s hits a row of three touching balls, e = 1, no gravity: speeds after, in m/s (0, 0, 0, 2 asked)',
      ['way', 'thrown', 'first', 'second', 'last', 'energy'],
      rows,
    )
  },

  /** The threshold: a ball, e = 0.8, from 1 m. For how long it bounces, how many times, how it ends. */
  threshold() {
    const rows = []
    for (const [label, threshold] of [
      ['2 g h (0.11 m/s)', null],
      ['0.5 m/s', 0.5],
      ['1 m/s', 1],
      ['2 m/s', 2],
    ]) {
      const w = world({ way: 'velocity', threshold })
      ball(w, [0, 1.1, 0], 0.1, { e: 0.8 })
      const tops = apexes(w, 0, 20, 0.1).filter((t) => t > 0.0005)
      let fastest = 0
      for (let s = 0; s < 2 / STEP; s++)
        step(w, () => (fastest = Math.max(fastest, len(w.bodies[0].v))))
      rows.push([
        label,
        tops.length,
        `${(tops.at(-1) * 1000).toFixed(1)} mm`,
        `${(fastest * 1000).toFixed(2)} mm/s`,
      ])
    }
    table(
      'The threshold, way "velocity": a ball, e = 0.8, from 1 m, for 20 s',
      ['nothing bounces below', 'bounces', 'the last top', 'fastest speed in the 2 s after'],
      rows,
    )
  },
}

const asked = process.argv.slice(2)
for (const [name, scene] of Object.entries(SCENES))
  if (asked.length === 0 || asked.includes(name)) scene()
