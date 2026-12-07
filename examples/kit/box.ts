// A box with no lid: its floor and its four walls as walls of the engine (decision 084), and its
// floor and its edges as lines for three.js to draw. Walls stay where they are (decision 086).

import { Wall } from 'force-gpu'
import {
  BoxGeometry,
  EdgesGeometry,
  GridHelper,
  Group,
  LineBasicMaterial,
  LineSegments,
} from 'three/webgpu'

export interface Box {
  /**
   * The floor of the box, a line every meter, and its edges: add it to the scene, and turn it
   * with its `rotation`.
   */
  lines: Group
  /**
   * The floor and the four walls, as walls to give a world: the same five each time. With
   * `floor: false`, the four walls alone.
   */
  walls(floor?: boolean): Wall[]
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
  // A normal that points inside, and the constant of the plane as three.js has it.
  const made = [
    new Wall({ normal: [0, 1, 0], constant: 0 }),
    new Wall({ normal: [1, 0, 0], constant: half }),
    new Wall({ normal: [-1, 0, 0], constant: half }),
    new Wall({ normal: [0, 0, 1], constant: half }),
    new Wall({ normal: [0, 0, -1], constant: half }),
  ]
  return {
    lines,
    walls: (floor = true) => (floor ? made : made.slice(1)),
  }
}
