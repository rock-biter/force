// What the page makes of a model: the chest that holds the flesh, the flesh as it is drawn, and the
// points of the skin that go with it. ./model/rest.ts reads it too.
import { Body, Hull } from 'force-gpu'
import { Quaternion, Vector3 } from 'three'
import type { Chest, Size } from './chest.js'
import { inChest } from './flesh.js'
import { loadMannequin } from './load.js'

/** The rib cage, which the flesh is held by and falls back on: points on the hard chest. */
function ribs(chest: Chest): Hull {
  const points: number[] = []
  for (const y of [-0.13, -0.08, -0.03, 0.02, 0.07, 0.11]) {
    for (let k = 0; k < 10; k++) {
      const angle = (k / 10) * 2 * Math.PI
      const way = [Math.sin(angle), Math.cos(angle)]
      let far = 0 // from the middle outwards, to where the hard chest ends
      while (far < 0.145 && chest(way[0] * far, y, way[1] * far) < -0.002) far += 0.001
      points.push(way[0] * far, y, way[1] * far)
    }
  }
  return new Hull(points)
}

export async function mannequin(size: Size) {
  const { skin, surface, indices, chest, refs } = await loadMannequin(size)
  const held = inChest(chest, size === 'large')

  // A hull is where its center of mass is, along axes of its own.
  const cage = ribs(chest)
  const bone = {
    body: new Body({ type: 'kinematic', shape: { hull: cage } }),
    at: new Vector3(...cage.center),
    turn: new Quaternion(...cage.turn),
  }

  // The points of the skin that go with the left breast, and with the right one.
  const positions = skin.getAttribute('position')
  const softness = skin.getAttribute('bust')
  const sides = [1, -1].map((side) =>
    [...Array(positions.count).keys()].filter(
      (i) => softness.getX(i) > 0 && positions.getX(i) * side > 0,
    ),
  )
  // both are looked for as the left one: the model is the same in a mirror
  const drawn = sides.map((side, s) =>
    side.flatMap((i) => [
      positions.getX(i) * (s === 0 ? 1 : -1),
      positions.getY(i),
      positions.getZ(i),
    ]),
  )
  const model = {
    surface,
    indices,
    points: Float32Array.from(drawn.flat()),
  }

  // Maximum travel into the upright silhouette, in meters.
  const travel = { small: 0.021, medium: 0.04, large: 0.044 }[size]
  let tip = 0
  for (let i = 2; i < model.surface.length; i += 3) tip = Math.max(tip, model.surface[i])
  return {
    size,
    skin,
    model,
    positions,
    softness,
    sides,
    drawn,
    cage,
    bone,
    held,
    travel,
    tip,
    refs,
  }
}
