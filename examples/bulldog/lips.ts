// The lips of the dog as soft bodies, and the one thing about them the engine does not do by
// itself: the shape they have when nothing pulls at them.
//
// The model is drawn as a dog stands, so its lips hang already: gravity is in the drawing. Made
// into soft bodies as they are drawn, they would hang a second time, and longer. So the page looks
// for the lip which, let hang, becomes the drawn one: it lets it hang, sees how far each point went
// from the drawing, moves the resting shape by as much the other way, and does it again.

import { SoftBody, World } from 'force-gpu'
import { hard } from './model/sculpt.js'

/** What the panel says of the lips. */
export interface LipSettings {
  stiffness: number // of the flesh, in kilopascals
  damping: number // how fast its wobble dies, 0 to 1
}

/** A lip with no weight in it. Three numbers a point, in meters, around the origin of the head. */
export interface Rest {
  /** The closed surface: what the engine takes as the shape of the soft body. */
  surface: Float32Array
  indices: ArrayLike<number>
  /** The points of the skin that go with it. */
  points: Float32Array
  /** How far from the drawn ones the points hang, in meters, at each round: the farthest. */
  off: number[]
}

const CELL = 0.05 // meters: the cubes that bend, five or six along a lip
const HELD = 0.02 // meters around what is hard of the head where a lip is held too: see `inHead`
const ROUNDS = 10 // at most
const NEAR = 0.001 // meters from the drawing where the search ends
const PART = 0.8 // of the way back at each round: the whole way overshoots where the flesh is soft
const SETTLE = 150 // steps a lip is let hang in each round: 2.5 s

/** A soft body for a lip: who makes it says what holds it. */
export function lipBody(rest: Pick<Rest, 'surface' | 'indices'>, settings: LipSettings): SoftBody {
  return new SoftBody({
    shape: { surface: { positions: rest.surface, indices: rest.indices } },
    cell: CELL,
    stiffness: settings.stiffness,
    damping: settings.damping,
  })
}

/**
 * Whether a point of a lip is held by the head: what is in the hard part of it, or 2 cm around it,
 * and under the nose, where the two lips are sewn together. Without those 2 cm the nodes at the
 * border were in at one round and out at the next, and under 10 kPa the search did not end.
 */
export const inHead = (x: number, y: number, z: number): boolean =>
  hard([x, y, z]) < HELD || (Math.abs(x) < 0.07 && y > -0.1 && z < 0.52)

/** Reads the nodes of the soft bodies of a world: 16 numbers each, the first three where it is. */
export async function nodesOf(world: World): Promise<Float32Array> {
  const { device, softBuffer } = world
  if (!softBuffer) throw new Error('no soft body in this world')
  const copy = device.createBuffer({
    size: softBuffer.size,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  const encoder = device.createCommandEncoder()
  encoder.copyBufferToBuffer(softBuffer, 0, copy, 0, softBuffer.size)
  device.queue.submit([encoder.finish()])
  await copy.mapAsync(GPUMapMode.READ)
  const nodes = new Float32Array(copy.getMappedRange().slice(0))
  copy.destroy()
  return nodes
}

/** How far each point hangs from where it is drawn, and the farthest, in meters. */
function awayFrom(
  drawn: Float32Array,
  skin: { nodes: Uint32Array; weights: Float32Array },
  nodes: Float32Array,
): { away: Float32Array; farthest: number } {
  const away = new Float32Array(drawn.length)
  let farthest = 0
  for (let i = 0; i < drawn.length / 3; i++) {
    for (let k = 0; k < 3; k++) {
      away[i * 3 + k] = -drawn[i * 3 + k]
      for (let c = i * 4; c < i * 4 + 4; c++) {
        away[i * 3 + k] += skin.weights[c] * nodes[skin.nodes[c] * 16 + k]
      }
    }
    farthest = Math.max(farthest, Math.hypot(...away.subarray(i * 3, i * 3 + 3)))
  }
  return { away, farthest }
}

/** The lip that hangs as it is drawn: `surface` and `points` are the drawn ones. */
export async function restOf(
  device: GPUDevice,
  surface: Float32Array,
  indices: ArrayLike<number>,
  points: Float32Array,
  settings: LipSettings,
): Promise<Rest> {
  const rest: Rest = { surface: surface.slice(), indices, points: points.slice(), off: [] }
  const world = new World({ device })
  for (let round = 0; round < ROUNDS; round++) {
    world.clear()
    // the wobble dies soon: only where it ends counts
    const lip = world.add(lipBody(rest, { ...settings, damping: 0.9 }).pin(inHead))
    await world.init()
    world.run(SETTLE)
    const nodes = await nodesOf(world)
    const surfaceAway = awayFrom(surface, lip.skin(rest.surface), nodes)
    const pointsAway = awayFrom(points, lip.skin(rest.points), nodes)
    const farthest = Math.max(surfaceAway.farthest, pointsAway.farthest)
    rest.off.push(farthest)
    if (farthest < NEAR || round === ROUNDS - 1) break
    rest.surface = rest.surface.map((v, i) => v - PART * surfaceAway.away[i])
    rest.points = rest.points.map((v, i) => v - PART * pointsAway.away[i])
  }
  world.clear()
  return rest
}

/** The same lip on the other side of the head. */
export function mirrored(rest: Rest): Rest {
  const across = (points: Float32Array) => points.map((v, i) => (i % 3 === 0 ? -v : v))
  // seen in a mirror a triangle turns the other way: two of its corners change place
  const indices = Uint32Array.from(rest.indices)
  for (let i = 0; i < indices.length; i += 3) {
    const [b, c] = [indices[i + 1], indices[i + 2]]
    indices[i + 1] = c
    indices[i + 2] = b
  }
  return { surface: across(rest.surface), indices, points: across(rest.points), off: rest.off }
}
