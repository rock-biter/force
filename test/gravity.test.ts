import { describe, expect, it } from 'vitest'
import { gravityTable, MAX_GRAVITY_SOURCES, PointGravity } from '../src/index.js'

describe('gravityTable', () => {
  it('takes one vector as one source', () => {
    const { count, sources } = gravityTable([0, -9.81, 0])
    expect(count).toBe(1)
    expect(Array.from(sources.slice(0, 8))).toEqual([0, Math.fround(-9.81), 0, 0, 0, 0, 0, 0])
  })

  it('takes no source as no gravity, and a vector among points', () => {
    expect(gravityTable([]).count).toBe(0)
    const point = new PointGravity({ position: [1, 2, 3], strength: 4, range: 30 })
    const { count, sources } = gravityTable([[0, -1, 0], point])
    expect(count).toBe(2)
    expect(Array.from(sources.slice(8, 16))).toEqual([1, 2, 3, 4, 1, 30, 0, 0])
  })

  it('writes a point with no range as one that reaches everywhere', () => {
    const { sources } = gravityTable([new PointGravity({ position: [0, 0, 0] })])
    expect(sources[5]).toBeGreaterThan(1e29)
  })

  it('writes how the pull falls with the distance', () => {
    const square = new PointGravity({ position: [0, 0, 0], falloff: 'inverse-square', radius: 2 })
    expect(Array.from(gravityTable([square]).sources.slice(6, 8))).toEqual([2, 2])
    const linear = new PointGravity({ position: [0, 0, 0], falloff: 'linear', range: 20 })
    expect(Array.from(gravityTable([linear]).sources.slice(5, 7))).toEqual([20, 1])
  })

  it('reads a source again each time, so one that was changed is another gravity', () => {
    const point = new PointGravity({ position: [0, 0, 0] })
    const before = gravityTable([point]).sources.slice()
    point.position = [5, 0, 0]
    expect(Array.from(gravityTable([point]).sources)).not.toEqual(Array.from(before))
  })

  it('rejects too many sources, and numbers that cannot be', () => {
    const many = Array.from(
      { length: MAX_GRAVITY_SOURCES + 1 },
      () => [0, -1, 0] as [number, number, number],
    )
    expect(() => gravityTable(many)).toThrow(RangeError)
    expect(() => gravityTable([0, Number.NaN, 0])).toThrow(RangeError)
  })

  it('refuses a point that cannot be when it is made, and a field when it is set', () => {
    expect(() => new PointGravity({ position: [0, 0, 0], falloff: 'linear' })).toThrow(RangeError)
    expect(() => new PointGravity({ position: [0, 0, 0], falloff: 'inverse-square' })).toThrow(
      RangeError,
    )
    expect(() => new PointGravity({ position: [0, 0, 0], range: 0 })).toThrow(RangeError)
    const point = new PointGravity({ position: [0, 0, 0], falloff: 'linear', range: 5 })
    expect(() => {
      point.strength = Number.NaN
    }).toThrow(RangeError)
    expect(() => {
      point.range = -1
    }).toThrow(RangeError)
    expect(() => {
      point.position = [0, Number.NaN, 0]
    }).toThrow(RangeError)
    expect(point.strength).toBe(9.81) // what was refused changed nothing
    point.strength = 3
    point.position = [1, 2, 3]
    expect(Array.from(gravityTable([point]).sources.slice(0, 4))).toEqual([1, 2, 3, 3])
    // what two fields say together is checked before the steps: a range with no end, here
    point.range = Number.POSITIVE_INFINITY
    expect(() => gravityTable([point])).toThrow(RangeError)
  })
})
