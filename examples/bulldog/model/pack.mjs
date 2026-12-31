// The model of the bulldog, step 4.
// All as one GLB: the skin with what the page needs to move it, the eyes, the teeth, and the
// closed surface of a lip, which is the shape of a soft body.
import { readFileSync, writeFileSync } from 'node:fs'
import { net } from './net.mjs'
import { eye, lip, nose, skin, softness, step, tooth } from './sculpt.ts'

const buf = (n, T) => {
  const b = readFileSync(n)
  return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}
const grad = (f, p, e = 0.002) => {
  const g = [0, 1, 2].map((k) => {
    const a = [...p],
      b = [...p]
    a[k] += e
    b[k] -= e
    return f(a) - f(b)
  })
  const l = Math.hypot(...g) || 1
  return g.map((v) => v / l)
}
const zup = buf('work/light.points', Float32Array),
  from = buf('work/flat.from', Int32Array),
  uv = buf('work/flat.points', Float32Array),
  corner = buf('work/flat.corners', Int32Array)
const n = from.length,
  P = new Float32Array(n * 3),
  N = new Float32Array(n * 3),
  U = new Float32Array(n * 2),
  D = new Float32Array(n * 4)
for (let i = 0; i < n; i++) {
  const k = from[i],
    p = [zup[k * 3], zup[k * 3 + 2], -zup[k * 3 + 1]],
    g = grad(skin, p)
  P.set(p, i * 3)
  N.set(g, i * 3)
  U.set([uv[i * 2], uv[i * 2 + 1]], i * 2)
  // how much light is lost in folds: what a few steps along the normal find in the way
  let lost = 0
  for (const d of [0.015, 0.03, 0.06, 0.12, 0.2])
    lost += Math.max(0, d - skin([p[0] + g[0] * d, p[1] + g[1] * d, p[2] + g[2] * d])) / d
  const dark = Math.max(1 - step(0.0, 0.012, nose(p)), 0) // the nose is black
  D.set(
    [softness(p), step(-0.72, -0.32, p[1] + 0.12 * p[2]), 1 - 0.8 * Math.min(lost / 4, 1), dark],
    i * 4,
  )
}
const quads = (f, ...rest) => {
  const s = net(f, ...rest)
  const t = []
  for (let i = 0; i < s.quads.length; i += 4)
    t.push(s.quads[i], s.quads[i + 1], s.quads[i + 2], s.quads[i], s.quads[i + 2], s.quads[i + 3])
  const N = new Float32Array(s.points.length)
  for (let i = 0; i < N.length; i += 3)
    N.set(grad(f, [s.points[i], s.points[i + 1], s.points[i + 2]]), i)
  return { POSITION: s.points, NORMAL: N, index: Uint32Array.from(t) }
}
const parts = {
  skin: { POSITION: P, NORMAL: N, TEXCOORD_0: U, _DOG: D, index: Uint32Array.from(corner) },
  eyes: quads(eye, [-0.3, 0, 0.27], [0.3, 0.2, 0.46], 0.013),
  teeth: quads(tooth, [-0.12, -0.3, 0.42], [0.12, -0.12, 0.53], 0.006),
  lip: quads(lip, [-0.02, -0.5, -0.05], [0.46, 0.12, 0.68], 0.018),
}
const chunks = [],
  views = [],
  accessors = [],
  meshes = [],
  nodes = []
let size = 0
const put = (array, type, target) => {
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength),
    pad = (4 - (bytes.length % 4)) % 4
  views.push({ buffer: 0, byteOffset: size, byteLength: bytes.length, target })
  chunks.push(bytes, Buffer.alloc(pad))
  size += bytes.length + pad
  const wide = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type],
    a = {
      bufferView: views.length - 1,
      componentType: array instanceof Uint16Array ? 5123 : 5126,
      count: array.length / wide,
      type,
    }
  if (type === 'VEC3') {
    a.min = [0, 1, 2].map((k) => array.reduce((m, v, i) => (i % 3 === k ? Math.min(m, v) : m), 1e9))
    a.max = [0, 1, 2].map((k) =>
      array.reduce((m, v, i) => (i % 3 === k ? Math.max(m, v) : m), -1e9),
    )
  }
  accessors.push(a)
  return accessors.length - 1
}
for (const [name, { index, ...attributes }] of Object.entries(parts)) {
  const of = {}
  for (const [k, v] of Object.entries(attributes))
    of[k] = put(
      v,
      { 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' }[k === 'TEXCOORD_0' ? 2 : k === '_DOG' ? 4 : 3],
      34962,
    )
  meshes.push({
    name,
    primitives: [{ attributes: of, indices: put(Uint16Array.from(index), 'SCALAR', 34963) }],
  })
  nodes.push({ name, mesh: meshes.length - 1 })
  console.log(name, attributes.POSITION.length / 3, 'points', index.length / 3, 'triangles')
}
const json = Buffer.from(
  JSON.stringify({
    asset: { version: '2.0', generator: 'examples/bulldog/model' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: size }],
  }),
)
const jp = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]),
  bin = Buffer.concat(chunks)
const head = Buffer.alloc(20)
head.write('glTF', 0)
head.writeUInt32LE(2, 4)
head.writeUInt32LE(28 + jp.length + bin.length, 8)
head.writeUInt32LE(jp.length, 12)
head.write('JSON', 16)
const bh = Buffer.alloc(8)
bh.writeUInt32LE(bin.length, 0)
bh.write('BIN\0', 4)
writeFileSync('../bulldog.glb', Buffer.concat([head, jp, bh, bin]))
console.log('bulldog.glb', Math.round((28 + jp.length + bin.length) / 1024), 'kB')
