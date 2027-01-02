// One request per size. See model/pack.mjs for the matching Meshopt streams.
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { BufferAttribute, BufferGeometry } from 'three'
import { chestOf, type Size } from './chest.js'

const models = {
  small: new URL('./mannequin-small.bin', import.meta.url),
  medium: new URL('./mannequin.bin', import.meta.url),
  large: new URL('./mannequin-large.bin', import.meta.url),
}

export async function loadMannequin(size: Size) {
  const response = await fetch(models[size])
  if (!response.ok || !response.body) throw new Error(`Mannequin ${size}: ${response.status}`)
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const [data] = await Promise.all([new Response(stream).arrayBuffer(), MeshoptDecoder.ready])
  return unpack(data)
}

function unpack(data: ArrayBuffer) {
  // Five counts followed by the byte lengths of the nine streams.
  const header = new Uint32Array(data, 0, 14)
  const [unique, count, corners, points, faces] = header
  let offset = header.byteLength
  let field = 5
  const next = () => {
    const bytes = new Uint8Array(data, offset, header[field++])
    offset += bytes.length
    return bytes
  }
  const vertices = (length: number, stride: number, filter?: string) => {
    const bytes = new Uint8Array(length * stride)
    MeshoptDecoder.decodeVertexBuffer(bytes, length, stride, next(), filter)
    return bytes.buffer
  }
  const triangles = (length: number) => {
    const bytes = new Uint8Array(length * 2)
    MeshoptDecoder.decodeIndexBuffer(bytes, length, 2, next())
    return new Uint16Array(bytes.buffer)
  }

  // The sign of a one-based reference selects the mirrored half. UV seams
  // still have their own vertices, so no triangle crosses a texture chart.
  const rows = new Int16Array(vertices(unique, 8))
  const normals = new Int8Array(vertices(unique, 4, 'OCTAHEDRAL'))
  const refs = new Int16Array(vertices(Math.ceil(count / 2), 4))
  const uv = new Int16Array(vertices(count, 4))
  const positions = new Float32Array(count * 3)
  const directions = new Float32Array(count * 3)
  const bust = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const at = (Math.abs(refs[i]) - 1) * 4
    for (let k = 0; k < 3; k++) {
      const sign = k === 0 && refs[i] < 0 ? -1 : 1
      positions[i * 3 + k] = (sign * rows[at + k]) / 20000
      directions[i * 3 + k] = (sign * normals[at + k]) / 127
    }
    bust[2 * i] = (rows[at + 3] & 255) / 255
    bust[2 * i + 1] = ((rows[at + 3] >> 8) & 255) / 255
  }
  const skin = new BufferGeometry()
  skin.setAttribute('position', new BufferAttribute(positions, 3))
  skin.setAttribute('normal', new BufferAttribute(directions, 3))
  skin.setAttribute('bust', new BufferAttribute(bust, 2))
  skin.setAttribute(
    'uv',
    new BufferAttribute(
      Float32Array.from(uv, (v) => v / 10000),
      2,
    ),
  )
  skin.setIndex(new BufferAttribute(triangles(corners), 1))

  const surface = new Float32Array(vertices(points, 12))
  const indices = triangles(faces)
  const grid = new Float32Array(next().slice().buffer)
  const delta = new Int16Array(next().slice().buffer)
  const numbers = new Float32Array(grid.length + delta.length)
  numbers.set(grid)
  let distance = 0
  for (let i = 0; i < delta.length; i++) {
    distance += delta[i]
    numbers[grid.length + i] = distance / 100000
  }
  return { skin, surface, indices, chest: chestOf(numbers), refs }
}
