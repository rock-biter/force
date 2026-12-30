// How well a joint holds, on the CPU: bodies tied at a point, solved the way FORCE solves its
// contacts (AVBD: decision 053, src/shaders/bodies.wgsl). Four tables. Chapter 203.
// Run with: node docs/topics/joint.mjs, about a minute and a half.
//
// AVBD: a body at a time, color by color, gathers its inertia and its joints into 6 equations and
// moves to where they balance. After each round a joint adds stiffness × error to the force it
// remembers, and grows stiffer. From substep to substep it keeps force × α γ and stiffness × γ.
// It is never less stiff than the lighter of its two bodies over h² (h: the substep). A contact of
// FORCE starts from there too, and may then grow softer: it changes little here.
// α: the share of the error it began the substep with that is left for later. 0.99 for contacts.
// A body that turns under a joint also turns the pull, since the point it is held by moves: a second
// derivative, taken as AVBD takes it, by the size of its columns. `turning: false` leaves it out.
// Options: `load`, as three-avbd has it, never less stiff than the mass it carried asks either;
// `ke`, the form Newton uses since its version 1.9: a real stiffness in N/m, no growth, no α.
// XPBD (Müller et al. 2020): a joint at a time, moves its two bodies by what closes the gap, split
// by how light they are.

const G = 9.81
const GAMMA = 0.999
const BETA = 1e6
const MOST = 1e10

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const size = (a) => Math.hypot(...a)
// Turns are quaternions, x y z w.
const times = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
const back = (q) => [-q[0], -q[1], -q[2], q[3]]
const rotate = (q, v) => {
  const t = mul(cross(q, v), 2)
  return add(add(v, t, q[3]), cross(q, t))
}
const turnBy = (q, w) => {
  const d = times([w[0] / 2, w[1] / 2, w[2] / 2, 0], q)
  const r = q.map((x, i) => x + d[i])
  const l = Math.hypot(...r)
  return r.map((x) => x / l)
}
const turned = (now, then) => {
  const d = times(now, back(then))
  return mul(d, d[3] < 0 ? -2 : 2)
}
/** Solves a system of equations in place, by elimination. */
const solveFor = (A, b) => {
  const n = b.length
  for (let i = 0; i < n; i++) {
    let p = i
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r
    ;[A[i], A[p]] = [A[p], A[i]]
    ;[b[i], b[p]] = [b[p], b[i]]
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i]
      if (f === 0) continue
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]
      b[r] -= f * b[i]
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c]
    b[i] /= A[i][i]
  }
  return b
}

/** A box: sides in meters, mass in kg, 0 for one that does not move. */
const box = (x, sides, mass) => ({
  x: [...x],
  q: [0, 0, 0, 1],
  v: [0, 0, 0],
  w: [0, 0, 0],
  mass,
  moments: [0, 1, 2].map((i) => (mass / 12) * (sides[(i + 1) % 3] ** 2 + sides[(i + 2) % 3] ** 2)),
})
/** A joint that holds a point of A on a point of B; with `axis`, one that also keeps that axis of both along one line: a hinge. */
const joint = (bodies, a, b, at, axis) => ({
  a,
  b,
  rA: rotate(back(bodies[a].q), sub(at, bodies[a].x)),
  rB: rotate(back(bodies[b].q), sub(at, bodies[b].x)),
  axis,
})
const gapOf = (bodies, j) => {
  const A = bodies[j.a]
  const B = bodies[j.b]
  return sub(add(A.x, rotate(A.q, j.rA)), add(B.x, rotate(B.q, j.rB)))
}

const inertiaOf = (body, q) => {
  // The 3 × 3 table of how hard a body is to turn, about the axes of the world.
  const axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((e) => rotate(q, e))
  return [0, 1, 2].map((r) =>
    [0, 1, 2].map((c) => axes.reduce((s, e, k) => s + body.moments[k] * e[r] * e[c], 0)),
  )
}

/** The two directions across an axis. */
const across = (n) => {
  const u = Math.abs(n[0]) > 0.7 ? cross(n, [0, 1, 0]) : cross(n, [1, 0, 0])
  const l = size(u)
  return [mul(u, 1 / l), cross(n, mul(u, 1 / l))]
}

/**
 * The rows of a joint as its bodies are now: for each, how wrong it is, and how that grows as B
 * moves and as it turns; for A the same with the other sign, but its own arm.
 */
const rowsOf = (bodies, j) => {
  const A = bodies[j.a]
  const B = bodies[j.b]
  const armA = rotate(A.q, j.rA)
  const armB = rotate(B.q, j.rB)
  const gap = sub(add(B.x, armB), add(A.x, armA))
  if (j.most !== undefined) {
    // A tether: one rule, along the line between the two points, that only pulls.
    const way = mul(gap, 1 / Math.max(size(gap), 1e-9))
    return {
      rows: [
        { wrong: size(gap) - j.most, way, leverA: cross(armA, way), leverB: cross(armB, way) },
      ],
      armA,
      armB,
    }
  }
  const rows = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((e, k) => ({
    wrong: gap[k],
    way: e,
    leverA: cross(armA, e),
    leverB: cross(armB, e),
  }))
  if (j.axis) {
    const nA = rotate(A.q, j.axis)
    const lean = cross(nA, rotate(B.q, j.axis))
    for (const u of across(nA))
      rows.push({ wrong: dot(lean, u), way: [0, 0, 0], leverA: u, leverB: u })
  }
  return { rows, armA, armB }
}

/** One substep of AVBD. */
const avbd = (
  bodies,
  joints,
  h,
  rounds,
  { alpha = 0.99, start = 1, guess = true, load = 0, ke = 0, turning = true } = {},
) => {
  const starts = bodies.map((b) => {
    const alone = b.mass ? add(add(b.x, b.v, h), [0, -G * h * h, 0]) : b.x
    const turnAlone = b.mass ? turnBy(b.q, mul(b.w, h)) : b.q
    return { x: b.x, q: b.q, alone, turnAlone, inertia: inertiaOf(b, b.q) }
  })
  for (const j of joints) {
    const { rows } = rowsOf(bodies, j)
    const free = [bodies[j.a], bodies[j.b]].filter((b) => b.mass > 0)
    const lighter = Math.min(...free.map((b) => b.mass))
    const easier = Math.min(...free.map((b) => Math.min(...b.moments)))
    j.force ??= rows.map(() => 0)
    j.stiffness ??= rows.map((_, k) => ((k < 3 ? lighter : easier) * start) / (h * h))
    j.scale = rows.map((_, k) => (k < 3 ? 1 : easier / lighter))
    if (ke) {
      const light = [bodies[j.a], bodies[j.b]].reduce(
        (sum, b) => sum + (b.mass ? 1 / b.mass : 0),
        0,
      )
      j.rho = Math.max(1 / light / (h * h), 9 * ke)
      j.share = ke / (ke + j.rho)
      j.stiffness = rows.map(() => j.rho * j.share)
      j.force = (j.old ?? rows.map(() => 0)).map((f) => f * GAMMA)
    }
    j.left = rows.map(
      (r) => (j.most === undefined ? r.wrong : Math.max(r.wrong, 0)) * (ke ? 0 : alpha),
    )
    j.force = j.force.map((f) => f * alpha * GAMMA)
    // With `load`: at least as stiff as the mass it carried a substep ago would ask.
    const carried = (load * size(j.force.slice(0, 3))) / G
    j.stiffness = j.stiffness.map((k, n) =>
      Math.min(
        Math.max(
          k * GAMMA,
          (n < 3 ? Math.max(lighter * start, carried) : easier * start) / (h * h),
        ),
        MOST,
      ),
    )
  }
  bodies.forEach((b, i) => {
    if (b.mass) {
      // The first guess: with as much of gravity as it fell by one substep ago, so a body at rest
      // starts from where it is.
      const fell = guess ? Math.min(Math.max((-b.v[1] + (b.fall ?? 0)) / h / G, 0), 1) : 1
      b.fall = b.v[1]
      b.x = add(add(b.x, b.v, h), [0, -G * h * h * fell, 0])
      b.q = starts[i].turnAlone
    }
  })
  const colors = Math.max(...bodies.map((b) => b.color)) + 1
  for (let round = 0; round < rounds; round++) {
    for (let color = 0; color < colors; color++) {
      bodies.forEach((body, i) => {
        if (body.color !== color || !body.mass) return
        const s = starts[i]
        const M = Array.from({ length: 6 }, () => [0, 0, 0, 0, 0, 0])
        const off = mul(sub(body.x, s.alone), -body.mass / (h * h))
        const t = turned(body.q, s.turnAlone)
        const right = [...off, 0, 0, 0]
        for (let r = 0; r < 3; r++) {
          M[r][r] = body.mass / (h * h)
          for (let c = 0; c < 3; c++) {
            M[3 + r][3 + c] = s.inertia[r][c] / (h * h)
            right[3 + r] -= (s.inertia[r][c] * t[c]) / (h * h)
          }
        }
        for (const j of joints) {
          if (j.a !== i && j.b !== i) continue
          const isB = j.b === i
          const { rows, armA, armB } = rowsOf(bodies, j)
          const sum = [0, 0, 0]
          rows.forEach((row, k) => {
            let push = j.stiffness[k] * (row.wrong - j.left[k]) + j.force[k] * (ke ? j.share : 1)
            if (j.most !== undefined) push = Math.max(push, 0)
            const lever = isB ? row.leverB : row.leverA
            const J = [...row.way, ...lever].map((x) => (isB ? x : -x))
            if (j.most !== undefined) sum.splice(0, 3, ...mul(row.way, push))
            else if (k < 3) sum[k] = push
            for (let r = 0; r < 6; r++) {
              right[r] -= J[r] * push
              for (let c = 0; c < 6; c++) M[r][c] += J[r] * J[c] * j.stiffness[k]
            }
          })
          // The pull also turns with the arm: kept as a diagonal, as the authors of AVBD do.
          const arm = isB ? armB : armA
          const f = isB ? sum : mul(sum, -1)
          for (let c = 0; turning && c < 3; c++) {
            const column = [0, 1, 2].map(
              (r) => (f[r] * arm[c] + arm[r] * f[c]) / 2 - (r === c ? dot(f, arm) : 0),
            )
            M[3 + c][3 + c] += size(column)
          }
        }
        const d = solveFor(M, right)
        body.x = add(body.x, d.slice(0, 3))
        body.q = turnBy(body.q, d.slice(3))
      })
    }
    for (const j of joints) {
      rowsOf(bodies, j).rows.forEach((row, k) => {
        const wrong = row.wrong - j.left[k]
        if (ke) {
          j.force[k] = j.share * (j.force[k] + j.rho * wrong)
          j.old = j.force
          return
        }
        j.force[k] += j.stiffness[k] * wrong
        if (j.most !== undefined) {
          j.force[k] = Math.max(j.force[k], 0)
          if (j.force[k] === 0) return
        }
        j.stiffness[k] = Math.min(j.stiffness[k] + BETA * j.scale[k] * Math.abs(wrong), MOST)
      })
    }
  }
  bodies.forEach((b, i) => {
    if (!b.mass) return
    b.v = mul(sub(b.x, starts[i].x), 1 / h)
    b.w = mul(turned(b.q, starts[i].q), 1 / h)
  })
}

/** One substep of XPBD, every joint once a round. */
const xpbd = (bodies, joints, h, rounds) => {
  const starts = bodies.map((b) => ({ x: b.x, q: b.q }))
  for (const b of bodies) {
    if (!b.mass) continue
    b.x = add(add(b.x, b.v, h), [0, -G * h * h, 0])
    b.q = turnBy(b.q, mul(b.w, h))
  }
  const ease = (b, lever) => {
    if (!b.mass) return [0, 0, 0]
    const own = rotate(back(b.q), lever)
    return rotate(
      b.q,
      own.map((x, k) => x / b.moments[k]),
    )
  }
  for (let round = 0; round < rounds; round++) {
    for (const j of joints) {
      const A = bodies[j.a]
      const B = bodies[j.b]
      const armA = rotate(A.q, j.rA)
      const armB = rotate(B.q, j.rB)
      const gap = sub(add(A.x, armA), add(B.x, armB))
      const wide = size(gap)
      if (wide < 1e-12) continue
      const n = mul(gap, 1 / wide)
      const tA = cross(armA, n)
      const tB = cross(armB, n)
      const lightA = (A.mass ? 1 / A.mass : 0) + dot(tA, ease(A, tA))
      const lightB = (B.mass ? 1 / B.mass : 0) + dot(tB, ease(B, tB))
      const push = wide / (lightA + lightB)
      if (A.mass) {
        A.x = add(A.x, n, -push / A.mass)
        A.q = turnBy(A.q, mul(ease(A, tA), -push))
      }
      if (B.mass) {
        B.x = add(B.x, n, push / B.mass)
        B.q = turnBy(B.q, mul(ease(B, tB), push))
      }
    }
  }
  bodies.forEach((b, i) => {
    if (!b.mass) return
    b.v = mul(sub(b.x, starts[i].x), 1 / h)
    b.w = mul(turned(b.q, starts[i].q), 1 / h)
  })
}

/** A chain of links of 10 cm and 1 kg from a fixed point, with a last body `heavy` times a link. */
const chain = (links, heavy, level) => {
  const bodies = [box([0, 0, 0], [0.1, 0.1, 0.1], 0)]
  const joints = []
  const way = level ? [1, 0, 0] : [0, -1, 0]
  for (let k = 0; k < links; k++) {
    const last = k === links - 1
    const sides = way.map((w) => (w ? 0.1 : 0.04))
    bodies.push(box(mul(way, 0.1 * k + 0.05), last ? [0.1, 0.1, 0.1] : sides, last ? heavy : 1))
    joints.push(joint(bodies, k, k + 1, mul(way, 0.1 * k)))
  }
  bodies.forEach((b, i) => {
    b.color = i % 2
  })
  return { bodies, joints }
}

const energyOf = (bodies) =>
  bodies.reduce((s, b) => {
    if (!b.mass) return s
    const own = rotate(back(b.q), b.w)
    return (
      s +
      b.mass * (dot(b.v, b.v) / 2 + G * b.x[1]) +
      own.reduce((t, x, k) => t + (b.moments[k] * x * x) / 2, 0)
    )
  }, 0)

/** The tether: the last body no farther from the first point than the chain is long. */
const tether = ({ bodies, joints }) => {
  const last = bodies.length - 1
  joints.push({
    a: 0,
    b: last,
    rA: [0, 0, 0],
    rB: [0, 0, 0],
    most: size(sub(bodies[last].x, bodies[0].x)),
  })
}

/** The sum of the gaps of a chain over some seconds, and its energy. */
const run = (links, heavy, level, step, substeps, rounds, options = {}, seconds = 5) => {
  const scene = chain(links, heavy, level)
  const { bodies, joints } = scene
  const own = joints.slice()
  if (options.tether) tether(scene)
  // How much energy it would lose hanging straight down.
  const deep = bodies.reduce((sum, b, k) => sum + b.mass * G * (0.1 * k - 0.05), 0)
  const before = energyOf(bodies)
  let most = 0
  let late = 0
  let over = 0
  const steps = seconds * 60
  for (let n = 0; n < steps; n++) {
    for (let s = 0; s < substeps; s++) step(bodies, joints, 1 / 60 / substeps, rounds, options)
    const total = own.reduce((sum, j) => sum + size(gapOf(bodies, j)), 0)
    if (!Number.isFinite(total) || total > 1e3) return { most: NaN, late: NaN, over: NaN }
    most = Math.max(most, total)
    if (n > steps * 0.75) late = Math.max(late, total)
    over = Math.max(over, (energyOf(bodies) - before) / deep)
  }
  return { most, late, over }
}

/** A door of 90 cm by 2 m and 20 kg, with `load` kg on its handle, held by a hinge or by two points. */
const door = (hinge, load, substeps, rounds) => {
  const bodies = [box([0, 0, 0], [0.1, 0.1, 0.1], 0), box([0.45, 0, 0], [0.9, 2, 0.05], 20)]
  const joints = hinge
    ? [joint(bodies, 0, 1, [0, 0, 0], [0, 1, 0])]
    : [joint(bodies, 0, 1, [0, 0.8, 0]), joint(bodies, 0, 1, [0, -0.8, 0])]
  const held = joints.slice()
  bodies.push(box([0.8, -0.1, 0], [0.2, 0.2, 0.2], load))
  joints.push(joint(bodies, 1, 2, [0.8, 0, 0]))
  bodies.forEach((b, i) => {
    b.color = i % 2
  })
  let gap = 0
  let lean = 0
  for (let n = 0; n < 300; n++) {
    for (let s = 0; s < substeps; s++) avbd(bodies, joints, 1 / 60 / substeps, rounds, {})
    lean = Math.max(
      lean,
      (Math.asin(size(cross(rotate(bodies[1].q, [0, 1, 0]), [0, 1, 0]))) * 180) / Math.PI,
    )
    gap = Math.max(gap, ...held.map((j) => size(gapOf(bodies, j))))
  }
  return { gap, lean }
}

export { add, box, cross, dot, rotate, size, sub }

if (process.argv[1]?.endsWith('joint.mjs')) {
  const cases = [
    [5, 1],
    [20, 1],
    [50, 1],
    [20, 10],
    [20, 100],
    [20, 1000],
  ]
  const mm = (x) => (Number.isFinite(x) ? (x * 1000).toFixed(x < 0.01 ? 1 : 0) : 'lost')
  const heads = cases.map(([n, w]) => `${n}, ×${w}`.padStart(14)).join('')
  const table = (title, rows, cell) => {
    console.log(`\n${title}\n${' '.repeat(26)}${heads}`)
    for (const [name, ...how] of rows)
      console.log(name.padEnd(26) + cases.map(([n, w]) => cell(n, w, ...how).padStart(14)).join(''))
  }

  console.log(
    'Chains of links of 10 cm and 1 kg: how many links, × how many times heavier the last is.',
  )
  console.log('All the gaps of a chain added up, in mm.')
  const ways = [
    ['AVBD, 2 substeps × 3', avbd, 2, 3],
    ['AVBD, 3 × 3, as FORCE', avbd, 3, 3],
    ['AVBD, 3 × 6', avbd, 3, 6],
    ['AVBD, 6 × 3', avbd, 6, 3],
    ['AVBD, 1 × 10', avbd, 1, 10],
    ['XPBD, 3 × 3', xpbd, 3, 3],
    ['XPBD, 9 × 1', xpbd, 9, 1],
  ]
  table('1. Hanging still, after 4 s', ways, (n, w, ...how) => mm(run(n, w, false, ...how).late))
  table('2. Let go level, the most in 5 s of swinging', ways, (n, w, ...how) =>
    mm(run(n, w, true, ...how).most),
  )
  table(
    '3. As 2, 3 × 3 if not said, with other settings, and the energy made from nothing, a share of the fall',
    [
      ['as FORCE, α 0.99', {}],
      ['without what turns the pull', { turning: false }],
      ['α 0.9', { alpha: 0.9 }],
      ['α 0.9, stiff as its load', { alpha: 0.9, load: 1 }],
      ['1e5 N/m, as Newton', { ke: 1e5 }],
      ['1e5 N/m, 3 × 10', { ke: 1e5 }, 3, 10],
      ['1e6 N/m', { ke: 1e6 }],
      ['1e5 N/m, 10 × 10', { ke: 1e5 }, 10, 10],
      ['1e6 N/m, 10 × 10', { ke: 1e6 }, 10, 10],
      ['a tether', { tether: true }],
      ['a tether, no turning pull', { tether: true, turning: false }],
      ['a tether, α 0.9', { alpha: 0.9, tether: true }],
      ['a tether, 2 × 3', { tether: true }, 2, 3],
      ['a tether, α 0.9, 2 × 3', { alpha: 0.9, tether: true }, 2, 3],
    ],
    (n, w, options, substeps = 3, rounds = 3) => {
      const { most, over } = run(n, w, true, avbd, substeps, rounds, options)
      return mm(most) + (over > 0.005 ? ` +${(over * 100).toFixed(0)}%` : '')
    },
  )
  console.log('\n4. A door of 20 kg: the widest gap, and how far it leans')
  for (const load of [1, 20, 100])
    for (const [substeps, rounds] of [
      [3, 3],
      [2, 3],
    ]) {
      const say = ({ gap, lean }) => `${(gap * 1000).toFixed(2)} mm ${lean.toFixed(3)}°`
      console.log(
        `${load} kg on it, ${substeps} × ${rounds}`.padEnd(26) +
          `a hinge ${say(door(true, load, substeps, rounds))}`.padEnd(30) +
          `two points ${say(door(false, load, substeps, rounds))}`,
      )
    }
}
