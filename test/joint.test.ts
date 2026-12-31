import { describe, expect, it } from 'vitest'
import { Bodies, Body, Cloth, Joint, Rope, World } from '../src/index.js'
import { JOINT_FLOATS, JOINT_STATE, JointTable, jointRowsAt } from '../src/joint-table.js'

// Only what runs before the GPU is touched: what a joint does is measured in chapters 203 and 204.

const crate = (position: readonly [number, number, number] = [0, 0, 0]) =>
  new Body({ shape: { box: [1, 1, 1] }, position })
const nothing = async () => undefined

/** A table with bodies in a world of their own, so that they have an index. */
const tableOf = (...bodies: Body[]) => {
  const all = new Bodies(8)
  for (const body of bodies) all.add(body)
  return new JointTable(8)
}
const row = (joint: Joint) => {
  const floats = new Float32Array(JOINT_FLOATS)
  joint.write(floats)
  return floats
}

describe('Joint', () => {
  it('asks for what its type needs', () => {
    const b = crate()
    expect(() => new Joint({ type: 'ball', b } as never)).toThrow(TypeError)
    expect(() => new Joint({ type: 'hinge', b, at: [0, 0, 0] } as never)).toThrow(TypeError)
    expect(() => new Joint({ type: 'slider', b } as never)).toThrow(TypeError)
    expect(() => new Joint({ type: 'rubber', b } as never)).toThrow(TypeError)
    expect(() => new Joint({ type: 'fixed' } as never)).toThrow(TypeError)
    expect(() => new Joint({ type: 'fixed', a: b, b })).toThrow()
    expect(() => new Joint({ type: 'distance', b })).toThrow(TypeError) // from where in the world?
    expect(new Joint({ type: 'distance', b, from: [0, 2, 0] }).type).toBe('distance')
    expect(new Joint({ type: 'distance', a: crate(), b }).type).toBe('distance')
  })

  it('refuses numbers that cannot be', () => {
    const b = crate()
    const hinge = { type: 'hinge', b, at: [0, 0, 0], axis: [0, 1, 0] } as const
    expect(() => new Joint({ ...hinge, axis: [0, 0, 0] })).toThrow(RangeError)
    expect(() => new Joint({ ...hinge, limits: [1, 0] })).toThrow(RangeError)
    expect(() => new Joint({ ...hinge, breakForce: 0 })).toThrow(RangeError)
    expect(() => new Joint({ ...hinge, spring: { frequency: 0 } })).toThrow(RangeError)
    expect(() => new Joint({ ...hinge, motor: { speed: Number.NaN } })).toThrow(RangeError)
    expect(() => new Joint({ type: 'distance', b, from: [0, 2, 0], limits: [-1, 1] })).toThrow(
      RangeError,
    )
  })

  it('has one of a motor, a spring and a friction, and only where something is free', () => {
    const b = crate()
    const hinge = { type: 'hinge', b, at: [0, 0, 0], axis: [0, 1, 0] } as const
    expect(() => new Joint({ ...hinge, friction: 1, motor: { speed: 1 } })).toThrow(RangeError)
    expect(() => new Joint({ type: 'fixed', b, friction: 1 } as never)).toThrow(RangeError)
    expect(
      () => new Joint({ type: 'ball', b, at: [0, 0, 0], motor: { speed: 1 } } as never),
    ).toThrow(RangeError)
    expect(() => new Joint({ ...hinge, cone: 1 } as never)).toThrow(RangeError)
  })

  it('takes a new setting only if it can be, and one drive in place of another', () => {
    const b = crate()
    const joint = new Joint({ type: 'slider', b, axis: [1, 0, 0], motor: { speed: 2 } })
    expect(() => joint.set({ limits: [2, 1] })).toThrow(RangeError)
    expect(row(joint)[24]).toBe(2) // the motor is still there
    joint.set({ spring: { frequency: 3, to: 0.5 } })
    const now = row(joint)
    expect([now[24], now[28], now[25]]).toEqual([0, 3, 0.5])
    joint.set({ spring: false })
    expect(new Uint32Array(row(joint).buffer)[23]).toBe(0) // nothing drives it
  })

  it('says its axis as the turn that takes X to it', () => {
    const joint = new Joint({ type: 'hinge', b: crate(), at: [1, 2, 3], axis: [0, 0, 5] })
    const now = row(joint)
    expect(Array.from(now.subarray(4, 7))).toEqual([1, 2, 3])
    const [x, y, z, w] = now.subarray(12, 16)
    // X turned by it: the first column of the matrix of a quaternion
    expect(1 - 2 * (y * y + z * z)).toBeCloseTo(0, 5)
    expect(2 * (x * z - w * y)).toBeCloseTo(1, 5)
  })
})

describe('JointTable', () => {
  it('lists the joints of each body, and the bodies that have some', () => {
    const [a, b, c] = [crate(), crate(), crate()]
    const table = tableOf(a, b, c)
    table.add(new Joint({ type: 'distance', a, b }), nothing)
    table.add(new Joint({ type: 'distance', a: b, b: c }), nothing)
    table.add(new Joint({ type: 'distance', b: c, from: [0, 2, 0] }), nothing) // to the world
    const pieces = table.changes()
    const heads = pieces.find(({ at }) => at === 0)?.data as Uint32Array
    expect(Array.from(heads.subarray(0, 12))).toEqual(
      [0, 1, 0, 0, 0, 2, 1, 0, 1, 2, 2, 0], // the first joint, how many, and the list
    )
    expect(table.held).toBe(3)
    // each row is written whole: 256 bytes, after 16 for each body there is room for
    const rows = pieces.filter(({ at }) => at > 0)
    expect(rows.map(({ at }) => at)).toEqual([0, 1, 2].map((k) => jointRowsAt(8) + k * 256))
    // body b: from joint 0, where it is the second, to joint 1, where it is the first
    expect(rows[0].data[3]).toBe(1)
    expect(rows[1].data[2]).toBe(0xffffffff)
    expect(table.changes()).toEqual([])
  })

  it('writes only what changed, and never what the GPU keeps', () => {
    const [a, b] = [crate(), crate()]
    const table = tableOf(a, b)
    const joint = new Joint({ type: 'hinge', a, b, at: [0, 0, 0], axis: [0, 1, 0] })
    table.add(joint, nothing)
    table.changes()
    table.takeStirred()
    joint.set({ limits: [-1, 1], motor: { speed: 3 } })
    const written = table
      .changes()
      .flatMap(({ at, data }) => Array.from(data, (_, k) => (at - jointRowsAt(8)) / 4 + k))
    expect(written.sort((p, q) => p - q)).toEqual([11, 20, 21, 23, 24, 25, 26, 27, 28])
    expect(written).not.toContain(JOINT_STATE)
    expect(table.takeStirred()).toEqual([a, b]) // both wake
  })

  it('frees the length of a rod that is given a spring, and holds it again without', () => {
    const [a, b] = [crate(), crate()]
    const table = tableOf(a, b)
    const rod = new Joint({ type: 'distance', a, b })
    table.add(rod, nothing)
    const AS_LONG = 4 // the flag: as long as it is then
    const flags = () => new Uint32Array(row(rod).buffer)[11] & AS_LONG
    expect(flags()).toBe(AS_LONG)
    table.changes()
    rod.set({ spring: { frequency: 1 } })
    expect([flags(), row(rod)[20], row(rod)[21]]).toEqual([0, 0, 1e9])
    const written = table.changes().flatMap(({ at }) => (at - jointRowsAt(8)) / 4)
    expect(written).toContain(20) // its two ends are written too, not only the spring
    rod.set({ spring: false })
    expect(flags()).toBe(AS_LONG)
  })

  it('is not broken any more once it is taken out', () => {
    const [a, b] = [crate(), crate()]
    const table = tableOf(a, b)
    const weld = new Joint({ type: 'fixed', a, b, breakForce: 10 })
    table.add(weld, nothing)
    weld.broke()
    expect(weld.broken).toBe(true)
    table.remove(weld) // so that `if (weld.broken) world.remove(weld)` can run at every frame
    expect(weld.broken).toBe(false)
  })

  it('fills the hole a joint left', () => {
    const [a, b, c] = [crate(), crate(), crate()]
    const table = tableOf(a, b, c)
    const first = new Joint({ type: 'distance', a, b })
    table.add(first, nothing)
    table.add(new Joint({ type: 'distance', a: b, b: c }), nothing)
    table.changes()
    table.remove(first)
    expect(first.index).toBe(-1)
    expect(() => table.remove(first)).toThrow()
    table.changes()
    expect([table.rows, table.held]).toEqual([2, 2])
    const next = new Joint({ type: 'distance', a, b: c })
    table.add(next, nothing)
    expect(next.index).toBe(0)
    expect(table.of(c).length).toBe(2)
  })

  it('says once that joints came in, not that one was told otherwise', () => {
    const [a, b] = [crate(), crate()]
    const table = tableOf(a, b)
    expect(table.takeCame()).toBe(false)
    const joint = new Joint({ type: 'distance', a, b })
    table.add(joint, nothing)
    expect(table.takeCame()).toBe(true)
    joint.set({ breakForce: 10 })
    expect(table.takeCame()).toBe(false)
    table.remove(joint)
    expect(table.takeCame()).toBe(false)
  })

  it('gives two joined bodies two colors, and none to those that do not move', () => {
    const all = Array.from({ length: 6 }, () => crate())
    const table = tableOf(...all)
    for (let k = 1; k < 6; k++)
      table.add(new Joint({ type: 'distance', a: all[k - 1], b: all[k] }), nothing)
    table.add(new Joint({ type: 'distance', a: all[1], b: all[3] }), nothing)
    const colors = table.colors((body) => body !== 0)
    expect(colors[0]).toBe(0)
    for (const { a, b } of table.all) {
      if (a && a !== all[0]) expect(colors[a.index]).not.toBe(colors[b.index])
    }
  })
})

describe('a rope or a cloth tied to a body', () => {
  it('keeps the mass of what is tied, and says to what', () => {
    const [load, bar] = [crate(), crate()]
    const rope = new Rope({ particles: 5, mass: 0.5 }).pinStart().pinEnd(load).pin(2, bar)
    const { positions, tied } = rope.weave(0.1)
    expect([0, 1, 2, 3, 4].map((k) => positions[k * 4 + 3])).toEqual([0, 2, 2, 2, 2])
    expect([...(tied ?? [])]).toEqual([
      [2, bar],
      [4, load],
    ])
    const cloth = new Cloth({ columns: 3, rows: 2 }).pinRow(0, load).pin(0, 1)
    expect(cloth.weave(0.1).tied?.size).toBe(3)
    expect(cloth.tiedTo).toEqual([load, load, load])
    expect(() => rope.pin(1, load, bar)).toThrow(TypeError)
  })

  it('has a tether between two places it is held at, when one is a body', () => {
    const [load, bar] = [crate(), crate()]
    const rope = (give = 0) => new Rope({ particles: 5, give }).pinStart().pinEnd(load)
    const [tether, ...more] = rope().tethers(0.1)
    expect([tether.type, tether.a, tether.b, more.length]).toEqual(['distance', undefined, load, 0])
    expect(row(tether)[21]).toBeCloseTo(0.8, 5) // four pieces of 20 cm
    expect(rope(1).tethers(0.1)).toEqual([]) // made to give
    expect(new Rope({ particles: 5 }).pinEnd(load).tethers(0.1)).toEqual([])
    expect(rope().pin(2, bar).tethers(0.1).length).toBe(2)
    // tied twice to one body: nothing to keep near
    expect(new Rope({ particles: 5 }).pinStart(load).pinEnd(load).tethers(0.1)).toEqual([])
  })
})

describe('joints in a world', () => {
  it('leaves with a body taken back before init', () => {
    const world = new World()
    const [a, b] = [crate(), crate()]
    world.add(a, b)
    const joint = world.add(new Joint({ type: 'distance', a, b }))
    world.remove(a)
    expect(() => world.remove(joint)).toThrow() // it went with it
  })
})
