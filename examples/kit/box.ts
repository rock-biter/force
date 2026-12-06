// A box with no lid, for particles: its floor and its four walls as the planes a world takes, and
// its edges as lines for three.js to draw. The box can be turned: the planes turn with it.

import { BoxGeometry, EdgesGeometry, LineBasicMaterial, LineSegments, Vector3 } from 'three/webgpu'

export interface Box {
  /** The edges of the box: add it to the scene, and turn it with its `rotation`. */
  lines: LineSegments
  /**
   * The floor and the four walls as planes, turned as `lines` is: a normal that points inside,
   * and how far the plane is from the origin along it. With `floor: false`, the walls alone.
   */
  planes(floor?: boolean): [number, number, number, number][]
}

/** A box `half` meters from its middle to each wall, and `height` meters tall, its floor at y = 0. */
export function makeBox(half: number, height: number): Box {
  const shape = new BoxGeometry(2 * half, height, 2 * half).translate(0, height / 2, 0)
  const lines = new LineSegments(
    new EdgesGeometry(shape),
    new LineBasicMaterial({ color: 0x555555 }),
  )
  const normal = new Vector3()
  return {
    lines,
    planes(floor = true) {
      const level: [number, number, number, number][] = [
        ...(floor ? [[0, 1, 0, 0] as [number, number, number, number]] : []),
        [1, 0, 0, -half],
        [-1, 0, 0, -half],
        [0, 0, 1, -half],
        [0, 0, -1, -half],
      ]
      // a plane through the origin's side keeps its offset when the box turns around the origin
      return level.map(([x, y, z, offset]) => {
        normal.set(x, y, z).applyQuaternion(lines.quaternion)
        return [normal.x, normal.y, normal.z, offset]
      })
    },
  }
}
