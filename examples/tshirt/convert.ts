// The converter (chapter 081): from a 3D model of a garment to a cloth of particles, as chapter 080
// found it must be done. One particle per vertex, once the vertices in one place are welded into
// one. A spring along every edge of a triangle. A spring against folding across every edge two
// triangles share, from the far corner of one to the far corner of the other (Ten Minute Physics,
// cloth). And the groups of springs that share no particle, found by the computer: each spring
// takes the first group where both its particles are still free.
//
// Each spring needs a rest length, the length at which it neither pulls nor pushes, and it can
// come from one of two shapes. 'model': the 3D shape as it was modelled, which the cloth then
// keeps, puffed up. 'pattern': the flat pieces it was cut from, the vt of the OBJ, which the cloth
// then goes back to, two pieces lying flat. A spring against folding across a seam joins two
// pieces: the pattern has no distance between them, and in 'pattern' that seam is left free to
// fold.

/** A spring: its two particles, its group, its rest length in meters, and whether it is against folding. */
export type Link = [a: number, b: number, group: number, rest: number, bend?: boolean]

/** A model as an OBJ file gives it, welded. */
export interface Model {
  /** Where each vertex is: three numbers each, in the file's units. */
  positions: Float32Array
  /** The triangles: three vertices each, counter-clockwise seen from outside. */
  triangles: Uint32Array
  /** The point of the flat pattern at each corner of each triangle (vt): two numbers per corner. */
  pattern?: Float32Array
  /** Which point of the pattern each corner names: where a seam joins two pieces, they differ. */
  patternIds?: Uint32Array
}

/**
 * Reads an OBJ file: its vertices (v), its points of the pattern (vt) and its faces (f), a face of
 * more than three corners cut into a fan of triangles. Normals and everything else are left out.
 */
export function parseObj(text: string): Model {
  const v: number[] = []
  const vt: number[] = []
  const triangles: number[] = []
  const patternIds: number[] = []
  for (const line of text.split('\n')) {
    const word = line.trim().split(/\s+/)
    if (word[0] === 'v') v.push(Number(word[1]), Number(word[2]), Number(word[3]))
    else if (word[0] === 'vt') vt.push(Number(word[1]), Number(word[2]))
    else if (word[0] === 'f') {
      // "7", "7/3" or "7/3/1": the vertex, the point of the pattern, the normal; from 1, or from
      // the end when negative
      const corners = word.slice(1).map((corner) => {
        const [p, t] = corner.split('/').map(Number)
        const at = (k: number, count: number) => (k < 0 ? count + k : k - 1)
        return [at(p, v.length / 3), t ? at(t, vt.length / 2) : -1]
      })
      for (let k = 1; k + 1 < corners.length; k++)
        for (const [p, t] of [corners[0], corners[k], corners[k + 1]]) {
          triangles.push(p)
          patternIds.push(t)
        }
    }
  }
  const hasPattern = vt.length > 0 && patternIds.every((t) => t >= 0)
  return {
    positions: Float32Array.from(v),
    triangles: Uint32Array.from(triangles),
    pattern: hasPattern
      ? Float32Array.from(patternIds.flatMap((t) => [vt[2 * t], vt[2 * t + 1]]))
      : undefined,
    patternIds: hasPattern ? Uint32Array.from(patternIds) : undefined,
  }
}

/**
 * Welds the vertices closer than `tolerance` into one, as three.js's mergeVertices does: a model
 * made for drawing keeps one vertex for each point of its texture, so along its seams it is cut.
 * Two vertices weld when they round to the same point of a grid `tolerance` wide: two on either
 * side of a line of that grid stay apart, which is enough for vertices that are in the very same
 * place. Triangles left with two corners in one vertex go.
 */
export function weld(model: Model, tolerance: number): Model {
  const { positions, triangles, pattern, patternIds } = model
  const kept = new Map<string, number>()
  const to: number[] = []
  const out: number[] = []
  for (let i = 0; i < positions.length / 3; i++) {
    const key = [0, 1, 2].map((c) => Math.round(positions[3 * i + c] / tolerance)).join()
    let j = kept.get(key)
    if (j === undefined) {
      j = out.length / 3
      kept.set(key, j)
      out.push(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2])
    }
    to.push(j)
  }
  const tris: number[] = []
  const corners: number[] = []
  for (let t = 0; t < triangles.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => to[triangles[3 * t + k]])
    if (a === b || b === c || c === a) continue
    tris.push(a, b, c)
    corners.push(3 * t, 3 * t + 1, 3 * t + 2)
  }
  return {
    positions: Float32Array.from(out),
    triangles: Uint32Array.from(tris),
    pattern:
      pattern && Float32Array.from(corners.flatMap((k) => [pattern[2 * k], pattern[2 * k + 1]])),
    patternIds: patternIds && Uint32Array.from(corners.map((k) => patternIds[k])),
  }
}

/** Which shape the springs keep: the model as it was modelled, or the flat pattern. */
export type RestShape = 'model' | 'pattern'

/** A model made into a cloth of particles. */
export interface Cloth {
  /** One particle per vertex: where it is in the model, three numbers each, in meters. */
  positions: Float32Array
  /** The model's triangles, to draw the cloth as a surface. */
  triangles: Uint32Array
  /** The springs, sorted by group. */
  links: Link[]
  /** How many groups, those of the edges first. */
  groups: number
  edgeGroups: number
  /** The typical edge at rest, the median, in meters. */
  typical: number
  /** The springs along an edge shorter at rest than a diameter: there, push and spring fight. */
  short: number
  /** Edges on a seam, and the springs against folding left out on one. */
  seams: number
  freeFolds: number
  /** For every particle, its neighbours along the edges and how far, at rest: to walk the cloth. */
  neighbours: [b: number, far: number][][]
}

const length3 = (p: Float32Array, a: number, b: number) =>
  Math.hypot(p[3 * a] - p[3 * b], p[3 * a + 1] - p[3 * b + 1], p[3 * a + 2] - p[3 * b + 2])

/**
 * The particles and springs of a model, for particles of this radius, with rest lengths from
 * `rest`. With 'pattern' the model must have one: a vt on every corner.
 */
export function convert(model: Model, rest: RestShape, radius: number): Cloth {
  const { positions, triangles, pattern, patternIds } = model
  const flat = rest === 'pattern' && pattern && patternIds ? { pattern, patternIds } : undefined
  if (rest === 'pattern' && !flat) throw new Error('This model has no pattern (vt) to rest on.')
  // How far apart two corners of the pattern are: corner k of triangle t is number 3 t + k.
  const flatFar = (j: number, k: number) =>
    flat
      ? Math.hypot(
          flat.pattern[2 * j] - flat.pattern[2 * k],
          flat.pattern[2 * j + 1] - flat.pattern[2 * k + 1],
        )
      : 0

  // Every edge once, with the triangles on it: for each one, which corner is its first end, its
  // second, and the corner across from it.
  type Side = { first: number; second: number; across: number }
  const edges = new Map<string, { a: number; b: number; sides: Side[] }>()
  for (let t = 0; t < triangles.length / 3; t++)
    for (let k = 0; k < 3; k++) {
      const [i, j, o] = [k, (k + 1) % 3, (k + 2) % 3].map((m) => 3 * t + m)
      const [a, b] = [triangles[i], triangles[j]]
      const key = a < b ? `${a},${b}` : `${b},${a}`
      let edge = edges.get(key)
      if (!edge) {
        edge = { a: Math.min(a, b), b: Math.max(a, b), sides: [] }
        edges.set(key, edge)
      }
      edge.sides.push(
        a < b ? { first: i, second: j, across: o } : { first: j, second: i, across: o },
      )
    }

  const stretched: [number, number, number][] = [] // a, b, rest
  const folds: [number, number, number][] = []
  let seams = 0
  let freeFolds = 0
  const linked = new Set<string>()
  for (const { a, b, sides } of edges.values()) {
    // The rest along the edge: in the pattern, the mean over its triangles, which agree when the
    // pieces were cut to be sewn.
    const along = flat
      ? sides.reduce((sum, s) => sum + flatFar(s.first, s.second), 0) / sides.length
      : length3(positions, a, b)
    stretched.push([a, b, along])
    linked.add(`${a},${b}`)
    if (sides.length !== 2) continue // a border, or an edge on three triangles or more
    const [s, u] = sides
    const seam =
      patternIds !== undefined &&
      (patternIds[s.first] !== patternIds[u.first] || patternIds[s.second] !== patternIds[u.second])
    if (seam) seams++
    const [c, d] = [triangles[s.across], triangles[u.across]]
    if (c === d) continue
    if (flat && seam) {
      freeFolds++
      continue
    }
    folds.push([c, d, flat ? flatFar(s.across, u.across) : length3(positions, c, d)])
  }
  // A spring against folding between two particles already joined by an edge would be a second
  // spring on one edge: it goes.
  const bends = folds.filter(([c, d]) => !linked.has(c < d ? `${c},${d}` : `${d},${c}`))

  // The groups: each spring in the first one where both its particles are free. The edges first,
  // so that they keep the fewest groups.
  const taken: Set<number>[] = []
  const place = (a: number, b: number) => {
    let g = 0
    while (taken[g]?.has(a) || taken[g]?.has(b)) g++
    taken[g] ??= new Set()
    taken[g].add(a).add(b)
    return g
  }
  const links: Link[] = stretched.map(([a, b, r]) => [a, b, place(a, b), r])
  const edgeGroups = taken.length
  for (const [c, d, r] of bends) links.push([c, d, place(c, d), r, true])
  links.sort((p, q) => p[2] - q[2])

  const lengths = stretched.map(([, , r]) => r).sort((p, q) => p - q)
  const neighbours: [number, number][][] = Array.from({ length: positions.length / 3 }, () => [])
  for (const [a, b, r] of stretched) {
    neighbours[a].push([b, r])
    neighbours[b].push([a, r])
  }
  return {
    positions,
    triangles,
    links,
    groups: taken.length,
    edgeGroups,
    typical: lengths[Math.floor(lengths.length / 2)] ?? 0,
    short: stretched.filter(([, , r]) => r < 2 * radius * 0.999).length,
    seams,
    freeFolds,
    neighbours,
  }
}

/**
 * How far each particle is from `from` walking along the edges at rest, for those within `reach`
 * meters (Dijkstra's shortest paths): the hand takes hold of what is near on the cloth, not what
 * is near in space, such as the back of a T-shirt under its front.
 */
export function walk(cloth: Cloth, from: number, reach: number): Map<number, number> {
  const far = new Map([[from, 0]])
  const open = [from]
  const distance = (i: number) => far.get(i) ?? Number.POSITIVE_INFINITY
  while (open.length) {
    // the nearest of those still open: a list is enough for the few hundred within reach
    let best = 0
    for (let k = 1; k < open.length; k++) if (distance(open[k]) < distance(open[best])) best = k
    const here = open.splice(best, 1)[0]
    for (const [next, step] of cloth.neighbours[here]) {
      const there = distance(here) + step
      if (there > reach || there >= distance(next)) continue
      if (!far.has(next)) open.push(next)
      far.set(next, there)
    }
  }
  return far
}
