// Writes meshes as one GLB file by hand: `parts` is { name: { POSITION, NORMAL, ..., index } }, each
// attribute an array of numbers for all the points. How many numbers a point has is worked out from
// how many points there are.
import { writeFileSync } from 'node:fs'

export function writeGlb(path, parts, generator) {
  const chunks = [],
    bufferViews = [],
    accessors = [],
    meshes = []
  let size = 0
  const put = (array, wide, target) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength),
      pad = (4 - (bytes.length % 4)) % 4
    bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length, target })
    chunks.push(bytes, Buffer.alloc(pad))
    size += bytes.length + pad
    const accessor = {
      bufferView: bufferViews.length - 1,
      componentType: array instanceof Uint16Array ? 5123 : 5126,
      count: array.length / wide,
      type: ['SCALAR', 'VEC2', 'VEC3', 'VEC4'][wide - 1],
    }
    if (wide === 3) {
      const of = (k) => array.filter((_, i) => i % 3 === k)
      accessor.min = [0, 1, 2].map((k) => of(k).reduce((a, b) => Math.min(a, b)))
      accessor.max = [0, 1, 2].map((k) => of(k).reduce((a, b) => Math.max(a, b)))
    }
    accessors.push(accessor)
    return accessors.length - 1
  }
  for (const [name, { index, ...attributes }] of Object.entries(parts)) {
    const points = attributes.POSITION.length / 3
    if (points > 65535) throw new Error(`${name}: ${points} points are too many for 16 bits`)
    const of = {}
    for (const [k, v] of Object.entries(attributes)) of[k] = put(v, v.length / points, 34962)
    const indices = put(Uint16Array.from(index), 1, 34963)
    meshes.push({ name, primitives: [{ attributes: of, indices }] })
    console.log(`${name}: ${points} points, ${index.length / 3} triangles`)
  }
  const json = Buffer.from(
    JSON.stringify({
      asset: { version: '2.0', generator },
      scene: 0,
      scenes: [{ nodes: meshes.map((_, i) => i) }],
      nodes: meshes.map(({ name }, mesh) => ({ name, mesh })),
      meshes,
      accessors,
      bufferViews,
      buffers: [{ byteLength: size }],
    }),
  )
  const text = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)])
  const header = Buffer.alloc(20)
  header.write('glTF', 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(28 + text.length + size, 8)
  header.writeUInt32LE(text.length, 12)
  header.write('JSON', 16)
  const second = Buffer.alloc(8)
  second.writeUInt32LE(size, 0)
  second.write('BIN\0', 4)
  writeFileSync(path, Buffer.concat([header, text, second, ...chunks]))
  console.log(`${path}: ${Math.round((28 + text.length + size) / 1024)} kB`)
}
