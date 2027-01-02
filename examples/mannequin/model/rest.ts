// The part of ./rest.mjs that runs in the browser, where the engine has a GPU: how far the flesh with
// no weight is from the drawn one, four whole numbers a point, as ../rest.ts reads them.
import { requestGPUDevice } from 'force-gpu'
import { restOf } from '../../kit/flesh.js'
import type { Size } from '../chest.js'
import { fleshBody } from '../flesh.js'
import { mannequin } from '../parts.js'
import { STIFFNESS, shared, UNITS } from '../rest.js'

export async function find(size: Size) {
  const model = await mannequin(size)
  const { surface, points } = model.model
  const rest = await restOf(await requestGPUDevice(), model.model, (shape) =>
    fleshBody(shape, { stiffness: STIFFNESS, damping: 0.9 }).pin(model.held),
  )
  const { which, count } = shared(model)
  const corners = surface.length / 3
  const away: number[] = Array((corners + count) * 4).fill(0)
  rest.surface.forEach((v, i) => {
    away[Math.floor(i / 3) * 4 + (i % 3)] = Math.round((v - surface[i]) * UNITS)
  })
  rest.points.forEach((v, i) => {
    const at = (corners + which[Math.floor(i / 3)]) * 4 + (i % 3)
    away[at] = Math.round((v - points[i]) * UNITS)
  })
  if (away.some((v) => !(Math.abs(v) < 32768))) throw new Error('Too far for 16 bits')
  return { away, off: rest.off }
}
