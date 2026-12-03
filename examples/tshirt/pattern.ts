// A short-sleeved T-shirt made the way a garment is made: two flat pieces cut from a pattern, front
// and back, sewn at the shoulders, along the sleeves and down the sides (chapter 080). Each piece
// is filled with triangles as wide as `spacing`, from a net of triangles inside its outline, so
// the same T-shirt can be made with a finer net or a coarser one: 70 cm tall whatever the spacing.
//
// The shirt in 3D has its front at +z and its back at -z, puffed apart, up to 4 cm on each side
// away from the seams. The flat pattern, in meters, is where the springs can take their rest. A
// vertex on a seam is one vertex, shared by the two pieces, with a point of the pattern on each, as
// in the Berkeley files: an edge whose two triangles name different points is on a seam.
//
// No runtime imports, so that node can run docs/topics/tshirt-pattern.mjs on this file as it is.

import type { Model } from './convert.js'

type Point = [number, number]
type Kind = 'open' | 'seam'

// The right half of the outline, from the middle of the hem round to the middle of the neck, in
// meters; the left half is its mirror. 'seam' edges are sewn to the other piece, 'open' are not.
const NECK_FRONT = 0.09 // how far the neckline drops at the front
const NECK_BACK = 0.025
function halfOutline(neckDrop: number): { to: Point; kind: Kind }[] {
  const neck: Point[] = []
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
    ...neck.map((p) => ({ to: p, kind: 'open' as Kind })), // neckline, ends at [0, 0.7 - drop]
  ]
}

interface RimPoint {
  p: Point
  kind: Kind // of the edge it starts
  prevKind: Kind // of the edge it ends
  corner: boolean
}

/** The whole outline as points every ~h, each with the kind of the edge it starts. */
function outline(neckDrop: number, h: number): RimPoint[] {
  const half = halfOutline(neckDrop)
  // right half from [0,0], then the left half back down, mirrored
  const right: Point[] = [[0, 0], ...half.map((e) => e.to)]
  const kinds = half.map((e) => e.kind)
  const corners = [...right]
  const cornerKinds = [...kinds]
  for (let k = right.length - 2; k >= 1; k--) {
    corners.push([-right[k][0], right[k][1]])
    cornerKinds.push(kinds[k]) // edge from mirrored k to mirrored k-1 has the kind of edge k-1->k
  }
  cornerKinds.push(kinds[0]) // the closing edge, back to [0,0], is the hem's left half
  const pts: RimPoint[] = []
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

function inside(poly: Point[], [x, y]: Point): boolean {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
function segDist([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}
function polyDist(poly: Point[], p: Point): number {
  let d = Number.POSITIVE_INFINITY
  for (let i = 0; i < poly.length; i++)
    d = Math.min(d, segDist(p, poly[i], poly[(i + 1) % poly.length]))
  return d
}

/** Bowyer-Watson Delaunay triangulation of 2D points. */
function delaunay(pts: Point[]): number[][] {
  const n = pts.length
  const P: Point[] = [...pts, [-10, -10], [10, -10], [0, 10]]
  const circ = ([a, b, c]: number[]): [number, number, number] => {
    const [ax, ay] = P[a]
    const [bx, by] = P[b]
    const [cx, cy] = P[c]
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
  let tris = [[n, n + 1, n + 2]]
  let circles = tris.map(circ)
  for (let i = 0; i < n; i++) {
    const [x, y] = P[i]
    const bad: number[][] = []
    const keep: number[][] = []
    const keepC: [number, number, number][] = []
    tris.forEach((t, k) => {
      const [ux, uy, r2] = circles[k]
      if ((x - ux) ** 2 + (y - uy) ** 2 < r2) bad.push(t)
      else {
        keep.push(t)
        keepC.push(circles[k])
      }
    })
    const edgeKey = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`)
    const count = new Map<string, number>()
    for (const t of bad)
      for (let e = 0; e < 3; e++) {
        const key = edgeKey(t[e], t[(e + 1) % 3])
        count.set(key, (count.get(key) ?? 0) + 1)
      }
    for (const t of bad)
      for (let e = 0; e < 3; e++) {
        const a = t[e]
        const b = t[(e + 1) % 3]
        if (count.get(edgeKey(a, b)) === 1) {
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
function piece(neckDrop: number, h: number) {
  const rim = outline(neckDrop, h)
  const poly = rim.map((r) => r.p)
  const pts: Point[] = [...poly]
  const rowH = (h * Math.sqrt(3)) / 2
  for (let r = 0, y = rowH / 2; y < 0.75; r++, y += rowH)
    for (let x = -0.5 + (r % 2) * (h / 2); x < 0.5; x += h)
      if (inside(poly, [x, y]) && polyDist(poly, [x, y]) > 0.6 * h) pts.push([x, y])
  const tris = delaunay(pts).filter((t) => {
    const c: Point = [0, 1].map((k) => (pts[t[0]][k] + pts[t[1]][k] + pts[t[2]][k]) / 3) as Point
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

/** The T-shirt, with the points of its pattern apart, in the order the OBJ file lists them (vt). */
export interface Shirt extends Model {
  pattern: Float32Array
  patternIds: Uint32Array
  /** The points of the pattern, two numbers each: those of the front piece, then of the back. */
  points: Float32Array
  /** How many vertices are on a seam. */
  sewn: number
}

/** A T-shirt with triangles about `spacing` meters wide. */
export function tshirt(spacing: number): Shirt {
  const front = piece(NECK_FRONT, spacing)
  const back = piece(NECK_BACK, spacing)

  // vertices: all of the front; of the back, the ones not on a seam (those are the front's)
  const key = ([x, y]: Point) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)}`
  const frontSeam = new Map<string, number>()
  front.pts.forEach((p, i) => {
    if (i < front.rimCount && front.sewn[i]) frontSeam.set(key(p), i)
  })
  const flat: Point[] = [...front.pts]
  const side = front.pts.map(() => 1)
  const backIndex = back.pts.map((p, i) => {
    const shared = i < back.rimCount && back.sewn[i] ? frontSeam.get(key(p)) : undefined
    if (shared !== undefined) return shared
    flat.push(p)
    side.push(-1)
    return flat.length - 1
  })
  const seamPts = [...frontSeam.keys()].map((k) => k.split(',').map((v) => Number(v) / 1e5))

  // puffed: away from the seams, up to 4 cm on each side
  const positions = new Float32Array(flat.length * 3)
  flat.forEach((p, i) => {
    let d = Number.POSITIVE_INFINITY
    for (const s of seamPts) d = Math.min(d, Math.hypot(p[0] - s[0], p[1] - s[1]))
    positions.set([p[0], p[1], side[i] * Math.min(0.04, 0.6 * d)], i * 3)
  })

  // The triangles, and for each corner its point of the pattern: the front's own, and the back's
  // after the front's. The back's triangles are turned over, to face -z.
  const back0 = front.pts.length
  const triangles: number[] = []
  const patternIds: number[] = []
  for (const [a, b, c] of front.tris) {
    triangles.push(a, b, c)
    patternIds.push(a, b, c)
  }
  for (const [a, b, c] of back.tris) {
    triangles.push(backIndex[a], backIndex[c], backIndex[b])
    patternIds.push(back0 + a, back0 + c, back0 + b)
  }
  const points = Float32Array.from([...front.pts, ...back.pts].flat())
  return {
    positions,
    triangles: Uint32Array.from(triangles),
    pattern: Float32Array.from(patternIds.flatMap((t) => [points[2 * t], points[2 * t + 1]])),
    patternIds: Uint32Array.from(patternIds),
    points,
    sewn: frontSeam.size,
  }
}

/** The T-shirt as an OBJ file: v in 3D, vt on the pattern, f naming both. */
export function toObj(shirt: Shirt, spacing: number): string {
  const { positions, points, triangles, patternIds } = shirt
  const lines = [
    '# A short-sleeved T-shirt: front and back pieces sewn at shoulders, sleeves and sides.',
    `# Spacing ${spacing} m. v: 3D, puffed; vt: the flat pattern in meters (the rest shape), the front`,
    '# piece first, then the back: a vertex on a seam has one vt on each.',
    `# ${positions.length / 3} vertices, ${triangles.length / 3} triangles, ${shirt.sewn} on seams.`,
  ]
  const fixed = (x: number) => x.toFixed(5)
  for (let i = 0; i < positions.length; i += 3)
    lines.push(`v ${[...positions.subarray(i, i + 3)].map(fixed).join(' ')}`)
  for (let i = 0; i < points.length; i += 2)
    lines.push(`vt ${[...points.subarray(i, i + 2)].map(fixed).join(' ')}`)
  for (let k = 0; k < triangles.length; k += 3)
    lines.push(
      `f ${[0, 1, 2].map((m) => `${triangles[k + m] + 1}/${patternIds[k + m] + 1}`).join(' ')}`,
    )
  return `${lines.join('\n')}\n`
}
