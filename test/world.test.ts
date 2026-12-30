import { afterEach, describe, expect, it, vi } from 'vitest'
import { Body, Ground, Mesh, Particles, Wall, WebGPUUnavailableError, World } from '../src/index.js'

// Only what runs before the GPU is touched: the GPU part is checked by the demos, with no screen.
const ball = () => new Body({ shape: { ball: 1 } })
const two = () => new Particles({ positions: new Float32Array([0, 1, 0, 1, 0, 2, 0, 1]) })

describe('World', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('refuses particles with no radius or a friction below 0, and substeps that are not whole', () => {
    expect(() => new World({ particles: { radius: 0 } })).toThrow(RangeError)
    expect(() => new World({ substeps: 1.5 })).toThrow(RangeError)
    expect(() => new World({ particles: { radius: 0.1, friction: -1 } })).toThrow(RangeError)
  })

  it('refuses a restitution that is not from 0 to 1, when made and when set', () => {
    expect(() => new World({ restitution: 1.5 })).toThrow(RangeError)
    expect(() => new World({ restitution: -0.1 })).toThrow(RangeError)
    expect(() => new World({ restitution: Number.NaN })).toThrow(RangeError)
    const world = new World({ restitution: 0.5 })
    expect(() => world.set({ restitution: 2 })).toThrow(RangeError)
    world.set({ restitution: 1 })
  })

  it('takes one mesh that does not move, beside a ground with hills or without', () => {
    const triangle = () => new Mesh({ positions: [0, 0, 0, 1, 0, 0, 0, 0, -1] })
    const world = new World({ particles: { radius: 0.1 } })
    world.add(triangle())
    expect(() => world.add(triangle())).toThrow('one mesh')
    expect(() => world.prepare(triangle() as never)).toThrow('added, not prepared')
    // after a clear the world has none, and takes another
    world.clear()
    world.add(triangle())
    const hills = new World({
      ground: new Ground({ heights: new Float32Array(4), rows: 2, columns: 2, size: [1, 1] }),
    })
    hills.add(triangle())
  })

  it('has no time left over before it starts: its clock does not run', () => {
    const world = new World()
    expect(world.alpha).toBe(0)
    world.update(1 / 120)
    expect(world.alpha).toBe(0)
  })

  it('requests a device of its own when it starts, if none was given', async () => {
    vi.stubGlobal('navigator', {})
    const world = new World()
    expect(() => world.device).toThrow(Error)
    await expect(world.init()).rejects.toBeInstanceOf(WebGPUUnavailableError)
  })

  it('takes nothing while it starts, and can be given things again if the start fails', async () => {
    // an adapter that answers late, and with none
    const late = () => new Promise((answer) => setTimeout(() => answer(null), 5))
    vi.stubGlobal('navigator', { gpu: { requestAdapter: late } })
    const world = new World()
    world.add(ball())
    const starting = world.init()
    expect(() => world.add(ball())).toThrow(Error)
    expect(() => world.prepare(ball())).toThrow(Error)
    await expect(starting).rejects.toBeInstanceOf(WebGPUUnavailableError)
    expect(() => world.add(ball())).not.toThrow()
  })

  it('does not step before it starts', () => {
    const world = new World()
    world.add(ball())
    expect(world.update(1)).toBe(0)
    expect(() => world.run(1)).toThrow(Error)
    expect(world.isStarted).toBe(false)
  })

  it('takes a thing once, and gives back the first it is given', () => {
    const world = new World()
    const a = ball()
    expect(world.add(a, ball())).toBe(a)
    expect(() => world.add(a)).toThrow(Error)
    const b = ball()
    world.prepare(b)
    expect(() => world.add(b)).toThrow(Error)
    expect(() => world.prepare(a)).toThrow(Error)
  })

  it('takes particles only if it was made for them, with sizes only if it was made with sizes', () => {
    expect(() => new World().add(two())).toThrow(Error)
    const sized = new Particles({
      positions: new Float32Array([0, 1, 0, 1]),
      sizes: new Float32Array([0.05]),
    })
    expect(() => new World({ particles: { radius: 0.1 } }).add(sized)).toThrow(Error)
    expect(() => new World({ particles: { radius: 0.1, sizes: true } }).add(sized)).not.toThrow()
  })

  it('refuses a particle larger than the radius of the world, which is that of the largest', () => {
    const sizes = (...radii: number[]) =>
      new Particles({
        positions: new Float32Array(radii.length * 4).fill(1),
        sizes: new Float32Array(radii),
      })
    const world = () => new World({ particles: { radius: 0.1, sizes: true } })
    expect(() => world().add(sizes(0.05, 0.1))).not.toThrow() // 0.1 as a float is a hair more
    expect(() => world().add(sizes(0.05, 0.12))).toThrow(RangeError)
    expect(() => world().prepare(sizes(0.2))).toThrow(RangeError)
    expect(() => world().add(sizes(Number.NaN))).toThrow(RangeError)
  })

  it('refuses at once a gravity that cannot be, and keeps the one it had', () => {
    const world = new World()
    expect(() => world.set({ gravity: [0, Number.NaN, 0] })).toThrow(RangeError)
    expect(() => world.set({ gravity: [0, -1.62, 0] })).not.toThrow()
  })

  it('prepares particles, and takes back before the start what it was given', () => {
    const world = new World({ particles: { radius: 0.1 } })
    const a = two()
    const b = two()
    world.add(a)
    world.prepare(b)
    expect(() => world.prepare(b)).toThrow(Error)
    world.remove(a, b)
    expect(() => world.add(a, b)).not.toThrow()
    expect(() => world.remove(new Wall({ normal: [0, 1, 0] }))).toThrow(Error)
    expect(() => world.remove(ball())).toThrow(Error)
  })

  it('forgets what it was given when it is cleared', () => {
    const world = new World()
    const a = ball()
    world.add(a)
    world.clear()
    expect(() => world.add(a)).not.toThrow()
  })
})

describe('Wall', () => {
  it('is a plane as three.js says it, with its normal made of length 1', () => {
    expect(new Wall({ normal: [1, 0, 0], constant: 12 }).plane()).toEqual([1, 0, 0, 12])
    expect(new Wall({ normal: [0, 2, 0], constant: 4 }).plane()).toEqual([0, 1, 0, 2])
    expect(new Ground().wall?.plane()).toEqual([0, 1, 0, 0])
  })

  it('refuses a normal with no length, and a constant that is not a number', () => {
    expect(() => new Wall({ normal: [0, 0, 0] })).toThrow(RangeError)
    expect(() => new Wall({ normal: [0, 1, 0], constant: Number.NaN })).toThrow(RangeError)
  })

  it('is given before the start, 6 at most with the ground', () => {
    const wall = () => new Wall({ normal: [0, 1, 0] })
    const world = new World({ ground: new Ground() })
    const first = wall()
    world.add(first, wall(), wall(), wall(), wall())
    expect(() => world.add(first)).toThrow(Error)
    expect(() => world.add(wall())).toThrow(RangeError)
    const bare = new World()
    bare.add(wall(), wall(), wall(), wall(), wall(), wall())
    expect(() => bare.add(wall())).toThrow(RangeError)
  })
})

describe('Particles', () => {
  it('refuses positions that are not four numbers each, and sizes that do not match', () => {
    expect(() => new Particles({ positions: new Float32Array(6) })).toThrow(RangeError)
    expect(() => new Particles({ positions: new Float32Array(0) })).toThrow(RangeError)
    expect(
      () => new Particles({ positions: new Float32Array(8), sizes: new Float32Array(1) }),
    ).toThrow(RangeError)
    expect(
      () => new Particles({ positions: new Float32Array(4), sizes: new Float32Array([0]) }),
    ).toThrow(RangeError)
    expect(two().count).toBe(2)
  })

  it('refuses a 1 / mass below 0, as three numbers each in place of four give, and what is no number', () => {
    const three = new Float32Array([-1, 0.1, -1, -0.9, 0.1, -1, -0.8, 0.1, -1, -0.7, 0.1, -1])
    expect(() => new Particles({ positions: three })).toThrow(/particle 0 has -0.89.* 1 \/ mass/)
    const lost = new Float32Array([0, 1, 0, 1, 0, Number.NaN, 0, 1])
    expect(() => new Particles({ positions: lost })).toThrow(/particle 1 has NaN as its y/)
    const free = new Float32Array([0, 1, 0, Number.POSITIVE_INFINITY])
    expect(() => new Particles({ positions: free })).toThrow(RangeError)
    expect(new Particles({ positions: new Float32Array([-1, -1, -1, 0]) }).count).toBe(1)
  })

  it('refuses starting velocities that are not three numbers for each particle', () => {
    const positions = new Float32Array(8)
    expect(() => new Particles({ positions, velocities: new Float32Array(4) })).toThrow(RangeError)
    expect(
      () => new Particles({ positions, velocities: new Float32Array([0, 0, Number.NaN, 0, 0, 0]) }),
    ).toThrow(RangeError)
    expect(new Particles({ positions, velocities: new Float32Array(6) }).velocities).toHaveLength(6)
  })

  it('takes how many neighbours a body can have, and refuses what cannot be', () => {
    expect(() => new World({ neighbours: 32 })).not.toThrow()
    expect(() => new World({ neighbours: 3 })).toThrow(RangeError)
    expect(() => new World({ neighbours: 257 })).toThrow(RangeError)
    expect(() => new World({ neighbours: 20.5 })).toThrow(RangeError)
  })
})
