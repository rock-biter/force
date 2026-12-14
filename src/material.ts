// What a thing is made of, for what happens where it touches another: how much it grips, and how
// much it bounces. Friction and bounce belong to a pair of materials, not to one (decision 097):
// a material says its own numbers, and the world mixes those of two that touch, or is told the
// numbers of a pair (`world.pair`).

export interface MaterialOptions {
  /**
   * µ of the material against itself, 0 or more: 0 is ice on ice, 1 is rubber. Against another
   * material the two frictions are mixed (decision 098). Default: 0.5.
   */
  friction?: number
  /**
   * How much it bounces, 0 to 1: the share of the speed two things meet with that they part
   * with. A ball of 0.5 dropped from 1 m comes back to 25 cm. Of two materials that touch, the
   * larger counts (decision 098). Default: 0, no bounce.
   */
  restitution?: number
}

/** How many materials a world can have, its own among them (decision 100): as in bodies.wgsl. */
export const MATERIALS = 32

/** Refuses a friction that cannot be: it must be a number of 0 or more. */
export function checkFriction(friction: number): number {
  if (!(friction >= 0 && Number.isFinite(friction))) {
    throw new RangeError(`friction must be 0 or more, got ${friction}`)
  }
  return friction
}

/** Refuses a restitution that cannot be: it must be a number from 0 to 1. */
export function checkRestitution(restitution: number): number {
  if (!(restitution >= 0 && restitution <= 1)) {
    throw new RangeError(`restitution must be from 0 to 1, got ${restitution}`)
  }
  return restitution
}

// How many times the numbers of any material changed: a world looks at it to know when to fill
// its table of pairs again.
let changes = 0

/** @internal */
export const materialChanges = (): number => changes

/**
 * A material: given to bodies, walls and the ground when they are made, the same one to as many
 * as are made of it. Its numbers can change while the world runs, and every thing made of it
 * follows from the next step.
 */
export class Material {
  private mu: number
  private bounce: number

  /** @throws {RangeError} If the friction is less than 0, or the restitution not from 0 to 1. */
  constructor(options: MaterialOptions = {}) {
    this.mu = checkFriction(options.friction ?? 0.5)
    this.bounce = checkRestitution(options.restitution ?? 0)
  }

  /** µ of the material against itself: see `MaterialOptions.friction`. */
  get friction(): number {
    return this.mu
  }

  set friction(friction: number) {
    this.mu = checkFriction(friction)
    changes++
  }

  /** How much it bounces: see `MaterialOptions.restitution`. */
  get restitution(): number {
    return this.bounce
  }

  set restitution(restitution: number) {
    this.bounce = checkRestitution(restitution)
    changes++
  }
}

/**
 * How the numbers of two materials become the numbers of the pair (decision 098): a function for
 * each, given the two numbers. Default: the root of the product of the frictions, and the larger
 * of the bounces.
 */
export interface Mix {
  friction?: (a: number, b: number) => number
  restitution?: (a: number, b: number) => number
}

/** The numbers of one pair of materials, in place of what the rule would give: only those given. */
export interface PairOptions {
  friction?: number
  restitution?: number
}

/**
 * The table of pairs (decision 097), as the shaders read it: for the materials of rows a and b,
 * in place a × MATERIALS + b, four numbers, the friction, the bounce and two not used. Filled by
 * the rule, then with the pairs that were given their own numbers. The same for a with b and b
 * with a: the rule is asked once for each two, the lower row first.
 *
 * @throws {RangeError} If the rule gives a number that cannot be.
 */
export function pairTable(
  materials: readonly Material[],
  mix: Mix = {},
  pairs: readonly { a: Material; b: Material; numbers: PairOptions }[] = [],
): Float32Array<ArrayBuffer> {
  const table = new Float32Array(MATERIALS * MATERIALS * 4)
  const friction = mix.friction ?? ((a, b) => Math.sqrt(a * b))
  const restitution = mix.restitution ?? Math.max
  const put = (a: number, b: number, mu: number, bounce: number) => {
    table.set([checkFriction(mu), checkRestitution(bounce)], (a * MATERIALS + b) * 4)
    table.set([mu, bounce], (b * MATERIALS + a) * 4)
  }
  materials.forEach((one, a) => {
    for (let b = a; b < materials.length; b++) {
      const other = materials[b]
      // A material against itself is what it says, whatever the rule.
      if (a === b) put(a, a, one.friction, one.restitution)
      else {
        put(
          a,
          b,
          friction(one.friction, other.friction),
          restitution(one.restitution, other.restitution),
        )
      }
    }
  })
  for (const { a, b, numbers } of pairs) {
    const [i, j] = [materials.indexOf(a), materials.indexOf(b)]
    if (i < 0 || j < 0) continue // a material nothing in the world is made of
    const at = (i * MATERIALS + j) * 4
    put(i, j, numbers.friction ?? table[at], numbers.restitution ?? table[at + 1])
  }
  return table
}
