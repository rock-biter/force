import { Wall } from './wall.js'

/**
 * The ground of a world (decision 079): a world has none unless it is given one, and then bodies
 * and particles rest on it. With no numbers it is flat and level, at y = 0: a wall that faces up
 * (decision 084), one of the 6 a world can have. A ground with hills, as a grid of heights, is for
 * later.
 */
export class Ground {
  /** How high the ground is, in meters: 0, the only height there is for now. */
  readonly height = 0
  /** The wall a level ground is. */
  readonly wall = new Wall({ normal: [0, 1, 0], constant: 0 })
}
