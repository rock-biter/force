// What a 3D model of a cloth looks like to a cloth of particles: one particle per vertex, a link per
// edge (chapter 079). Reads a .gltf (+ .bin) or an .obj, prints one block of numbers per file.
// Run with: node docs/topics/mesh-to-cloth.mjs <file> [<file> ...]
//
// The models of the chapter are not in git: library/models/README.md says where each one comes
// from. The diameter is taken as the median edge. "3D / pattern length" means something only when
// vt holds the flat pattern, as in the Berkeley files without -m or -w and in tshirt-pattern.mjs.
// Node transforms of a glTF are ignored: check the size by eye.
import { readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

function loadGltf(file) {
  const gltf = JSON.parse(readFileSync(file, 'utf8'))
  const buffers = gltf.buffers.map((b) => readFileSync(join(dirname(file), b.uri)))
  const read = (index, comps) => {
    const acc = gltf.accessors[index]
    const view = gltf.bufferViews[acc.bufferView]
    const buf = buffers[view.buffer]
    const offset = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0)
    const out = new Float64Array(acc.count * comps)
    const dv = new DataView(buf.buffer, buf.byteOffset)
    const get = {
      5126: (o) => dv.getFloat32(o, true),
      5125: (o) => dv.getUint32(o, true),
      5123: (o) => dv.getUint16(o, true),
      5121: (o) => dv.getUint8(o),
    }[acc.componentType]
    const size = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[acc.componentType]
    const step = view.byteStride ?? size * comps
    for (let i = 0; i < acc.count; i++)
      for (let c = 0; c < comps; c++) out[i * comps + c] = get(offset + i * step + c * size)
    return out
  }
  // every primitive of every mesh, each one's vertices after the last (node transforms ignored:
  // the scale is checked by eye on the bounding box)
  const pos = []
  const tri = []
  for (const mesh of gltf.meshes)
    for (const prim of mesh.primitives) {
      const base = pos.length / 3
      const p = read(prim.attributes.POSITION, 3)
      for (const x of p) pos.push(x)
      const n = p.length / 3
      const idx = prim.indices !== undefined ? read(prim.indices, 1) : [...Array(n).keys()]
      for (const i of idx) tri.push(base + i)
    }
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri) }
}

function loadObj(file) {
  const pos = []
  const tri = []
  const uv = [] // vt: with garments made from a pattern, where each corner lies on the flat pattern
  const triUv = []
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const t = line.trim().split(/\s+/)
    if (t[0] === 'v') pos.push(+t[1], +t[2], +t[3])
    else if (t[0] === 'vt') uv.push(+t[1], +t[2])
    else if (t[0] === 'f') {
      const ids = t.slice(1).map((s) => {
        const k = parseInt(s.split('/')[0], 10)
        return k < 0 ? pos.length / 3 + k : k - 1
      })
      const uvs = t.slice(1).map((s) => parseInt(s.split('/')[1], 10) - 1)
      for (let k = 1; k + 1 < ids.length; k++) {
        tri.push(ids[0], ids[k], ids[k + 1]) // fan: quads -> 2 triangles
        triUv.push(uvs[0], uvs[k], uvs[k + 1])
      }
    }
  }
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri), uv, triUv }
}

const len = (p, a, b) =>
  Math.hypot(p[3 * a] - p[3 * b], p[3 * a + 1] - p[3 * b + 1], p[3 * a + 2] - p[3 * b + 2])
const pct = (x, n) => `${((100 * x) / n).toFixed(1)}%`
const q = (sorted, f) => sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))]
const fmt = (x) =>
  Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 1 ? x.toFixed(2) : x.toPrecision(3)

/** Vertices at the same place (within tol) get one name: how a seam is closed. */
function weld(pos, tri, tol) {
  const n = pos.length / 3
  const cell = new Map()
  const to = new Int32Array(n)
  let kept = 0
  const key = (x, y, z) => `${Math.round(x / tol)},${Math.round(y / tol)},${Math.round(z / tol)}`
  for (let i = 0; i < n; i++) {
    const k = key(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2])
    if (cell.has(k)) to[i] = cell.get(k)
    else {
      cell.set(k, kept)
      to[i] = kept++
    }
  }
  const p = new Float64Array(kept * 3)
  for (let i = 0; i < n; i++) p.set(pos.subarray(3 * i, 3 * i + 3), 3 * to[i])
  const t = []
  let dropped = 0
  for (let f = 0; f < tri.length; f += 3) {
    const a = to[tri[f]],
      b = to[tri[f + 1]],
      c = to[tri[f + 2]]
    if (a === b || b === c || a === c) dropped++
    else t.push(a, b, c)
  }
  return { pos: p, tri: Uint32Array.from(t), dropped }
}

function edgesOf(tri) {
  const map = new Map() // "a,b" -> triangles on it
  for (let f = 0; f < tri.length; f += 3)
    for (let k = 0; k < 3; k++) {
      const a = tri[f + k],
        b = tri[f + ((k + 1) % 3)]
      const key = a < b ? `${a},${b}` : `${b},${a}`
      map.set(key, (map.get(key) ?? 0) + 1)
    }
  return [...map].map(([k, count]) => [...k.split(',').map(Number), count])
}

function pieces(n, tri) {
  const up = Int32Array.from({ length: n }, (_, i) => i)
  const find = (i) => {
    while (up[i] !== i) i = up[i]
    return i
  }
  for (let f = 0; f < tri.length; f += 3) {
    up[find(tri[f])] = find(tri[f + 1])
    up[find(tri[f + 1])] = find(tri[f + 2])
  }
  const used = new Set(tri)
  return new Set([...used].map(find)).size
}

/** First-fit: each link takes the first group where neither end is taken yet. */
function groups(links) {
  const taken = [] // per group, a Set of particles
  for (const [a, b] of links) {
    let g = 0
    while (taken[g] && (taken[g].has(a) || taken[g].has(b))) g++
    if (!taken[g]) taken[g] = new Set()
    taken[g].add(a).add(b)
  }
  return taken.length
}

function report(file) {
  const raw = file.endsWith('.obj') ? loadObj(file) : loadGltf(file)
  const n0 = raw.pos.length / 3
  // bounding box
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < n0; i++)
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], raw.pos[3 * i + c])
      hi[c] = Math.max(hi[c], raw.pos[3 * i + c])
    }
  const size = hi.map((h, c) => h - lo[c])
  const diag = Math.hypot(...size)
  const w = weld(raw.pos, raw.tri, diag * 1e-6)
  const { pos, tri } = w
  const n = pos.length / 3
  const edges = edgesOf(tri)
  const lens = edges.map(([a, b]) => len(pos, a, b)).sort((x, y) => x - y)
  const med = q(lens, 0.5)
  const open = edges.filter((e) => e[2] === 1).length
  const shared3 = edges.filter((e) => e[2] > 2).length
  // valence
  const deg = new Uint32Array(n)
  for (const [a, b] of edges) {
    deg[a]++
    deg[b]++
  }
  let maxDeg = 0
  for (const d of deg) maxDeg = Math.max(maxDeg, d)
  // skinny triangles: longest edge / shortest edge
  let skinny = 0
  const T = tri.length / 3
  for (let f = 0; f < tri.length; f += 3) {
    const e = [
      len(pos, tri[f], tri[f + 1]),
      len(pos, tri[f + 1], tri[f + 2]),
      len(pos, tri[f + 2], tri[f]),
    ]
    if (Math.max(...e) > 3 * Math.min(...e)) skinny++
  }
  // a particle per vertex with a diameter as long as the median edge
  const short = lens.filter((l) => l < 0.75 * med).length
  const long = lens.filter((l) => l > 1.5 * med).length
  const hole = lens.filter((l) => l > 2 * med).length
  const links = edges.map(([a, b]) => [a, b])
  // a second layer: a vertex closer than 3 median edges to one that is more than 4 edges away
  // along the mesh (the other side of a garment's thickness, or a fold)
  const near = new Map()
  const R = 3 * med
  const ck = (x, y, z) => `${Math.floor(x / R)},${Math.floor(y / R)},${Math.floor(z / R)}`
  for (let i = 0; i < n; i++) {
    const k = ck(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2])
    if (!near.has(k)) near.set(k, [])
    near.get(k).push(i)
  }
  const adj = Array.from({ length: n }, () => [])
  for (const [a, b] of edges) {
    adj[a].push(b)
    adj[b].push(a)
  }
  let layered = 0
  const gaps = []
  for (let i = 0; i < n; i++) {
    const ring = new Set([i])
    let front = [i]
    for (let d = 0; d < 4; d++) {
      const next = []
      for (const v of front)
        for (const u of adj[v])
          if (!ring.has(u)) {
            ring.add(u)
            next.push(u)
          }
      front = next
    }
    const cx = Math.floor(pos[3 * i] / R),
      cy = Math.floor(pos[3 * i + 1] / R),
      cz = Math.floor(pos[3 * i + 2] / R)
    let best = Infinity
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of near.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? [])
            if (!ring.has(j)) best = Math.min(best, len(pos, i, j))
    if (best < R) {
      layered++
      gaps.push(best)
    }
  }
  gaps.sort((x, y) => x - y)
  // against the flat pattern: how much longer each edge is in 3D than where it was cut
  let stretch = ''
  if (raw.uv?.length && raw.triUv.every((k) => k >= 0)) {
    const r = []
    for (let f = 0; f < raw.tri.length; f += 3)
      for (let k = 0; k < 3; k++) {
        const a = raw.tri[f + k],
          b = raw.tri[f + ((k + 1) % 3)]
        const ua = raw.triUv[f + k],
          ub = raw.triUv[f + ((k + 1) % 3)]
        const flat = Math.hypot(
          raw.uv[2 * ua] - raw.uv[2 * ub],
          raw.uv[2 * ua + 1] - raw.uv[2 * ub + 1],
        )
        if (flat > 0) r.push(len(raw.pos, a, b) / flat)
      }
    r.sort((x, y) => x - y)
    stretch = `3D / pattern length    10% ${fmt(q(r, 0.1))}  median ${fmt(q(r, 0.5))}  90% ${fmt(q(r, 0.9))}  max ${fmt(r.at(-1))}`
  }
  console.log(`\n${basename(file)}`)
  console.log(`  size (file units)      ${size.map(fmt).join(' x ')}`)
  console.log(`  vertices / triangles   ${n0} / ${T + w.dropped}`)
  console.log(
    `  same place, two names  ${n0 - n} vertices (${pct(n0 - n, n0)}) -> pieces before ${pieces(n0, raw.tri)}, after welding ${pieces(n, tri)}`,
  )
  console.log(
    `  open edges (border)    ${open} of ${edges.length}; edges on 3+ triangles ${shared3}`,
  )
  console.log(
    `  edge length            min ${fmt(lens[0])}  10% ${fmt(q(lens, 0.1))}  median ${fmt(med)}  90% ${fmt(q(lens, 0.9))}  max ${fmt(lens.at(-1))}  (max/min ${fmt(lens.at(-1) / lens[0])})`,
  )
  console.log(
    `  diameter = median:     ${pct(short, lens.length)} edges < 0.75 d (push fights spring), ${pct(long, lens.length)} > 1.5 d, ${pct(hole, lens.length)} > 2 d (a grain passes)`,
  )
  console.log(`  skinny triangles       ${pct(skinny, T)} with longest edge > 3 x shortest`)
  console.log(
    `  most links on a vertex ${maxDeg}; groups for the edge links (first fit) ${groups(links)}`,
  )
  if (stretch) console.log(`  ${stretch}`)
  console.log(
    `  second layer           ${pct(layered, n)} of vertices have one within 3 d` +
      (gaps.length
        ? `, median gap ${fmt(gaps[gaps.length >> 1])} (${fmt(gaps[gaps.length >> 1] / med)} d)`
        : ''),
  )
}

for (const f of process.argv.slice(2)) report(f)
