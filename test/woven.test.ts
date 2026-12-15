import { describe, expect, it } from 'vitest'
import { Cloth, Rope, SoftBody, World } from '../src/index.js'
import { tieLinks } from '../src/tie.js'

/** Whether no two springs of a group share a particle: what lets the GPU solve a group at once. */
const groupsApart = (links: readonly (readonly [number, number, number, ...unknown[]])[]) => {
  const seen = new Set<string>()
  for (const [a, b, group] of links) {
    for (const end of [a, b]) {
      const key = `${group}:${end}`
      if (seen.has(key)) return false
      seen.add(key)
    }
  }
  return true
}

describe('Rope', () => {
  it('is said by particles, by a length or by two ends, and by one of them only', () => {
    expect(() => new Rope({})).toThrow(RangeError)
    expect(() => new Rope({ particles: 10, length: 2 })).toThrow(RangeError)
    expect(() => new Rope({ from: [0, 0, 0] })).toThrow(RangeError)
    expect(() => new Rope({ particles: 1 })).toThrow(RangeError)
    expect(new Rope({ particles: 10 }).weave(0.1).positions.length).toBe(40)
  })

  it('lies along Z around its position, one diameter apart, joined one to the next', () => {
    const { positions, links } = new Rope({ particles: 3, position: [1, 2, 3] }).weave(0.1)
    expect(Array.from(positions.subarray(0, 3)).map((v) => +v.toFixed(5))).toEqual([1, 2, 2.8])
    expect(Array.from(positions.subarray(8, 11)).map((v) => +v.toFixed(5))).toEqual([1, 2, 3.2])
    expect(links.map(([a, b, , rest]) => [a, b, +rest.toFixed(5)])).toEqual([
      [0, 1, 0.2],
      [1, 2, 0.2],
    ])
    expect(groupsApart(links)).toBe(true)
  })

  it('goes from one end toward the other, a whole number of diameters long', () => {
    const rope = new Rope({ from: [0, 5, 0], to: [0, 5 - 1.05, 0] }).pinStart()
    const { positions } = rope.weave(0.1)
    expect(rope.count).toBe(6) // 1.05 m is 5 diameters and a quarter
    expect(positions[3]).toBe(0) // held: 1 / mass of 0
    expect(positions[7]).toBe(1)
    expect(+positions[21].toFixed(5)).toBe(4)
  })

  it('gives its springs its own give and damping', () => {
    const { links } = new Rope({ particles: 2, give: 2, damping: 0.5 }).weave(0.1)
    expect(links[0].slice(5)).toEqual([0.002, 0.5])
  })
})

describe('Cloth', () => {
  it('keeps the thickness it is given, and refuses one that cannot be (decision 094)', () => {
    expect(new Cloth({ columns: 2, rows: 2 }).thickness).toBeUndefined()
    expect(new Cloth({ columns: 2, rows: 2, thickness: 0.05 }).thickness).toBe(0.05)
    for (const thickness of [0, -0.01, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => new Cloth({ columns: 2, rows: 2, thickness })).toThrow(RangeError)
    }
  })

  it('cannot be grabbed before the world starts (decision 093)', async () => {
    const world = new World({ particles: { radius: 0.05 } })
    world.add(new Cloth({ columns: 2, rows: 2 }))
    await expect(world.grab([0, 0, 0], [0, -1, 0])).rejects.toThrow(Error)
  })

  it('is laid out as a PlaneGeometry: the first row on top, each from left to right', () => {
    const { positions } = new Cloth({ columns: 3, rows: 2, position: [0, 1, 0] }).weave(0.1)
    const at = (i: number) =>
      Array.from(positions.subarray(i * 4, i * 4 + 3)).map((v) => +v.toFixed(5))
    expect(at(0)).toEqual([-0.2, 1.1, 0])
    expect(at(2)).toEqual([0.2, 1.1, 0])
    expect(at(3)).toEqual([-0.2, 0.9, 0])
  })

  it('has 4, 8 or 12 links a particle, in groups that share no particle', () => {
    for (const [links, count] of [
      [4, 2 * 4 * 5 - 4 - 5],
      [8, 2 * 4 * 5 - 4 - 5 + 2 * 3 * 4],
      [12, 2 * 4 * 5 - 4 - 5 + 2 * 3 * 4 + 3 * 4 + 5 * 2],
    ] as const) {
      const woven = new Cloth({ columns: 5, rows: 4, links }).weave(0.1)
      expect(woven.links.length).toBe(count)
      expect(groupsApart(woven.links)).toBe(true)
    }
    expect(() => new Cloth({ columns: 5, rows: 4, links: 6 as 4 })).toThrow(RangeError)
  })

  it('holds what it is told: a row, a column, its corners', () => {
    const held = (cloth: Cloth) => {
      const { positions } = cloth.weave(0.1)
      return Array.from({ length: cloth.count }, (_, i) => i).filter(
        (i) => positions[i * 4 + 3] === 0,
      )
    }
    expect(held(new Cloth({ columns: 3, rows: 3 }).pinRow(0))).toEqual([0, 1, 2])
    expect(held(new Cloth({ columns: 3, rows: 3 }).pinColumn(2))).toEqual([2, 5, 8])
    expect(held(new Cloth({ columns: 4, rows: 4 }).pinCorners())).toEqual([0, 3, 12, 15])
    expect(() => new Cloth({ columns: 3, rows: 3 }).pin(3, 0)).toThrow(RangeError)
  })

  it('refuses at once a mass of 0, and a pin past the end of a rope said by its particles', () => {
    expect(() => new Cloth({ columns: 2, rows: 2, mass: 0 })).toThrow(RangeError)
    expect(() => new Rope({ particles: 3, mass: -1 })).toThrow(RangeError)
    expect(() => new Rope({ particles: 3 }).pin(3)).toThrow(RangeError)
    // a rope said by its length has as many particles as the radius of its world decides
    const long = new Rope({ length: 1 }).pin(40)
    expect(() => long.weave(0.1)).toThrow(RangeError)
  })
})

describe('A world with ropes and cloths', () => {
  it('takes them only with particles, and before it starts', () => {
    expect(() => new World().add(new Rope({ particles: 3 }))).toThrow(Error)
    const world = new World({ particles: { radius: 0.1 } })
    expect(() =>
      world.prepare(new Cloth({ columns: 2, rows: 2 }) as unknown as Rope as never),
    ).toThrow(Error)
    expect(() => world.add(new Cloth({ columns: 2, rows: 2 }))).not.toThrow()
  })
})

describe('Ties', () => {
  /** Two ropes of 3 particles, 1 m apart along x, laid out as a world would: names 0 to 5. */
  const two = () => {
    const one = new Rope({ particles: 3, position: [0, 0, 0] })
    const other = new Rope({ particles: 3, position: [1, 0, 0] })
    const positions = new Float32Array(6 * 4)
    positions.set(one.weave(0.1).positions, 0)
    positions.set(other.weave(0.1).positions, 12)
    one.first = 0
    other.first = 3
    return { one, other, positions }
  }

  it('rest at the distance between their particles at the start, unless told', () => {
    const { one, other, positions } = two()
    const [first, second] = tieLinks(
      [
        { one, i: 0, other, j: 0 },
        { one, i: 2, other, j: 2, rest: 0.5, give: 2 },
      ],
      positions,
      4,
    )
    expect(first.slice(0, 2)).toEqual([0, 3])
    expect(+first[3].toFixed(5)).toBe(1)
    expect(second.slice(0, 2)).toEqual([2, 5])
    expect(second[3]).toBe(0.5)
    expect(second[5]).toBe(0.002)
  })

  it('sit in groups of their own, after the others, that share no particle', () => {
    const { one, other, positions } = two()
    const links = tieLinks(
      [
        { one, i: 1, other, j: 0 },
        { one, i: 1, other, j: 1 },
        { one, i: 1, other, j: 2 },
        { one, i: 0, other, j: 0 },
        { one, i: 2, other, j: 1 },
      ],
      positions,
      2,
    )
    expect(links.map((link) => link[2])).toEqual([2, 3, 4, 3, 2])
    const seen = new Set<string>()
    for (const [a, b, group] of links)
      for (const end of [a, b]) {
        expect(seen.has(`${group}:${end}`)).toBe(false)
        seen.add(`${group}:${end}`)
      }
  })

  it('refuse a particle a thing does not have, or two in one place with no length', () => {
    const { one, other, positions } = two()
    expect(() => tieLinks([{ one, i: 3, other, j: 0 }], positions, 0)).toThrow(RangeError)
    positions.set(positions.subarray(0, 3), 12) // particle 3 where particle 0 is
    expect(() => tieLinks([{ one, i: 0, other, j: 0 }], positions, 0)).toThrow(RangeError)
    expect(() => tieLinks([{ one, i: 0, other, j: 0, rest: 0.2 }], positions, 0)).not.toThrow()
  })

  it('are made in a world, between things it was given, before it starts', () => {
    const world = new World({ particles: { radius: 0.1 } })
    const one = new Rope({ particles: 3 })
    const other = new Rope({ particles: 3 })
    expect(() => world.tie(one, 0, other, 0)).toThrow(Error)
    world.add(one, other)
    expect(() => world.tie(one, 0, other, 0)).not.toThrow()
    expect(() => world.tie(one, 0.5, other, 0)).toThrow(RangeError)
    expect(() => world.tie(one, 1, one, 1)).toThrow(RangeError)
    expect(() => world.tie(one, 0, other, 0, { rest: 0 })).toThrow(RangeError)
    expect(() => world.tie(one, 0, one, 2)).not.toThrow() // a rope tied into a ring
  })
})

describe('SoftBody', () => {
  /** A square of four particles, 1 m a side, joined around and across. */
  const square = () => new Float32Array([0, 0, 0, 1, 1, 0, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1])

  it('rests each spring at the distance of its particles at the start', () => {
    const body = new SoftBody({ positions: square(), springs: [0, 1, 1, 2, 0, 2], give: 2 })
    const { links } = body.weave(0.1)
    expect(links.map(([a, b, , rest]) => [a, b, +rest.toFixed(5)])).toEqual([
      [0, 1, 1],
      [1, 2, 1],
      [0, 2, +Math.SQRT2.toFixed(5)],
    ])
    expect(links[0][5]).toBe(0.002)
  })

  it('finds groups that share no particle', () => {
    const body = new SoftBody({
      positions: square(),
      springs: [0, 1, 1, 2, 2, 3, 3, 0, 0, 2, 1, 3],
    })
    const { links } = body.weave(0.1)
    expect(groupsApart(links)).toBe(true)
  })

  it('takes a spring of its own, and holds what it is told', () => {
    const body = new SoftBody({ positions: square() }).spring(0, 3, { rest: 0.5 }).pin(1, 2)
    const { positions, links } = body.weave(0.1)
    expect(links[0][3]).toBe(0.5)
    expect([3, 7, 11, 15].map((k) => positions[k])).toEqual([1, 0, 0, 1])
  })

  it('refuses what cannot be', () => {
    expect(() => new SoftBody({ positions: new Float32Array(6) })).toThrow(RangeError)
    expect(() => new SoftBody({ positions: square(), springs: [0] })).toThrow(RangeError)
    expect(() => new SoftBody({ positions: square(), springs: [0, 4] })).toThrow(RangeError)
    expect(() => new SoftBody({ positions: square(), springs: [1, 1] })).toThrow(RangeError)
    const twice = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1])
    expect(() => new SoftBody({ positions: twice, springs: [0, 1] }).weave(0.1)).toThrow(RangeError)
  })

  it('goes in a world with particles, and can be tied', () => {
    expect(() => new World().add(new SoftBody({ positions: square() }))).toThrow(Error)
    const world = new World({ particles: { radius: 0.1 } })
    const body = world.add(new SoftBody({ positions: square() }))
    const rope = world.add(new Rope({ particles: 3 }))
    expect(() => world.tie(body, 3, rope, 0)).not.toThrow()
  })
})
