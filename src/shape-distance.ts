import type { BodyShape, Vec3 } from './bodies.js'
import { rotate } from './compound.js'

/**
 * How far a point is from the surface of a shape, in meters: below 0 inside it. The point as the
 * body sees it. Off a corner or an edge of a hull it says less than it is, never more.
 */
export function farFrom(shape: BodyShape, [x, y, z]: Vec3): number {
  if ('ball' in shape) return Math.hypot(x, y, z) - shape.ball
  if ('capsule' in shape) {
    const [radius, length] = shape.capsule
    return Math.hypot(x, y - Math.min(Math.max(y, -length / 2), length / 2), z) - radius
  }
  if ('hull' in shape) {
    return Math.max(
      ...shape.hull.faces.map(({ plane: [a, b, c, far] }) => a * x + b * y + c * z - far),
    )
  }
  if ('compound' in shape) {
    return Math.min(
      ...shape.compound.parts.map((part) => {
        const [px, py, pz] = part.position
        const [i, j, k, w] = part.turn
        return farFrom(part.shape, rotate([-i, -j, -k, w], [x - px, y - py, z - pz]))
      }),
    )
  }
  const [a, b, c] = [x, y, z].map((v, k) => Math.abs(v) - shape.box[k] / 2)
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0)
}
