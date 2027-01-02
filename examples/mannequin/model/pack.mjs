// One gzip stream per size, containing Meshopt buffers. The order and
// quantization here match ../load.ts. The physics surface keeps its floats.
import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { MeshoptEncoder as encoder } from 'meshoptimizer/encoder'

await encoder.ready

const bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
const stream = (a, stride) =>
  encoder.encodeVertexBufferLevel(bytes(a), a.byteLength / stride, stride, 3)
const triangles = (indices) =>
  encoder.encodeIndexBuffer(bytes(Uint16Array.from(indices)), indices.length, 2)

/**
 * The same mesh with its triangles, and then its points, in the order that packs best: neighbours
 * close to each other. `mesh`: the triangles in `index`, and arrays with some numbers a point.
 */
function ordered({ index, ...arrays }) {
  const triangles = Uint32Array.from(index)
  const count = arrays.POSITION.length / 3
  const [places, used] = encoder.reorderMesh(triangles, true, true)
  const moved = { index: triangles }
  for (const [name, from] of Object.entries(arrays)) {
    const size = from.length / count
    const to = new from.constructor(used * size)
    places.forEach((place, i) => {
      if (place !== 0xffffffff) to.set(from.subarray(i * size, (i + 1) * size), place * size)
    })
    moved[name] = to
  }
  return moved
}

export function pack(path, skinAsMade, fleshAsMade, grid) {
  const { POSITION, NORMAL, TEXCOORD_0, _BUST, index } = ordered(skinAsMade)
  const flesh = ordered(fleshAsMade)
  const count = POSITION.length / 3
  const unique = new Map()
  const rows = []
  const normals = []
  const refs = new Int16Array(count + (count % 2))
  const uv = new Int16Array(count * 2)
  for (let i = 0; i < count; i++) {
    const [x, y, z] = POSITION.subarray(i * 3, i * 3 + 3)
    const side = x < 0 ? -1 : 1
    const key = [Math.abs(x), y, z].join()
    if (!unique.has(key)) {
      unique.set(key, unique.size + 1)
      const weight = _BUST[2 * i]
      const softness = weight === 0 ? 0 : Math.max(1, Math.round(weight * 255))
      const light = Math.round(_BUST[2 * i + 1] * 255)
      rows.push(
        Math.round(Math.abs(x) * 20000),
        Math.round(y * 20000),
        Math.round(z * 20000),
        softness | (light << 8),
      )
      normals.push(side * NORMAL[i * 3], NORMAL[i * 3 + 1], NORMAL[i * 3 + 2], 0)
    }
    refs[i] = side * unique.get(key)
    // The flattening tool separates charts by 5 m. Translate each by
    // whole repeats of the checker pattern (6 squares of 22 mm).
    const u = TEXCOORD_0[i * 2]
    const offset = Math.round((Math.round(u / 5) * 5) / 0.132) * 0.132
    uv[i * 2] = Math.round((u - offset) * 10000)
    uv[i * 2 + 1] = Math.round(TEXCOORD_0[i * 2 + 1] * 10000)
  }
  if (unique.size > 32767 || count > 65535) throw new Error('Too many mannequin vertices')
  const oct = encoder.encodeFilterOct(Float32Array.from(normals), unique.size, 4, 8)
  // The chest is queried only around its surface (-6 to +6 mm). A 10 mm
  // grid cell spans at most 17.4 mm, so more distant samples can saturate.
  const distances = Int16Array.from(grid.subarray(7), (d) =>
    Math.round(Math.max(-0.026, Math.min(0.026, d)) * 100000),
  )
  for (let i = distances.length - 1; i > 0; i--) distances[i] -= distances[i - 1]
  const parts = [
    stream(Int16Array.from(rows), 8),
    stream(oct, 4),
    stream(refs, 4),
    stream(uv, 4),
    triangles(index),
    stream(flesh.POSITION, 12),
    triangles(flesh.index),
    bytes(grid.subarray(0, 7)),
    bytes(distances),
  ]
  const header = Uint32Array.of(
    unique.size,
    count,
    index.length,
    flesh.POSITION.length / 3,
    flesh.index.length,
    ...parts.map((p) => p.length),
  )
  const file = gzipSync(Buffer.concat([bytes(header), ...parts]), { level: 9 })
  console.log(path.pathname, file.length, 'bytes')
  writeFileSync(path, file)
}
