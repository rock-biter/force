// The shape of the flesh with no weight in it, at the stiffness the page opens with. Finding it takes
// seconds, so model/rest.mjs does it once and keeps how far each point is from where it is drawn.
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import type { Rest } from '../kit/flesh.js'
import type { Size } from './chest.js'
import type { mannequin } from './parts.js'

export type Model = Awaited<ReturnType<typeof mannequin>>

export const STIFFNESS = 2 // kilopascals
export const UNITS = 100000 // in a meter: a hundredth of a millimeter each

const files = {
  small: new URL('./rest-small.bin', import.meta.url),
  medium: new URL('./rest.bin', import.meta.url),
  large: new URL('./rest-large.bin', import.meta.url),
}
const found = new Map<Size, Promise<Rest>>()

/** For each point of `model.points`, its place among those kept: the two halves share them. */
export function shared({ sides, refs }: Pick<Model, 'sides' | 'refs'>) {
  const all = sides.flat().map((i) => Math.abs(refs[i]))
  const kept = [...new Set(all)].sort((a, b) => a - b)
  const place = new Map(kept.map((ref, i) => [ref, i]))
  return { which: all.map((ref) => place.get(ref) as number), count: kept.length }
}

export function loadRest(model: Model): Promise<Rest> {
  const known = found.get(model.size)
  if (known) return known
  const rest = read(model)
  found.set(model.size, rest)
  rest.catch(() => found.delete(model.size))
  return rest
}

async function read(model: Model): Promise<Rest> {
  const response = await fetch(files[model.size])
  if (!response.ok || !response.body) throw new Error(`Rest ${model.size}: ${response.status}`)
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const [data] = await Promise.all([new Response(stream).arrayBuffer(), MeshoptDecoder.ready])
  const { surface, indices, points } = model.model
  const { which, count } = shared(model)
  const corners = surface.length / 3
  if (new Uint32Array(data, 0, 1)[0] !== corners + count) {
    throw new Error(`Rest ${model.size}: not of this model, run model/make.sh`)
  }
  // four numbers a point, the last one 0: first the closed surface, then the skin
  const bytes = new Uint8Array((corners + count) * 8)
  MeshoptDecoder.decodeVertexBuffer(bytes, corners + count, 8, new Uint8Array(data, 4))
  const away = new Int16Array(bytes.buffer)
  return {
    surface: surface.map((v, i) => v + away[Math.floor(i / 3) * 4 + (i % 3)] / UNITS),
    indices,
    points: points.map(
      (v, i) => v + away[(corners + which[Math.floor(i / 3)]) * 4 + (i % 3)] / UNITS,
    ),
    off: [],
  }
}
