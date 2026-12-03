// A short-sleeved T-shirt made the way a garment is made: two flat pieces cut from a pattern, front
// and back, sewn at the shoulders, along the sleeves and down the sides. Triangles of one size,
// from a net of triangles inside the outline (chapter 079).
// Run with: node docs/topics/tshirt-pattern.mjs <out.obj> [spacing in meters, default 0.025]
// v: the shirt in 3D, front at +z and back at -z, puffed apart; vt: the flat pattern, in meters
// (the rest shape). A vertex on a seam is one vertex, shared by the two pieces.
import { writeFileSync } from 'node:fs'

const out = process.argv[2] ?? 'tshirt.obj'
const h = Number(process.argv[3]) || 0.025

// The right half of the outline, from the middle of the hem round to the middle of the neck, in
// meters; the left half is its mirror. 'seam' edges are sewn to the other piece, 'open' are not.
const NECK_FRONT = 0.09 // how far the neckline drops at the front
const NECK_BACK = 0.025
function halfOutline(neckDrop) {
  const neck = []
  for (let k = 1; k <= 6; k++) {
    const a = (k / 6) * (Math.PI / 2)
    neck.push([0.09 * Math.cos(a), 0.7 - neckDrop * Math.sin(a)]) // a quarter ellipse to the middle
  }
  return [
    { to: [0.26, 0], kind: 'open' }, // hem, from [0, 0]
    { to: [0.26, 0.46], kind: 'seam' }, // side
    { to: [0.4, 0.4], kind: 'seam' }, // under the sleeve
    { to: [0.45, 0.55], kind: 'open' }, // sleeve opening
    { to: [0.21, 0.67], kind: 'seam' }, // top of the sleeve
    { to: [0.09, 0.7], kind: 'seam' }, // shoulder
    ...neck.map((p) => ({ to: p, kind: 'open' })), // neckline, ends at [0, 0.7 - drop]
  ]
}

/** The whole outline as points every ~h, each with the kind of the edge it starts. */
function outline(neckDrop) {
  const half = halfOutline(neckDrop)
  // right half from [0,0], then the left half back down, mirrored
  const right = [[0, 0], ...half.map((e) => e.to)]
  const kinds = half.map((e) => e.kind)
  const corners = [...right]
  const cornerKinds = [...kinds]
  for (let k = right.length - 2; k >= 1; k--) {
    corners.push([-right[k][0], right[k][1]])
    cornerKinds.push(kinds[k]) // edge from mirrored k to mirrored k-1 has the kind of edge k-1->k
  }
  cornerKinds.push(kinds[0])
  // closing edge from the last mirrored point back to [0,0] is the hem's left half
  const pts = []
  for (let k = 0; k < corners.length; k++) {
    const a = corners[k]
    const b = corners[(k + 1) % corners.length]
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / h))
    for (let s = 0; s < n; s++) {
      const t = s / n
      pts.push({
        p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        kind: cornerKinds[k],
        prevKind: cornerKinds[(k - 1 + corners.length) % corners.length],
        corner: s === 0,
      })
    }
  }
  return pts
}

const inside = (poly, [x, y]) => {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i],
      [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
const segDist = ([px, py], [ax, ay], [bx, by]) => {
  const dx = bx - ax,
    dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}
const polyDist = (poly, p) => {
  let d = Infinity
  for (let i = 0; i < poly.length; i++)
    d = Math.min(d, segDist(p, poly[i], poly[(i + 1) % poly.length]))
  return d
}

/** Bowyer-Watson Delaunay triangulation of 2D points. */
function delaunay(pts) {
  const n = pts.length
  const P = [...pts, [-10, -10], [10, -10], [0, 10]]
  let tris = [[n, n + 1, n + 2]]
  const circ = ([a, b, c]) => {
    const [ax, ay] = P[a],
      [bx, by] = P[b],
      [cx, cy] = P[c]
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
    const ux =
      ((ax * ax + ay * ay) * (by - cy) +
        (bx * bx + by * by) * (cy - ay) +
        (cx * cx + cy * cy) * (ay - by)) /
      d
    const uy =
      ((ax * ax + ay * ay) * (cx - bx) +
        (bx * bx + by * by) * (ax - cx) +
        (cx * cx + cy * cy) * (bx - ax)) /
      d
    return [ux, uy, (ax - ux) ** 2 + (ay - uy) ** 2]
  }
  let circles = tris.map(circ)
  for (let i = 0; i < n; i++) {
    const [x, y] = P[i]
    const bad = []
    const keep = []
    const keepC = []
    tris.forEach((t, k) => {
      const [ux, uy, r2] = circles[k]
      if ((x - ux) ** 2 + (y - uy) ** 2 < r2) bad.push(t)
      else {
        keep.push(t)
        keepC.push(circles[k])
      }
    })
    const count = new Map()
    for (const t of bad)
      for (let e = 0; e < 3; e++) {
        const a = t[e],
          b = t[(e + 1) % 3]
        const key = a < b ? `${a},${b}` : `${b},${a}`
        count.set(key, (count.get(key) ?? 0) + 1)
      }
    for (const t of bad)
      for (let e = 0; e < 3; e++) {
        const a = t[e],
          b = t[(e + 1) % 3]
        if (count.get(a < b ? `${a},${b}` : `${b},${a}`) === 1) {
          const nt = [a, b, i]
          keep.push(nt)
          keepC.push(circ(nt))
        }
      }
    tris = keep
    circles = keepC
  }
  return tris.filter((t) => t.every((v) => v < n))
}

/** One piece: its points (outline first, then inside) and triangles, counter-clockwise. */
function piece(neckDrop) {
  const rim = outline(neckDrop)
  const poly = rim.map((r) => r.p)
  const pts = [...poly]
  const rowH = (h * Math.sqrt(3)) / 2
  for (let r = 0, y = rowH / 2; y < 0.75; r++, y += rowH)
    for (let x = -0.5 + (r % 2) * (h / 2); x < 0.5; x += h)
      if (inside(poly, [x, y]) && polyDist(poly, [x, y]) > 0.6 * h) pts.push([x, y])
  const tris = delaunay(pts).filter((t) => {
    const c = [0, 1].map((k) => (pts[t[0]][k] + pts[t[1]][k] + pts[t[2]][k]) / 3)
    return inside(poly, c)
  })
  for (const t of tris) {
    const [a, b, c] = t.map((i) => pts[i])
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0)
      [t[1], t[2]] = [t[2], t[1]]
  }
  // a rim point is on a seam when the edge before it or after it is sewn and it is not on an
  // opening's inside (the ends of a seam are sewn too)
  const sewn = rim.map((r) => r.kind === 'seam' || (r.corner && r.prevKind === 'seam'))
  return { pts, tris, rimCount: rim.length, sewn }
}

const front = piece(NECK_FRONT)
const back = piece(NECK_BACK)

// vertices: all of the front; of the back, the ones not on a seam (those are the front's)
const key = ([x, y]) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)}`
const frontSeam = new Map()
front.pts.forEach((p, i) => {
  if (i < front.rimCount && front.sewn[i]) frontSeam.set(key(p), i)
})
const flat = [...front.pts]
const side = front.pts.map(() => 1)
const backIndex = back.pts.map((p, i) => {
  if (i < back.rimCount && back.sewn[i] && frontSeam.has(key(p))) return frontSeam.get(key(p))
  flat.push(p)
  side.push(-1)
  return flat.length - 1
})
const seamPts = [...frontSeam.keys()].map((k) => k.split(',').map((v) => Number(v) / 1e5))
const tris = [
  ...front.tris,
  ...back.tris.map(([a, b, c]) => [backIndex[a], backIndex[c], backIndex[b]]), // facing -z
]

// puffed: away from the seams, up to 4 cm on each side
const pos = flat.map((p, i) => {
  let d = Infinity
  for (const s of seamPts) d = Math.min(d, Math.hypot(p[0] - s[0], p[1] - s[1]))
  const puff = Math.min(0.04, 0.6 * d)
  return [p[0], p[1], side[i] * puff]
})

let obj = `# A short-sleeved T-shirt: front and back pieces sewn at shoulders, sleeves and sides.\n`
obj += `# Spacing ${h} m. v: 3D, puffed; vt: the flat pattern in meters (the rest shape).\n`
obj += `# ${pos.length} vertices, ${tris.length} triangles, ${frontSeam.size} on seams.\n`
for (const p of pos) obj += `v ${p.map((x) => x.toFixed(5)).join(' ')}\n`
for (const p of flat) obj += `vt ${p.map((x) => x.toFixed(5)).join(' ')}\n`
for (const t of tris) obj += `f ${t.map((i) => `${i + 1}/${i + 1}`).join(' ')}\n`
writeFileSync(out, obj)
console.log(
  `${out}: ${pos.length} vertices, ${tris.length} triangles, ${frontSeam.size} on seams (front ${front.pts.length}, back ${back.pts.length})`,
)
