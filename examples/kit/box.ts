// A box with no lid: its floor and its four walls as walls of the engine (decision 084), and its
// floor and its edges as lines for three.js to draw. The box can be turned: the walls follow it.

import { Wall } from 'force-gpu'
import {
  BoxGeometry,
  EdgesGeometry,
  GridHelper,
  Group,
  LineBasicMaterial,
  LineSegments,
  Vector3,
} from 'three/webgpu'

export interface Box {
  /**
   * The floor of the box, a line every meter, and its edges: add it to the scene, and turn it
   * with its `rotation`.
   */
  lines: Group
  /**
   * The floor and the four walls, as walls to give a world: the same five each time, turned as
   * `lines` was when `follow` was last called. With `floor: false`, the four walls alone.
   */
  walls(floor?: boolean): Wall[]
  /** Writes in the walls how `lines` is turned now: the world reads them before its next step. */
  follow(): void
}

/**
 * A box `half` meters from its middle to each wall, and `height` meters tall, its floor at y = 0.
 * With `walls: false` only its floor is drawn, for a scene with no walls.
 */
export function makeBox(half: number, height: number, { walls = true } = {}): Box {
  const lines = new Group()
  lines.add(new GridHelper(2 * half, 2 * half, 0xbcbcbc, 0xd4d4d4))
  if (walls) {
    const shape = new BoxGeometry(2 * half, height, 2 * half).translate(0, height / 2, 0)
    lines.add(
      new LineSegments(new EdgesGeometry(shape), new LineBasicMaterial({ color: 0x9a9a9a })),
    )
  }
  // A normal that points inside, and the constant of the plane as three.js has it. A plane through
  // the origin's side keeps its constant when the box turns around the origin.
  const level: [number, number, number, number][] = [
    [0, 1, 0, 0],
    [1, 0, 0, half],
    [-1, 0, 0, half],
    [0, 0, 1, half],
    [0, 0, -1, half],
  ]
  const made = level.map(([x, y, z, constant]) => new Wall({ normal: [x, y, z], constant }))
  const normal = new Vector3()
  const follow = () => {
    level.forEach(([x, y, z], k) => {
      normal.set(x, y, z).applyQuaternion(lines.quaternion)
      made[k].normal = [normal.x, normal.y, normal.z]
    })
  }
  follow()
  return {
    lines,
    walls: (floor = true) => (floor ? made : made.slice(1)),
    follow,
  }
}
