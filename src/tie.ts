// A tie: one spring between a particle of a rope, a cloth or a soft body and a particle of another,
// or of the same one (decision 089). The world makes it when it starts, once it knows where the two
// particles are: it rests at the distance between them, unless told otherwise. Ties sit in groups
// of their own, after the groups of the things, so that no two springs of a group share a particle.

import type { Cloth } from './cloth.js'
import type { Link } from './particle-passes.js'
import type { Rope } from './rope.js'
import type { SoftBody } from './soft-body.js'
import { SpringGroups } from './spring-groups.js'

/** What a tie joins: a rope, a cloth or a soft body. */
export type WovenThing = Rope | Cloth | SoftBody

export interface TieOptions {
  /** Its length at rest, in meters. Default: the distance between its two particles at the start. */
  rest?: number
  /** How much it gives, in millimeters per newton: 0 is a rod. Default: 0. */
  give?: number
  /** How fast its own swing dies, a damping ratio: 0 never, 1 with no bounce. Default: 0. */
  damping?: number
}

/** A tie as it was asked for: particle `i` of `one` and particle `j` of `other`. */
export interface Tie extends TieOptions {
  one: WovenThing
  i: number
  other: WovenThing
  j: number
}

/**
 * The springs of the ties, once the things are laid out: `positions` has four numbers for each
 * particle of the world, and each thing its `first` name. Their groups start at `firstGroup`: a
 * tie takes the first one where neither of its particles is already.
 *
 * @throws {RangeError} If a particle is not in its thing, or two tied particles start in the same
 * place with no rest length given.
 */
export function tieLinks(
  ties: readonly Tie[],
  positions: Float32Array,
  firstGroup: number,
): Link[] {
  const groups = new SpringGroups()
  return ties.map(({ one, i, other, j, rest, give = 0, damping = 0 }) => {
    for (const [thing, k] of [
      [one, i],
      [other, j],
    ] as const) {
      if (k >= thing.count) {
        throw new RangeError(`a tie asks for particle ${k} of a thing with ${thing.count}`)
      }
    }
    const a = one.first + i
    const b = other.first + j
    const far = Math.hypot(
      positions[a * 4] - positions[b * 4],
      positions[a * 4 + 1] - positions[b * 4 + 1],
      positions[a * 4 + 2] - positions[b * 4 + 2],
    )
    const length = rest ?? far
    if (!(length > 0)) {
      throw new RangeError(
        'two tied particles start in the same place: give the tie its length at rest',
      )
    }
    return [a, b, firstGroup + groups.take(a, b), length, false, give / 1000, damping]
  })
}
