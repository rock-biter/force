// The two breasts as soft bodies, held by the chest: ../kit/flesh.ts finds the shape they have with
// no weight.

import { SoftBody } from 'force-gpu'
import type { Rest } from '../kit/flesh.js'
import type { Chest } from './chest.js'

/** What the panel says of them. */
export interface FleshSettings {
  stiffness: number // in kilopascals
  damping: number // how fast its wobble dies, 0 to 1
}

const CELL = 0.018 // meters: the cubes that bend, seven along each
const ANCHOR_DEPTH = 0.006 // meters inside the chest: the outer layer can slide under gravity

export function fleshBody(rest: Pick<Rest, 'surface' | 'indices'>, of: FleshSettings): SoftBody {
  return new SoftBody({
    shape: { surface: { positions: rest.surface, indices: rest.indices } },
    cell: CELL,
    stiffness: of.stiffness,
    damping: of.damping,
    density: 950, // fat is a little lighter than water
  })
}

/** Only the root is pinned. The same depth is used when finding the unloaded shape. */
export const inChest =
  (chest: Chest) =>
  (x: number, y: number, z: number): boolean =>
    chest(x, y, z) < -ANCHOR_DEPTH
