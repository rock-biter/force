import { describe, expect, it } from 'vitest'
import {
  BODY_FLOATS,
  Bodies,
  Body,
  Cloth,
  Ground,
  MATERIALS,
  Material,
  Particles,
  pairTable,
  Rope,
  SoftBody,
  Wall,
  World,
} from '../src/index.js'

/** The friction and the bounce of the rows a and b in a table of pairs. */
const at = (table: Float32Array, a: number, b: number) => {
  const first = (a * MATERIALS + b) * 4
  return [table[first], table[first + 1]]
}

describe('Material', () => {
  it('has a friction of 0.5 and no bounce unless told', () => {
    const plain = new Material()
    expect([plain.friction, plain.restitution]).toEqual([0.5, 0])
  })

  it('refuses a friction below 0 and a restitution not from 0 to 1, when made and when changed', () => {
    expect(() => new Material({ friction: -1 })).toThrow(RangeError)
    expect(() => new Material({ friction: Number.NaN })).toThrow(RangeError)
    expect(() => new Material({ restitution: 1.5 })).toThrow(RangeError)
    const rubber = new Material({ friction: 1, restitution: 0.8 })
    expect(() => {
      rubber.friction = -0.1
    }).toThrow(RangeError)
    expect(() => {
      rubber.restitution = 2
    }).toThrow(RangeError)
    expect([rubber.friction, rubber.restitution]).toEqual([1, 0.8])
  })
})

describe('pairTable', () => {
  const rubber = new Material({ friction: 1, restitution: 0.8 })
  const ice = new Material({ friction: 0.04, restitution: 0.1 })
  const wood = new Material({ friction: 0.25 })

  it('mixes two materials by the root of the product of the frictions and the larger bounce', () => {
    const table = pairTable([rubber, ice, wood])
    expect(at(table, 0, 1)[0]).toBeCloseTo(0.2)
    expect(at(table, 0, 1)[1]).toBeCloseTo(0.8)
    expect(at(table, 1, 2)[0]).toBeCloseTo(0.1)
    expect(at(table, 1, 2)[1]).toBeCloseTo(0.1)
  })

  it('is the same for a with b and b with a, and a material with itself is what it says', () => {
    const table = pairTable([rubber, ice, wood], { friction: (a, b) => a + 2 * b })
    for (const [a, b] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      expect(at(table, a, b)).toEqual(at(table, b, a))
    }
    expect(at(table, 0, 0)[0]).toBe(1)
    expect(at(table, 1, 1)[0]).toBeCloseTo(0.04)
    expect(at(table, 0, 1)[0]).toBeCloseTo(1.08) // the lower row first
  })

  it('takes another rule, and the numbers given for one pair, only those given', () => {
    const table = pairTable([rubber, ice, wood], { friction: Math.min }, [
      { a: wood, b: rubber, numbers: { restitution: 0.3 } },
      { a: ice, b: ice, numbers: { friction: 0.5 } },
    ])
    expect(at(table, 0, 1)[0]).toBeCloseTo(0.04)
    expect(at(table, 0, 2)[0]).toBeCloseTo(0.25)
    expect(at(table, 0, 2)[1]).toBeCloseTo(0.3)
    expect(at(table, 2, 0)[1]).toBeCloseTo(0.3)
    expect(at(table, 1, 1)[0]).toBeCloseTo(0.5)
  })

  it('refuses a rule that gives a number that cannot be', () => {
    expect(() => pairTable([rubber, ice], { friction: () => -1 })).toThrow(RangeError)
    expect(() => pairTable([rubber, ice], { restitution: (a, b) => a + b + 1 })).toThrow(RangeError)
  })

  it('leaves out a pair with a material that is not in the table', () => {
    const table = pairTable([rubber], {}, [{ a: rubber, b: ice, numbers: { friction: 9 } }])
    expect(at(table, 0, 0)[0]).toBe(1)
  })
})

describe('materials in a world', () => {
  it('has a material of its own, with the friction and the restitution it was made with', () => {
    const world = new World({ friction: 0.3, restitution: 0.6 })
    expect([world.material.friction, world.material.restitution]).toEqual([0.3, 0.6])
    world.set({ friction: 0.7, restitution: 0.1 })
    expect([world.material.friction, world.material.restitution]).toEqual([0.7, 0.1])
    expect(() => new World({ friction: -1 })).toThrow(RangeError)
  })

  it('writes in the row of a body the number of its material, 0 for none', () => {
    const rubber = new Material()
    const made = new Body({ shape: { ball: 1 }, material: rubber })
    expect(made.material).toBe(rubber)
    made.madeOf(3)
    const table = new Bodies(2)
    table.add(made)
    table.add(new Body({ shape: { ball: 1 } }))
    table.changes(1)
    expect(table.data[21]).toBe(3)
    expect(table.data[BODY_FLOATS + 21]).toBe(0)
    made.reset({ position: [0, 1, 0] })
    table.changes(1)
    expect(table.data[21]).toBe(3)
  })

  it('has room for 32 materials, its own among them, of bodies, walls and the ground', () => {
    const world = new World({ ground: new Ground({ material: new Material() }) })
    world.add(new Wall({ normal: [1, 0, 0], material: new Material() }))
    const shared = new Material()
    for (let k = 0; k < 5; k++) world.add(new Body({ shape: { ball: 1 }, material: shared }))
    for (let k = 0; k < 28; k++) {
      world.add(new Body({ shape: { ball: 1 }, material: new Material() }))
    }
    expect(() => world.add(new Body({ shape: { ball: 1 }, material: new Material() }))).toThrow(
      RangeError,
    )
    world.clear() // counted again from what is given next
    world.add(new Body({ shape: { ball: 1 }, material: new Material() }))
  })

  it('refuses a pair that is not two materials, or with numbers that cannot be', () => {
    const world = new World()
    const rubber = new Material()
    expect(() => world.pair(rubber, world.material, { friction: -1 })).toThrow(RangeError)
    expect(() => world.pair(rubber, world.material, { restitution: 3 })).toThrow(RangeError)
    // @ts-expect-error a material is made with new
    expect(() => world.pair(rubber, { friction: 1 }, {})).toThrow(TypeError)
    world.pair(rubber, world.material, { friction: 0.2, restitution: 0.5 })
  })
})

describe('materials of particles', () => {
  const one = () => new Float32Array([0, 1, 0, 1])

  it('gives the particles of a world a material of their own, with their friction', () => {
    const world = new World({ particles: { radius: 0.1, friction: 0.3 } })
    expect(world.particles?.material.friction).toBe(0.3)
    world.particles?.set({ friction: 0.7 })
    expect(world.particles?.material.friction).toBe(0.7)
    expect(world.particles?.material).not.toBe(world.material)
  })

  it('keeps the material a set of particles, a rope, a cloth and a soft body were made with', () => {
    const felt = new Material({ friction: 0.9 })
    expect(new Particles({ positions: one(), material: felt }).material).toBe(felt)
    expect(new Rope({ particles: 4, material: felt }).material).toBe(felt)
    expect(new Cloth({ columns: 2, rows: 2, material: felt }).material).toBe(felt)
    expect(new SoftBody({ positions: one(), material: felt }).material).toBe(felt)
    expect(new Particles({ positions: one() }).material).toBeUndefined()
  })

  it('counts the materials of particles among the 32 of the world', () => {
    const world = new World({ particles: { radius: 0.1 } })
    // the world's own and the particles' own are two already
    for (let k = 0; k < 30; k++) {
      world.add(new Particles({ positions: one(), material: new Material() }))
    }
    expect(() => world.add(new Particles({ positions: one(), material: new Material() }))).toThrow(
      RangeError,
    )
  })
})
