// How to give particles a bounce: the ways of restitution.mjs, on our step for particles, on the
// CPU, on the same scenes, one table each.
// Run with: node docs/topics/restitution-particles.mjs [names of scenes], about a minute.
//
// The step is a small copy of the engine's (src/shaders/particles): 2 substeps of 1/120 s; predict
// with gravity; 3 rounds of pushes where each particle moves by half the sum and half the average
// of what its contacts ask (decision 015), along the line the two were on when the substep began
// (decision 046), with friction on positions in the same round (decision 025), µ 0.5; the speed is
// how far the particle moved, cut to a radius per substep (decision 027); a particle that moved
// less than a part of g × h² stays where it was (decision 064). Left out: the levels of a pile
// (decision 028), drag, springs. Particles of 5 cm radius and the same mass.
//
// The ways, all a pass after the speeds of the substep are known, over the contacts that pushed
// in it and whose two particles were meeting faster than the threshold, 2 g h, when it began:
//
//   none      today: no bounce.
//   velocity  each such contact sets the speed of its two along its normal to e × the speed of
//             meeting, with a kick to both, equal and opposite, worked out from the speeds the
//             substep left; a particle takes the sum of its kicks, each first made smaller by how
//             much the others of the same two particles push the same way (the "rows" of
//             restitution.mjs).
//   before    the same, but a particle that bounces first goes back to the speed it had when the
//             substep began, and what gravity adds: the kick is all of the hit.
//   walls     as before, but only against planes: two particles never bounce off each other, as
//             in NVIDIA FleX (NvFlex.h: "particle collisions are always inelastic").

const G = 9.81
const STEP = 1 / 60
const SUBSTEPS = 2
const H = STEP / SUBSTEPS
const R = 0.05
const MU = 0.5

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a) => Math.hypot(a[0], a[1], a[2])

function world({ way = 'none', e = 0, gravity = G, threshold = 2 * G * H } = {}) {
  return {
    x: [],
    v: [],
    fixed: [],
    planes: [{ n: [0, 1, 0], d: 0 }],
    way,
    e,
    gravity,
    threshold,
    fired: 0,
  }
}
function particle(w, p, { v = [0, 0, 0], fixed = false } = {}) {
  w.x.push([...p])
  w.v.push([...v])
  w.fixed.push(fixed)
  return w.x.length - 1
}

function pairs(x, reach) {
  const list = []
  for (let i = 0; i < x.length; i++)
    for (let j = i + 1; j < x.length; j++) {
      const d = sub(x[i], x[j])
      if (dot(d, d) < reach * reach) list.push([i, j])
    }
  return list
}

/** What one contact asks friction to take back (round-cells.wgsl, `rub`). */
function rub(slide, n, overlap) {
  const across = sub(slide, scale(n, dot(slide, n)))
  const far = len(across)
  return far === 0 ? [0, 0, 0] : scale(across, -Math.min((MU * overlap) / far, 1))
}

function substep(w) {
  const n = w.x.length
  const d2 = 2 * R
  const g = [0, -w.gravity, 0]
  const start = w.x.map((p) => [...p])
  const before = w.v.map((v) => [...v])
  let cur = w.x.map((xi, i) => (w.fixed[i] ? [...xi] : add(xi, scale(add(w.v[i], scale(g, H)), H))))
  // the contacts a round may use: pairs near enough, and every plane; `met` once one has pushed
  const contacts = []
  for (const [i, j] of pairs(cur, d2 + R)) {
    if (w.fixed[i] && w.fixed[j]) continue
    const was = sub(start[i], start[j])
    contacts.push({ i, j, n: scale(was, 1 / len(was)), met: false })
  }
  for (let i = 0; i < n; i++)
    if (!w.fixed[i])
      for (const plane of w.planes) contacts.push({ i, j: -1, n: plane.n, d: plane.d, met: false })
  const of = Array.from({ length: n }, () => [])
  for (const c of contacts) {
    of[c.i].push(c)
    if (c.j >= 0) of[c.j].push(c)
  }
  const light = (i) => (i < 0 || w.fixed[i] ? 0 : 1)
  for (let round = 0; round < 3; round++) {
    const next = cur.map((pi, i) => {
      if (w.fixed[i]) return pi
      let sum = [0, 0, 0]
      let back = [0, 0, 0]
      let count = 0
      const slid = sub(pi, start[i])
      for (const c of of[i]) {
        const side = c.i === i ? 1 : -1
        const out = scale(c.n, side)
        const other = c.i === i ? c.j : c.i
        const overlap = other < 0 ? R - (dot(pi, c.n) - c.d) : d2 - dot(sub(pi, cur[other]), out)
        if (overlap <= 0) continue
        // a pair is a contact only when the two truly touch, whatever line they are pushed along
        if (other >= 0 && len(sub(pi, cur[other])) >= d2) continue
        c.met = true
        const share = 1 / (1 + light(other))
        sum = add(sum, scale(out, overlap * share))
        const theirs = other < 0 ? [0, 0, 0] : sub(cur[other], start[other])
        back = add(back, scale(rub(sub(slid, theirs), out, overlap), share))
        count++
      }
      if (!count) return pi
      return add(add(pi, scale(sum, 0.5 + 0.5 / count)), scale(back, 1 / count))
    })
    cur = next
  }
  // finish: rest, the speed from the move, the speed limit
  const still = Math.min(MU / Math.hypot(1, MU), 0.3) * w.gravity * H * H
  const limit = R / H
  for (let i = 0; i < n; i++) {
    if (w.fixed[i]) continue
    const moved = sub(cur[i], start[i])
    if (len(moved) < still) {
      w.v[i] = [0, 0, 0]
      continue
    }
    let v = scale(moved, 1 / H)
    if (len(v) > limit) v = scale(v, limit / len(v))
    w.v[i] = v
    w.x[i] = cur[i]
  }
  if (w.way === 'none' || w.e === 0) return
  // the bounce
  const speedOf = (v, i) => (i < 0 || w.fixed[i] ? [0, 0, 0] : v[i])
  const live = contacts.filter((c) => {
    if (!c.met || (w.way === 'walls' && c.j >= 0)) return false
    c.meeting = dot(c.n, sub(speedOf(before, c.i), speedOf(before, c.j)))
    // against a plane, what gravity adds over the gap there still was
    if (c.j < 0 && c.meeting < 0) {
      const gap = Math.max(dot(start[c.i], c.n) - c.d - R, 0)
      c.meeting = -Math.sqrt(c.meeting ** 2 + 2 * Math.max(-dot(g, c.n), 0) * gap)
    }
    return c.meeting < -w.threshold
  })
  if (live.length === 0) return
  w.fired += live.length
  if (w.way !== 'velocity')
    for (const i of new Set(live.flatMap((c) => [c.i, c.j])))
      if (i >= 0 && !w.fixed[i]) w.v[i] = add(before[i], scale(g, H))
  const kicks = live.map((c) => {
    const now = dot(c.n, sub(speedOf(w.v, c.i), speedOf(w.v, c.j)))
    const alone = light(c.i) + light(c.j)
    let all = 0
    for (const d of live)
      for (const [k, sideC] of [
        [c.i, 1],
        [c.j, -1],
      ])
        for (const [m, sideD] of [
          [d.i, 1],
          [d.j, -1],
        ])
          if (k === m && light(k) > 0) all += sideC * sideD * dot(c.n, d.n)
    return ((-w.e * c.meeting - now) / alone) * (alone / Math.max(all, alone))
  })
  live.forEach((c, k) => {
    if (light(c.i)) w.v[c.i] = add(w.v[c.i], scale(c.n, kicks[k]))
    if (light(c.j)) w.v[c.j] = sub(w.v[c.j], scale(c.n, kicks[k]))
  })
}

function step(w, each = () => {}) {
  for (let s = 0; s < SUBSTEPS; s++) {
    substep(w)
    each()
  }
}

const energy = (w) =>
  w.x.reduce(
    (sum, p, i) => (w.fixed[i] ? sum : sum + 0.5 * dot(w.v[i], w.v[i]) + w.gravity * p[1]),
    0,
  )
/** The highest particle i gets after its first bounce, above where it rests. */
function firstTop(w, i, seconds, rest) {
  let top = 0
  let done = false
  for (let s = 0; s < seconds / STEP && !done; s++)
    step(w, () => {
      if (w.fired === 0 || done) return
      top = Math.max(top, w.x[i][1] - rest)
      // on its way down again, well under its top: the bounce is over
      if (w.v[i][1] < 0 && w.x[i][1] - rest < 0.8 * top) done = true
    })
  return top
}
const pc = (f) => `${f >= 0 ? '+' : ''}${(f * 100).toFixed(1)}%`
const table = (title, head, rows) => {
  console.log(`\n${title}\n| ${head.join(' | ')} |\n|${head.map(() => ' --- ').join('|')}|`)
  for (const row of rows) console.log(`| ${row.join(' | ')} |`)
}
const WAYS = ['velocity', 'before', 'walls']

const SCENES = {
  /** A particle let go with its lowest point 1 m above the floor: its first top against e² × 1 m. */
  drop() {
    const rows = []
    for (const e of [0.2, 0.5, 0.8, 1]) {
      const row = [e, `${(e * e).toFixed(3)} m`]
      for (const way of WAYS.slice(0, 2)) {
        const w = world({ way, e })
        particle(w, [0, 1 + R, 0])
        const top = firstTop(w, 0, 4, R)
        row.push(`${top.toFixed(3)} m (${pc(top / (e * e) - 1)})`)
      }
      rows.push(row)
    }
    table(
      'A particle dropped from 1 m on the floor: the top of its first bounce',
      ['e', 'e² × h', 'velocity', 'before'],
      rows,
    )
  },

  /** No gravity: a particle at 2 m/s hits one at rest, then a row of three that touch. */
  pair() {
    const rows = []
    for (const e of [0.5, 1])
      for (const way of WAYS) {
        const w = world({ way, e, gravity: 0 })
        w.planes = []
        particle(w, [-0.5, 0, 0], { v: [2, 0, 0] })
        particle(w, [0, 0, 0])
        for (let s = 0; s < 60; s++) step(w)
        const t = world({ way, e, gravity: 0 })
        t.planes = []
        particle(t, [-0.5, 0, 0], { v: [2, 0, 0] })
        for (let k = 0; k < 3; k++) particle(t, [2 * R * k, 0, 0])
        for (let s = 0; s < 60; s++) step(t)
        const after = t.v.reduce((sum, v) => sum + dot(v, v), 0) / 4
        rows.push([
          e,
          way,
          `${w.v[0][0].toFixed(3)}, ${w.v[1][0].toFixed(3)} (${(1 - e).toFixed(1)}, ${(1 + e).toFixed(1)})`,
          t.v.map((v) => v[0].toFixed(2)).join(', '),
          pc(after - 1),
        ])
      }
    table(
      'A particle at 2 m/s hits one at rest, and a row of three that touch, no gravity: speeds after, in m/s',
      ['e', 'way', 'one: thrown, hit (asked)', 'row: thrown, first, second, last', 'row: energy'],
      rows,
    )
  },

  /** A particle dropped from 1 m into the pocket of three particles that never move and touch each other, e = 0.5. */
  pocket() {
    const rows = []
    for (const way of WAYS.slice(0, 2)) {
      const row = [way]
      for (const e of [0.5, 1]) {
        const w = world({ way, e })
        w.planes = []
        const side = 2 * R
        const fixedAt = [
          [0, 0, side / Math.sqrt(3)],
          [-side / 2, 0, -side / (2 * Math.sqrt(3))],
          [side / 2, 0, -side / (2 * Math.sqrt(3))],
        ]
        for (const p of fixedAt) particle(w, p, { fixed: true })
        const rest = Math.sqrt(side * side - (side / Math.sqrt(3)) ** 2)
        const i = particle(w, [0, rest + 1, 0])
        const top = firstTop(w, i, 4, rest)
        row.push(`${top.toFixed(3)} m (${pc(top / (e * e) - 1)})`)
      }
      rows.push(row)
    }
    table(
      'A particle dropped from 1 m into the pocket of three that never move: its first top',
      ['way', 'e = 0.5 (0.25 m asked)', 'e = 1 (1 m asked)'],
      rows,
    )
  },

  /**
   * 216 particles let go as a loose block, 6 × 6 × 6, a diameter and a half apart, half a meter up
   * in a box 80 cm wide: the most energy they ever have, when they are calm, how they end.
   */
  pile() {
    const rows = []
    const slow = 2 * G * H
    const seconds = 8
    for (const [way, e, threshold] of [
      ['none', 0, slow],
      ...[slow, 0.5, 1].flatMap((t) => [0.5, 0.8].flatMap((e) => WAYS.map((way) => [way, e, t]))),
    ]) {
      let calmRuns = 0
      let most = 0
      let fastest = 0
      let late = 0
      let fired = 0
      const SEEDS = 6
      for (let seed0 = 1; seed0 <= SEEDS; seed0++) {
        const w = world({ way, e, threshold })
        for (const [nx, nz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          w.planes.push({ n: [nx, 0, nz], d: -0.4 })
        let seed = seed0
        const random = () => {
          seed = (seed * 1664525 + 1013904223) % 4294967296
          return seed / 4294967296
        }
        for (let a = 0; a < 6; a++)
          for (let b = 0; b < 6; b++)
            for (let c = 0; c < 6; c++)
              particle(w, [
                (a - 2.5) * 0.13 + 0.01 * random(),
                0.5 + b * 0.15,
                (c - 2.5) * 0.13 + 0.01 * random(),
              ])
        const before = energy(w)
        let runFastest = 0
        let firedBefore = 0
        for (let s = 0; s < seconds / STEP; s++) {
          if (s === Math.round((seconds - 2) / STEP)) firedBefore = w.fired
          step(w, () => {
            most = Math.max(most, energy(w) / before - 1)
            if (s >= (seconds - 2) / STEP) runFastest = Math.max(runFastest, ...w.v.map(len))
          })
        }
        if (runFastest < 0.05) calmRuns++
        fastest = Math.max(fastest, runFastest)
        late += w.fired - firedBefore
        fired += w.fired
      }
      rows.push([
        way,
        e,
        `${threshold.toFixed(2)} m/s`,
        pc(most),
        `${calmRuns} of ${SEEDS}`,
        `${(fastest * 1000).toFixed(0)} mm/s`,
        Math.round(fired / SEEDS),
        late,
      ])
    }
    table(
      '216 particles dropped in a box, for 8 s, six times with small changes to where they start',
      [
        'way',
        'e',
        'nothing bounces below',
        'most energy against the start',
        'runs calm in the last 2 s (all under 5 cm/s)',
        'fastest in the last 2 s, worst run',
        'bounces fired, mean',
        'fired in the last 2 s, all runs',
      ],
      rows,
    )
  },
}

const asked = process.argv.slice(2)
for (const [name, scene] of Object.entries(SCENES))
  if (asked.length === 0 || asked.includes(name)) scene()
