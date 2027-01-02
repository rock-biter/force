// The soft parts of a character: the shape they have when nothing pulls at them, and the points of
// the skin that go with them. A model is drawn as it stands, so its soft parts hang already; given
// to the engine as they are drawn, they would hang a second time. So the page looks for the shape
// which, let hang, becomes the drawn one: it lets it hang, sees how far each point went from the
// drawing, moves the shape by most of that the other way, and does it again.

import { type SoftBody, World } from 'force-gpu'

/** A soft part with no weight in it. Three numbers a point, in meters, in the model's own places. */
export interface Rest {
  /** The closed surface: what the engine takes as the shape of the soft body. */
  surface: Float32Array
  indices: ArrayLike<number>
  /** The points of the skin that go with it. */
  points: Float32Array
  /** How far from the drawn one the surface hangs, in meters, at each round: its farthest point. The
   * shape is the one of the round where it is least. */
  off: number[]
}

const ROUNDS = 10 // at most
const PART = 0.8 // of the way back at each round: the whole way overshoots where the flesh is soft
const SETTLE = 150 // steps a part is let hang in each round: 2.5 s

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

/**
 * The part that hangs as it is drawn. `make` gives a soft body for a shape, held where it is, and
 * with much damping: only where it ends counts. `near`: how close to the drawing is enough, in meters.
 */
export async function restOf(
  device: GPUDevice,
  drawn: Pick<Rest, 'surface' | 'indices' | 'points'>,
  make: (rest: Rest) => SoftBody,
  near = 0.001,
  progress?: (fraction: number) => void,
): Promise<Rest> {
  const { surface, points, indices } = drawn
  const rest: Rest = { surface: surface.slice(), indices, points: points.slice(), off: [] }
  let best = { surface: rest.surface, points: rest.points, farthest: Number.POSITIVE_INFINITY }
  const world = new World({ device })
  for (let round = 0; round < ROUNDS; round++) {
    world.clear()
    const part = world.add(make(rest))
    await world.init()
    world.run(SETTLE)
    const nodes = await nodesOf(world)
    const surfaceAway = awayFrom(surface, part.skin(rest.surface), nodes)
    const pointsAway = awayFrom(points, part.skin(rest.points), nodes)
    const { farthest } = surfaceAway
    rest.off.push(farthest)
    // a round may end farther than the one before
    if (farthest < best.farthest) best = { surface: rest.surface, points: rest.points, farthest }
    progress?.((round + 1) / ROUNDS)
    if (farthest < near || round === ROUNDS - 1) break
    rest.surface = rest.surface.map((v, i) => v - PART * surfaceAway.away[i])
    rest.points = rest.points.map((v, i) => v - PART * pointsAway.away[i])
  }
  world.clear()
  return { ...rest, surface: best.surface, points: best.points }
}

/** The same part on the other side of the body. */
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

/** The points of a skin on its soft parts: which nodes carry them. */
export interface OnFlesh {
  /** For each point of the skin, four nodes of `world.softBuffer`, four weights. */
  nodes: Float32Array
  weights: Float32Array
  /** The normal of each point of the skin with no weight in the flesh. */
  normals: Float32Array
}

/** A soft part of a skin: its body, which of the skin's points go with it, and those with no weight. */
export interface Part {
  body: SoftBody
  which: readonly number[]
  points: Float32Array
}

/**
 * Ties the points of a skin to its soft parts, which must hang now as they are drawn. `normals`:
 * the drawn ones. The normal of the drawing belongs to the flesh that hangs: undone by how the
 * flesh is bent there, it is the one with no weight. With `undo` false the drawing is that already.
 */
export async function tieSkin(
  world: World,
  normals: ArrayLike<number>,
  parts: readonly Part[],
  undo = true,
): Promise<OnFlesh> {
  const nodes = await nodesOf(world)
  const count = normals.length / 3
  const on: OnFlesh = {
    nodes: new Float32Array(count * 4),
    weights: new Float32Array(count * 4),
    normals: Float32Array.from(normals),
  }
  for (const { body, which, points } of parts) {
    const skin = body.skin(points)
    for (const [k, i] of which.entries()) {
      on.nodes.set(skin.nodes.subarray(k * 4, k * 4 + 4), i * 4)
      on.weights.set(skin.weights.subarray(k * 4, k * 4 + 4), i * 4)
      if (!undo) continue
      const normal = [0, 0, 0]
      for (let c = k * 4; c < k * 4 + 4; c++) {
        for (let column = 0; column < 3; column++) {
          for (let axis = 0; axis < 3; axis++) {
            // a node has where it is, then the three columns of how it is bent
            const bend = nodes[skin.nodes[c] * 16 + 4 + column * 4 + axis]
            normal[column] += skin.weights[c] * bend * normals[i * 3 + axis]
          }
        }
      }
      const long = Math.hypot(...normal) || 1
      on.normals.set(
        normal.map((v) => v / long),
        i * 3,
      )
    }
  }
  return on
}
