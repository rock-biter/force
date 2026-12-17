import { describe, expect, it } from 'vitest'
import { Body, Compound, Ground, Hull, type Vec3, World } from '../src/index.js'

// A compound is pure arithmetic: each one here has numbers that can be worked out by hand.

const rotate = (q: ArrayLike<number>, v: ArrayLike<number>): Vec3 => {
  const [x, y, z, w] = [q[0], q[1], q[2], q[3]]
  const cx = y * v[2] - z * v[1]
  const cy = z * v[0] - x * v[2]
  const cz = x * v[1] - y * v[0]
  return [
    v[0] + 2 * (w * cx + y * cz - z * cy),
    v[1] + 2 * (w * cy + z * cx - x * cz),
    v[2] + 2 * (w * cz + x * cy - y * cx),
  ]
}

describe('Compound', () => {
  it('balances a dumbbell of 1 kg and 3 kg half a meter from the heavy end', () => {
    const r = 0.1
    const dumbbell = new Compound([
      { shape: { ball: r }, position: [-1, 0, 0] },
      { shape: { ball: r }, position: [1, 0, 0], density: 3000 },
    ])
    expect(dumbbell.center[0]).toBeCloseTo(0.5, 9)
    // four balls' worth of water: a body of density 1000 weighs 1000 times this
    expect(dumbbell.volume).toBeCloseTo(4 * (4 / 3) * Math.PI * r ** 3, 12)
    // about the bar: only the balls' own 2/5 r². Across it: a quarter of the mass 1.5 m away
    // and three quarters 0.5 m away, 0.75 m² in all, and the balls' own.
    const moments = [...dumbbell.moments].sort((a, b) => a - b)
    expect(moments[0]).toBeCloseTo(0.4 * r * r, 9)
    expect(moments[1]).toBeCloseTo(0.75 + 0.4 * r * r, 9)
    expect(moments[2]).toBeCloseTo(0.75 + 0.4 * r * r, 9)
    // the parts, as placed from the center: 1.5 m and 0.5 m away, along one axis
    const far = dumbbell.parts.map((part) => Math.hypot(...part.position)).sort((a, b) => a - b)
    expect(far[0]).toBeCloseTo(0.5, 9)
    expect(far[1]).toBeCloseTo(1.5, 9)
    expect(dumbbell.half.reduce((a, b) => Math.max(a, b))).toBeCloseTo(1.6, 9)
  })

  it('makes of two half boxes the box they are together', () => {
    const whole = new Compound([
      { shape: { box: [1, 1, 1] }, position: [-0.5, 0, 0] },
      { shape: { box: [1, 1, 1] }, position: [0.5, 0, 0] },
    ])
    expect(whole.center.map((v) => Math.abs(v))).toEqual([0, 0, 0])
    expect(whole.volume).toBeCloseTo(2, 12)
    // a box of 2 × 1 × 1 and 1 kg: (1 + 1) / 12 about its length, (4 + 1) / 12 across
    const moments = [...whole.moments].sort((a, b) => a - b)
    expect(moments[0]).toBeCloseTo(2 / 12, 9)
    expect(moments[1]).toBeCloseTo(5 / 12, 9)
    expect(moments[2]).toBeCloseTo(5 / 12, 9)
    expect([...whole.half].sort((a, b) => a - b)).toEqual(
      [0.5, 0.5, 1].map((v) => expect.closeTo(v, 9)),
    )
  })

  it('says where its center and its axes are among the parts as given', () => {
    // a hammer: a handle along y, and a head of iron across its top
    const parts = [
      { shape: { capsule: [0.03, 0.4] as const }, position: [0, 0, 0] as Vec3, density: 600 },
      { shape: { box: [0.14, 0.06, 0.06] as Vec3 }, position: [0, 0.25, 0] as Vec3, density: 7800 },
    ]
    const hammer = new Compound(parts)
    const handle = (Math.PI * 0.03 ** 2 * 0.4 + (4 / 3) * Math.PI * 0.03 ** 3) * 0.6
    const head = 0.14 * 0.06 * 0.06 * 7.8
    expect(hammer.volume).toBeCloseTo(handle + head, 12)
    // it balances where the two weights do: nearer the head, which is the heavier
    expect(hammer.center[1]).toBeCloseTo((head * 0.25) / (handle + head), 9)
    expect(hammer.center[1]).toBeGreaterThan(0.125)
    // each part, turned and moved back, is where it was given
    hammer.parts.forEach((part, k) => {
      const back = rotate(hammer.turn, part.position)
      for (let a = 0; a < 3; a++)
        expect(back[a] + hammer.center[a]).toBeCloseTo(parts[k].position[a], 9)
    })
    // it turns most easily about its handle
    const about = rotate(
      hammer.turn,
      [0, 1, 2].map((k) => (hammer.moments[k] === Math.min(...hammer.moments) ? 1 : 0)),
    )
    expect(Math.abs(about[1])).toBeCloseTo(1, 6)
  })

  it('has parts of every shape, a hull among them, and writes itself for the GPU', () => {
    const wedge = new Hull([
      [-0.5, 0, -0.5],
      [0.5, 0, -0.5],
      [0.5, 0, 0.5],
      [-0.5, 0, 0.5],
      [0, 0.6, -0.5],
      [0, 0.6, 0.5],
    ])
    const thing = new Compound([
      { shape: { box: [1, 0.2, 1] } },
      { shape: { hull: wedge }, position: [0, 0.3, 0] },
      { shape: { ball: 0.2 }, position: [0, 1, 0] },
      { shape: { capsule: [0.1, 0.5] }, position: [0.4, 0.5, 0] },
    ])
    const texels = thing.texels(() => 99)
    expect(texels.length).toBe((4 + 4 * 3) * 4)
    expect(texels[0]).toBe(4)
    // the shape of each part: a box 0, a hull 3 and where it starts, a ball 1, a capsule 2
    expect([0, 1, 2, 3].map((k) => texels[(4 + k * 3) * 4 + 3])).toEqual([0, 102, 1, 2])
    const world = new World({ ground: new Ground() })
    expect(world.shapeOf(thing)).toBeUndefined()
    world.add(new Body({ shape: { compound: thing } }))
    // after the cube a box is taken for, the wedge, then the compound: below 0
    const start = world.shapeOf(wedge)
    expect(start).toBe(3 + 42)
    expect(world.shapeOf(thing)).toBe(-1 - (42 + wedge.texels().length / 4))
  })

  it('refuses what cannot be', () => {
    expect(() => new Compound([])).toThrow(RangeError)
    expect(() => new Compound(Array.from({ length: 17 }, () => ({ shape: { ball: 1 } })))).toThrow(
      RangeError,
    )
    expect(() => new Compound([{ shape: { ball: 0 } }])).toThrow(RangeError)
    expect(() => new Compound([{ shape: { ball: 1 }, density: -1 }])).toThrow(RangeError)
    const inner = new Compound([{ shape: { ball: 1 } }])
    // biome-ignore lint/suspicious/noExplicitAny: what the types refuse, tried anyway
    expect(() => new Compound([{ shape: { compound: inner } as any }])).toThrow(TypeError)
  })
})
