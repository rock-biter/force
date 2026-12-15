// A ground with hills as three.js draws it: a plane with a vertex for each height, turned to lie
// flat, each vertex lifted to its height, and the same triangles again as lines. The triangles
// are the ones the engine has: it lays its heights out and cuts its squares as a PlaneGeometry
// does (decision 104), so what is drawn is what things touch.

import type { Ground } from 'force-gpu'
import { BufferAttribute, Color, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three/webgpu'
import type { Stage } from './stage.js'

export interface GroundView {
  /**
   * Puts each vertex at the height the ground has there now, and makes it lighter the higher it
   * is: after the ground was given other heights, or `ground.read` brought back those a shader
   * wrote. Nothing, if the grid is no longer the one this was made for.
   */
  lift(): void
  /** Takes the drawing out of the scene. */
  clear(): void
}

/**
 * Draws a ground with hills on the stage. Make it again when the grid or the size changes. With
 * `rest`, the heights the ground has when nothing has pressed it, a point is darker the farther
 * under them it is, `deep` meters for the darkest: so that tracks show on a slope.
 */
export function drawGround(
  stage: Stage,
  ground: Ground,
  { rest, deep = 0.3 }: { rest?: Float32Array; deep?: number } = {},
): GroundView {
  const geometry = new PlaneGeometry(
    ground.size[0],
    ground.size[1],
    ground.columns - 1,
    ground.rows - 1,
  ).rotateX(-Math.PI / 2)
  const at = geometry.attributes.position
  const colors = new BufferAttribute(new Float32Array(at.count * 3), 3)
  geometry.setAttribute('color', colors)
  const low = new Color(0x8a9a78)
  const high = new Color(0xe8e2d0)
  const pressed = new Color(0x6d7f93)
  const mixed = new Color()
  const lift = () => {
    const heights = ground.heights
    if (!heights || heights.length !== at.count) return
    const top = heights.reduce((most, h) => Math.max(most, h), 0.001)
    for (let k = 0; k < at.count; k++) {
      at.setY(k, heights[k])
      if (rest) {
        // how far under where it rests: light where nothing pressed, dark in a track
        mixed.lerpColors(high, pressed, Math.min(Math.max((rest[k] - heights[k]) / deep, 0), 1))
      } else {
        mixed.lerpColors(low, high, Math.max(heights[k], 0) / top)
      }
      mixed.toArray(colors.array, k * 3)
    }
    at.needsUpdate = true
    colors.needsUpdate = true
  }
  lift()
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true }))
  const lines = new Mesh(
    geometry,
    new MeshBasicMaterial({ color: 0x6f7a62, wireframe: true, transparent: true, opacity: 0.35 }),
  )
  stage.view.add(mesh, lines)
  return {
    lift,
    clear() {
      stage.view.remove(mesh, lines)
      geometry.dispose()
    },
  }
}
