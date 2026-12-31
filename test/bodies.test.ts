import { describe, expect, it } from 'vitest'
import {
  BODY_FLOATS,
  BODY_WGSL,
  Bodies,
  Body,
  type Quat,
  SHAPE_BALL,
  SHAPE_BOX,
  SHAPE_CAPSULE,
  writeBody,
} from '../src/index.js'
import engine from '../src/shaders/bodies.wgsl?raw'

const rowOf = (options: Parameters<typeof writeBody>[1]) => {
  const row = new Float32Array(BODY_FLOATS)
  writeBody(row, options)
  return Array.from(row)
}

describe('writeBody', () => {
  it('writes a box by its half sizes, and its mass from its density', () => {
    const row = rowOf({ shape: { box: [1, 2, 4] }, position: [1, 2, 3], density: 500 })
    expect(row.slice(0, 4)).toEqual([1, 2, 3, 4000]) // 8 m³ at 500 kg/m³
    expect(row.slice(4, 8)).toEqual([0, 0, 0, 1])
    expect(row.slice(16, 19)).toEqual([0.5, 1, 2])
    expect(row[20]).toBe(SHAPE_BOX)
    expect(row[22]).toBe(0)
  })

  it('writes a ball by its radius three times', () => {
    const row = rowOf({ shape: { ball: 0.5 }, mass: 3 })
    expect(row[3]).toBe(3)
    expect(row.slice(16, 19)).toEqual([0.5, 0.5, 0.5])
    expect(row[20]).toBe(SHAPE_BALL)
  })

  it('writes a capsule by the box around it, and its mass from a cylinder and a ball', () => {
    const row = rowOf({ shape: { capsule: [0.5, 2] }, density: 1000 })
    expect(row.slice(16, 19)).toEqual([0.5, 1.5, 0.5]) // radius, half its straight part + radius
    expect(row[20]).toBe(SHAPE_CAPSULE)
    const volume = Math.PI * 0.25 * 2 + (4 / 3) * Math.PI * 0.125
    expect(row[3]).toBeCloseTo(1000 * volume, 2)
  })

  it('takes a capsule of no length, and refuses a radius of 0 or a length below 0', () => {
    expect(rowOf({ shape: { capsule: [0.5, 0] } }).slice(16, 19)).toEqual([0.5, 0.5, 0.5])
    expect(() => rowOf({ shape: { capsule: [0, 1] } })).toThrow(RangeError)
    expect(() => rowOf({ shape: { capsule: [0.5, -1] } })).toThrow(RangeError)
    expect(() => rowOf({ shape: { capsule: [0.5, Number.NaN] } })).toThrow(RangeError)
  })

  it('gives a mass of 0 to a body that is fixed or kinematic, and marks the kinematic one', () => {
    const fixed = rowOf({ type: 'fixed', shape: { ball: 1 }, mass: 9 })
    const kinematic = rowOf({ type: 'kinematic', shape: { ball: 1 } })
    expect([fixed[3], fixed[22]]).toEqual([0, 0])
    expect([kinematic[3], kinematic[22]]).toEqual([0, 1])
  })

  it('makes the turn of length 1', () => {
    expect(rowOf({ shape: { ball: 1 }, turn: [0, 0, 0, 5] }).slice(4, 8)).toEqual([0, 0, 0, 1])
  })

  it('rejects sizes, masses and turns that cannot be', () => {
    expect(() => rowOf({ shape: { ball: 0 } })).toThrow(RangeError)
    expect(() => rowOf({ shape: { box: [1, -1, 1] } })).toThrow(RangeError)
    expect(() => rowOf({ shape: { ball: 1 }, mass: 0 })).toThrow(RangeError)
    expect(() => rowOf({ shape: { ball: 1 }, density: Number.NaN })).toThrow(RangeError)
    expect(() => rowOf({ shape: { ball: 1 }, turn: [0, 0, 0, 0] })).toThrow(RangeError)
  })
})

describe('Bodies', () => {
  it('fills its rows in order, and says when it is full', () => {
    const bodies = new Bodies(2)
    expect(bodies.add(new Body({ shape: { ball: 1 } })).index).toBe(0)
    expect(bodies.add(new Body({ shape: { ball: 2 } })).index).toBe(1)
    expect(bodies.count).toBe(2)
    expect(bodies.data[BODY_FLOATS + 16]).toBe(2)
    expect(() => bodies.add(new Body({ shape: { ball: 1 } }))).toThrow(RangeError)
  })

  it('writes a new body once, and then leaves it to the simulation', () => {
    const bodies = new Bodies(1)
    bodies.add(new Body({ shape: { ball: 1 } }))
    expect(bodies.changes(1 / 60).map((change) => change.index)).toEqual([0])
    expect(bodies.changes(1 / 60)).toEqual([])
  })

  it('takes a kinematic body where it must be, at the speed that gets it there', () => {
    const bodies = new Bodies(1)
    const hand = bodies.add(
      new Body({ type: 'kinematic', shape: { ball: 1 }, position: [1, 0, 0] }),
    )
    bodies.changes(0.5)
    hand.moveTo([2, 0, 4])
    const [moving] = bodies.changes(0.5)
    expect(Array.from(moving.row.slice(0, 3))).toEqual([1, 0, 0]) // where it is now
    expect(Array.from(moving.row.slice(8, 11))).toEqual([2, 0, 8]) // 1 m and 4 m in half a second
    // Then it has arrived: one more write, with no speed, and after that none.
    const [stopped] = bodies.changes(0.5)
    expect(Array.from(stopped.row.slice(0, 3))).toEqual([2, 0, 4])
    expect(Array.from(stopped.row.slice(8, 11))).toEqual([0, 0, 0])
    expect(bodies.changes(0.5)).toEqual([])
  })

  it('turns a kinematic body as it must be, at the spin that gets it there the short way', () => {
    const bodies = new Bodies(1)
    const table = bodies.add(new Body({ type: 'kinematic', shape: { box: [2, 1, 2] } }))
    bodies.changes(0.5)
    const half = Math.SQRT1_2
    table.turnTo([0, 3 * half, 0, 3 * half]) // a quarter of a turn about y, of any length
    const [turning] = bodies.changes(0.5)
    expect(Array.from(turning.row.slice(4, 8))).toEqual([0, 0, 0, 1]) // how it is now
    expect(turning.row[13]).toBeCloseTo(Math.PI, 5) // π/2 in half a second
    expect([turning.row[12], turning.row[14]]).toEqual([0, 0])
    // Then it is there: one more write, with no spin, and after that none.
    const [stopped] = bodies.changes(0.5)
    expect(stopped.row[5]).toBeCloseTo(half, 6)
    expect(Array.from(stopped.row.slice(12, 15))).toEqual([0, 0, 0])
    expect(bodies.changes(0.5)).toEqual([])
    // the same turn said with the other sign is no turn; three quarters are one the other way
    table.turnTo([0, -half, 0, -half])
    expect(Math.abs(bodies.changes(1)[0].row[13])).toBeLessThan(1e-6)
    table.turnTo([0, -half, 0, half])
    expect(Math.abs(bodies.changes(1)[0].row[13])).toBeCloseTo(Math.PI, 5)
  })

  it('spins about any axis, from any turn', () => {
    const bodies = new Bodies(1)
    const from: [number, number, number, number] = [0.5, 0.5, 0.5, 0.5] // x to y, y to z, z to x
    const body = bodies.add(new Body({ type: 'kinematic', shape: { ball: 1 }, turn: from }))
    bodies.changes(1)
    // 0.2 radians about the x of the world, after `from`
    const [s, c] = [Math.sin(0.1), Math.cos(0.1)]
    body.turnTo([(s + c) / 2, (c - s) / 2, (c + s) / 2, (c - s) / 2])
    const [change] = bodies.changes(1)
    expect(change.row[12]).toBeCloseTo(0.2, 6)
    expect(change.row[13]).toBeCloseTo(0, 6)
    expect(change.row[14]).toBeCloseTo(0, 6)
  })

  it('keeps the turn it was given when it is moved, placed or given another shape', () => {
    const bodies = new Bodies(1)
    const body = bodies.add(new Body({ type: 'kinematic', shape: { ball: 1 } }))
    body.turnTo([1, 0, 0, 0])
    bodies.changes(1)
    const turn = () => Array.from(bodies.changes(1)[0].row.slice(4, 8))
    body.moveTo([1, 0, 0])
    expect(turn()).toEqual([1, 0, 0, 0])
    body.reshape({ ball: 2 })
    expect(turn()).toEqual([1, 0, 0, 0])
    body.place([0, 2, 0])
    expect(turn()).toEqual([1, 0, 0, 0])
    body.reset({ turn: [0, 0, 0, 1] })
    expect(turn()).toEqual([0, 0, 0, 1])
  })

  it('enters where it was told to be before, and reads a point once', () => {
    const body = new Body({ type: 'kinematic', shape: { ball: 1 } })
    const point: [number, number, number] = [3, 0, 0]
    body.moveTo(point)
    body.turnTo([0, 1, 0, 0])
    point[0] = 9 // the page uses the same three numbers for something else
    const bodies = new Bodies(1)
    bodies.add(body)
    const [entered] = bodies.changes(1)
    expect(Array.from(entered.row.slice(0, 3))).toEqual([3, 0, 0])
    expect(Array.from(entered.row.slice(4, 8))).toEqual([0, 1, 0, 0])
    expect(Array.from(entered.row.slice(8, 11))).toEqual([0, 0, 0])
  })

  it('goes at one speed whether a frame has a step, none or two', () => {
    const step = 1 / 60
    // frames of 1/90 s, on which steps of 1/60 s fall as 0, 1, 1, 0, 1, 1
    const bodies = new Bodies(1)
    const paddle = bodies.add(new Body({ type: 'kinematic', shape: { ball: 1 } }))
    bodies.changes(step)
    let steps = 0
    for (let frame = 1; frame <= 90; frame++) {
      const now = frame / 90
      paddle.moveTo([2 * now, 0, 0]) // 2 m/s
      paddle.turnTo([0, Math.sin(1.5 * now), 0, Math.cos(1.5 * now)]) // 3 radians a second
      const run = Math.floor(now / step + 1e-9) - steps
      if (run === 0) continue
      const rest = now - (steps + run) * step
      const [{ row }] = bodies.changes(run * step, rest)
      expect(row[0]).toBeCloseTo(2 * steps * step, 5) // where it was at the end of the last steps
      expect(row[8]).toBeCloseTo(2, 4)
      expect(row[13]).toBeCloseTo(3, 4)
      steps += run
    }
    // told no more, it arrives with the next steps, and stops
    paddle.moveTo([3, 0, 0])
    bodies.changes(step, step / 2)
    const [arriving] = bodies.changes(step, step / 4)
    expect(arriving.row[0] + arriving.row[8] * step).toBeCloseTo(3, 5)
    const [stopped] = bodies.changes(step, 0)
    expect([stopped.row[0], stopped.row[8]]).toEqual([3, 0])
    expect(bodies.changes(step)).toEqual([])
  })

  it('places a body at once, with no speed', () => {
    const bodies = new Bodies(1)
    const hand = bodies.add(new Body({ type: 'kinematic', shape: { ball: 1 } }))
    bodies.changes(1)
    hand.place([0, 5, 0])
    const [placed] = bodies.changes(1)
    expect(Array.from(placed.row.slice(0, 3))).toEqual([0, 5, 0])
    expect(Array.from(placed.row.slice(8, 11))).toEqual([0, 0, 0])
  })

  it('changes the shape of a body where it is', () => {
    const bodies = new Bodies(1)
    const hand = bodies.add(new Body({ type: 'kinematic', shape: { ball: 1 } }))
    hand.moveTo([3, 0, 0])
    bodies.changes(1)
    hand.reshape({ ball: 2 })
    const [grown] = bodies.changes(1)
    expect(Array.from(grown.row.slice(0, 3))).toEqual([3, 0, 0])
    expect(grown.row[16]).toBe(2)
  })

  it('changes the shape of a dynamic body by its sizes and its mass alone', () => {
    const bodies = new Bodies(1)
    const crate = bodies.add(new Body({ shape: { box: [1, 1, 1] }, position: [0, 5, 0] }))
    const [added] = bodies.changes(1)
    expect(added.anew).toBe(true)
    crate.reshape({ box: [2, 2, 2] })
    // where it is and how fast it goes are not written: the GPU has moved it since
    const parts = bodies.changes(1)
    expect(parts.map((change) => change.part)).toEqual([
      { offset: 3, length: 1 },
      { offset: 16, length: 3 },
      { offset: 20, length: 1 },
    ])
    expect(parts.map((change) => change.anew)).toEqual([true, undefined, undefined])
    expect(parts[0].row[3]).toBe(8000) // the mass of its new volume
    expect(Array.from(parts[0].row.slice(16, 19))).toEqual([1, 1, 1])
    expect(bodies.changes(1)).toEqual([])
    // a body made with a mass keeps it, and one placed in the same turn is written whole
    const ball = new Body({ shape: { ball: 1 }, mass: 5 })
    const other = new Bodies(1)
    other.add(ball)
    other.changes(1)
    ball.place([0, 2, 0])
    ball.reshape({ ball: 2 })
    const [whole] = other.changes(1)
    expect(whole.part).toBeUndefined()
    expect(whole.row[3]).toBe(5)
    expect(whole.row[16]).toBe(2)
  })

  it('refuses at once a shape or a mass that cannot be, and stays as it was', () => {
    const bodies = new Bodies(1)
    const ball = bodies.add(new Body({ shape: { ball: 1 } }))
    bodies.changes(1)
    expect(() => ball.reshape({ ball: 0 })).toThrow(RangeError)
    expect(() => ball.reset({ shape: { box: [1, 0, 1] } })).toThrow(RangeError)
    expect(() => ball.reset({ mass: -1 })).toThrow(RangeError)
    expect(() => ball.reset({ turn: [0, 0, 0, 0] })).toThrow(RangeError)
    expect(bodies.changes(1)).toEqual([]) // nothing to write: nothing changed
  })

  it('says a body placed or made again is another to its sleep, and one that travels is not', () => {
    const bodies = new Bodies(2)
    const crate = bodies.add(new Body({ shape: { box: [1, 1, 1] } }))
    const hand = bodies.add(new Body({ type: 'kinematic', shape: { ball: 1 } }))
    bodies.changes(1)
    crate.place([0, 5, 0])
    hand.moveTo([1, 0, 0])
    const [placed, moving] = bodies.changes(1)
    expect(placed.anew).toBe(true)
    expect(moving.anew).toBeUndefined()
  })

  it('makes a body again, with a speed, and as one that already moved so', () => {
    const bodies = new Bodies(1)
    const ball = bodies.add(new Body({ shape: { ball: 1 }, mass: 5, spin: [1, 0, 0] }))
    bodies.changes(1)
    ball.reset({ position: [1, 2, 3], velocity: [0, -4, 0], mass: 50 })
    const [again] = bodies.changes(1)
    expect(Array.from(again.row.slice(0, 4))).toEqual([1, 2, 3, 50])
    expect(Array.from(again.row.slice(8, 12))).toEqual([0, -4, 0, -4])
    expect(Array.from(again.row.slice(12, 15))).toEqual([0, 0, 0])
    expect(bodies.changes(1)).toEqual([])
  })

  it('scales gravity for a body, and writes only that number when it changes', () => {
    const bodies = new Bodies(2)
    const balloon = bodies.add(new Body({ shape: { ball: 1 }, gravityScale: -0.2 }))
    const [added] = bodies.changes(1)
    expect(added.row[23]).toBeCloseTo(-0.2)
    expect(added.part).toBeUndefined()
    balloon.gravityScale = 2
    const [scaled] = bodies.changes(1)
    expect(scaled.part).toEqual({ offset: 23, length: 1 })
    expect(scaled.row[23]).toBe(2)
    expect(bodies.changes(1)).toEqual([])
    expect(() => new Body({ shape: { ball: 1 }, gravityScale: Number.NaN })).toThrow(RangeError)
  })

  it('is empty after clear, with room for as many again', () => {
    const bodies = new Bodies(2)
    bodies.add(new Body({ shape: { ball: 1 } }))
    bodies.add(new Body({ shape: { ball: 1 } }))
    bodies.clear()
    expect(bodies.count).toBe(0)
    expect(bodies.data.every((v) => v === 0)).toBe(true)
    expect(bodies.add(new Body({ shape: { ball: 2 } })).index).toBe(0)
  })

  it('takes a body that is in a table no more than once, and lets it enter again after clear', () => {
    const bodies = new Bodies(2)
    const ball = new Body({ shape: { ball: 1 } })
    expect(ball.index).toBe(-1)
    bodies.add(ball)
    expect(() => bodies.add(ball)).toThrow(Error)
    bodies.clear()
    expect(ball.index).toBe(-1)
    expect(bodies.add(ball).index).toBe(0)
  })

  it('keeps a command given before the body enters, and writes it when it does', () => {
    const ball = new Body({ shape: { ball: 1 } })
    ball.place([0, 7, 0])
    const bodies = new Bodies(1)
    bodies.add(ball)
    const [added] = bodies.changes(1)
    expect(Array.from(added.row.slice(0, 3))).toEqual([0, 7, 0])
  })

  it('leaves a hole where a body left, and fills it with the next body', () => {
    const bodies = new Bodies(3)
    const [a, b, c] = [1, 2, 3].map((r) => bodies.add(new Body({ shape: { ball: r } })))
    bodies.changes(1)
    bodies.remove(b)
    expect(b.index).toBe(-1)
    expect(bodies.count).toBe(3)
    expect(bodies.bodyCount).toBe(2)
    // the hole: no size, no mass, far above, written once
    const [hole] = bodies.changes(1)
    expect(hole.index).toBe(1)
    expect(Array.from(hole.row.slice(16, 19))).toEqual([0, 0, 0])
    expect(hole.row[1]).toBeGreaterThan(1000)
    expect(bodies.changes(1)).toEqual([])
    expect(() => bodies.remove(b)).toThrow(Error)
    // the next body takes the hole, and the one that left can come back
    const d = bodies.add(new Body({ shape: { ball: 4 } }))
    expect(d.index).toBe(1)
    expect(() => bodies.add(b)).toThrow(RangeError)
    bodies.remove(a)
    expect(bodies.add(b).index).toBe(0)
    expect([c.index, bodies.bodyCount]).toEqual([2, 3])
  })

  it('lets only a kinematic body be moved', () => {
    const body = new Bodies(1).add(new Body({ shape: { ball: 1 } }))
    expect(() => body.moveTo([0, 0, 0])).toThrow(TypeError)
    expect(() => body.turnTo([0, 0, 0, 1])).toThrow(TypeError)
    const hand = new Body({ type: 'kinematic', shape: { ball: 1 } })
    expect(() => hand.turnTo([0, 0, 0, 0])).toThrow(RangeError)
    expect(() => hand.turnTo([0, Number.NaN, 0, 1])).toThrow(RangeError)
    expect(() => hand.turnTo([0, 1, 0] as unknown as Quat)).toThrow(RangeError)
    // one that is not a number would stay in the body for good
    expect(() => hand.moveTo([Number.NaN, 0, 0])).toThrow(RangeError)
    expect(() => hand.place([0, Number.POSITIVE_INFINITY, 0])).toThrow(RangeError)
    expect(() => new Body({ shape: { ball: 1 }, position: [0, Number.NaN, 0] })).toThrow(RangeError)
  })
})

describe('BODY_WGSL', () => {
  /** The fields of `struct Body` in a shader's text, in order, each as `name: type`. */
  const fields = (code: string) => {
    const body = /struct Body \{([^}]*)\}/.exec(code)?.[1] ?? ''
    return [...body.replace(/\/\/.*$/gm, '').matchAll(/(\w+)\s*:\s*(\w+)/g)].map(
      ([, name, type]) => `${name}: ${type}`,
    )
  }
  const sizes: Record<string, number> = { f32: 1, vec2f: 2, vec3f: 3, vec4f: 4 }

  it('is the row the shaders of the engine read', () => {
    expect(fields(BODY_WGSL)).toEqual(fields(engine))
  })

  it('has as many numbers as a row', () => {
    const numbers = fields(BODY_WGSL).map(
      (field) => sizes[field.split(': ')[1] ?? ''] ?? Number.NaN,
    )
    expect(numbers.reduce((sum, each) => sum + each, 0)).toBe(BODY_FLOATS)
  })
})
