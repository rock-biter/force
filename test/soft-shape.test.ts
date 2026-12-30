import { describe, expect, it } from 'vitest'
import { Body } from '../src/bodies.js'
import { type Cage, CUBE_TETS, cageOf, carriedBy, farOf, sideFor } from '../src/cage.js'
import { Compound } from '../src/compound.js'
import { Hull } from '../src/hull.js'
import { farFrom } from '../src/shape-distance.js'
import { SoftBody } from '../src/soft-body.js'
import { halfOf, packFields, yieldOf } from '../src/soft-passes.js'
import { World } from '../src/world.js'

/** A box of triangles around the origin, as a three.js `BoxGeometry` gives it: no index. */
function boxSurface(x: number, y: number, z: number): number[] {
  const [a, b, c] = [x / 2, y / 2, z / 2]
  const corner = (i: number) => [i & 1 ? a : -a, i & 2 ? b : -b, i & 4 ? c : -c]
  // the four corners of each face, in order around it
  const faces = [
    [0, 1, 3, 2],
    [4, 6, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 5, 7, 3],
  ]
  return faces.flatMap(([p, q, r, s]) => [p, q, r, p, r, s].flatMap(corner))
}

/** Where a point is, by the four nodes that carry it. */
function whereIs(cage: Cage, nodes: ArrayLike<number>, weights: ArrayLike<number>): number[] {
  const p = [0, 0, 0]
  for (let k = 0; k < 4; k++) {
    for (let a = 0; a < 3; a++) p[a] += weights[k] * cage.nodes[nodes[k] * 3 + a]
  }
  return p
}

const boxFar = (p: readonly number[], half: readonly number[]) => {
  const q = p.map((v, a) => Math.abs(v) - half[a])
  return Math.hypot(...q.map((v) => Math.max(v, 0))) + Math.min(Math.max(...q), 0)
}

describe('the cage of a soft body', () => {
  it('covers a box that fits its cubes with full ones', () => {
    const cage = cageOf({ box: [0.6, 0.4, 0.2] }, 0.1)
    expect(cage.cubes).toHaveLength(6 * 4 * 2)
    expect(cage.shares).toHaveLength(7 * 5 * 3)
    expect(cage.volume).toBeCloseTo(0.6 * 0.4 * 0.2)
    for (const { fill } of cage.cubes) expect(fill).toBeCloseTo(1)
  })

  it('covers every cube a shape touches, and knows its volume', () => {
    const cage = cageOf({ ball: 0.3 }, 0.1)
    expect(cage.volume).toBeCloseTo((4 / 3) * Math.PI * 0.027, 3)
    // a point of the surface is always in a cube: no weight much below 0
    for (let k = 0; k < 200; k++) {
      const y = 1 - (2 * (k + 0.5)) / 200
      const ring = Math.sqrt(1 - y * y)
      const p = [0.3 * ring * Math.cos(k * 2.4), 0.3 * y, 0.3 * ring * Math.sin(k * 2.4)] as const
      expect(Math.min(...carriedBy(cage, p).weights)).toBeGreaterThan(-0.2)
    }
  })

  it('shares the whole mass, and no node is lighter than half of one inside', () => {
    const { shares } = cageOf({ box: [0.6, 0.6, 0.6] }, 0.1)
    expect(shares.reduce((sum, v) => sum + v, 0)).toBeCloseTo(1)
    expect(Math.min(...shares) / Math.max(...shares)).toBeCloseTo(0.5)
  })

  it('has no two cubes of one color that share a node', () => {
    const { cubes } = cageOf({ ball: 0.3 }, 0.08)
    const taken = new Set<string>()
    for (const { place, corners } of cubes) {
      const color = (place[0] & 1) + 2 * (place[1] & 1) + 4 * (place[2] & 1)
      for (const c of corners) {
        expect(taken.has(`${color} ${c}`)).toBe(false)
        taken.add(`${color} ${c}`)
      }
    }
  })

  it('cuts cubes side by side along the same diagonals', () => {
    // the edges of the tetrahedra on the face two cubes share: the same from both sides
    const edges = (odd: 0 | 1, on: (c: number) => boolean, name: (c: number) => number) =>
      new Set(
        CUBE_TETS[odd].flatMap((tet) => {
          const face = tet.filter(on).map(name)
          return face.flatMap((a) => face.filter((b) => b > a).map((b) => `${a}-${b}`))
        }),
      )
    for (const bit of [1, 2, 4]) {
      const right = edges(
        0,
        (c) => (c & bit) !== 0,
        (c) => c & ~bit,
      )
      const left = edges(
        1,
        (c) => (c & bit) === 0,
        (c) => c,
      )
      expect([...right].sort()).toEqual([...left].sort())
    }
  })

  it('knows the six nodes beside each', () => {
    const { beside, nodes } = cageOf({ box: [0.3, 0.2, 0.2] }, 0.1)
    for (let k = 0; k < nodes.length / 3; k++) {
      for (let n = 0; n < 6; n++) {
        const other = beside[k * 6 + n]
        if (other < 0) continue
        const axis = n >> 1
        expect(nodes[other * 3 + axis] - nodes[k * 3 + axis]).toBeCloseTo(n & 1 ? 0.1 : -0.1)
      }
    }
  })

  it('puts its points a skin under the surface, where the nodes say they are', () => {
    for (const shape of [
      { ball: 0.3 },
      { box: [0.6, 0.4, 0.5] as const },
      { surface: { positions: boxSurface(0.6, 0.4, 0.5) } },
    ]) {
      const cage = cageOf(shape, 0.1)
      const { rest, nodes, weights, outward } = cage.points
      for (let k = 0; k < rest.length / 3; k++) {
        const p = [rest[k * 3], rest[k * 3 + 1], rest[k * 3 + 2]] as const
        expect(farOf(cage.field, p)).toBeCloseTo(-cage.skin, 2)
        const four = nodes.subarray(k * 4, k * 4 + 4)
        const at = whereIs(cage, four, weights.subarray(k * 4, k * 4 + 4))
        for (let a = 0; a < 3; a++) expect(at[a]).toBeCloseTo(p[a])
        // the way out, by the nodes too: one meter of it
        const out = outward.subarray(k * 4, k * 4 + 4)
        expect(out[0] + out[1] + out[2] + out[3]).toBeCloseTo(0, 4)
        expect(Math.hypot(...whereIs(cage, four, out))).toBeCloseTo(1, 3)
      }
    }
  })

  it('has a point near every outer node of a box, so that none hangs under the floor', () => {
    const { points, nodes } = cageOf({ box: [0.6, 0.6, 0.6] }, 0.1)
    for (let k = 0; k < nodes.length; k += 3) {
      const p = nodes.subarray(k, k + 3)
      if (Math.max(...p.map(Math.abs)) < 0.299) continue
      let least = 1
      for (let i = 0; i < points.rest.length; i += 3) {
        const q = points.rest.subarray(i, i + 3)
        least = Math.min(least, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))
      }
      expect(least).toBeLessThan(0.02)
    }
  })

  it('reads the distance from a surface to a fraction of a texel', () => {
    const { field } = cageOf({ surface: { positions: boxSurface(0.6, 0.4, 0.5) } }, 0.1)
    for (const p of [
      [0, 0, 0],
      [0.29, 0, 0.1],
      [0.33, 0.05, 0],
      [0.1, -0.21, 0.2],
      [0.2, 0.1, 0.26],
    ] as const) {
      expect(Math.abs(farOf(field, p) - boxFar(p, [0.3, 0.2, 0.25]))).toBeLessThan(0.01)
    }
  })

  it('makes one cage for the bodies of one shape', () => {
    const one = cageOf({ surface: { positions: boxSurface(0.4, 0.4, 0.4) } }, 0.1)
    expect(cageOf({ surface: { positions: boxSurface(0.4, 0.4, 0.4) } }, 0.1)).toBe(one)
    expect(cageOf({ surface: { positions: boxSurface(0.4, 0.4, 0.41) } }, 0.1)).not.toBe(one)
  })

  it('chooses how wide its cubes are from its sides, and never thousands for a plate', () => {
    expect(sideFor({ box: [0.6, 0.6, 0.6] })).toBeCloseTo(0.12)
    expect(sideFor({ box: [1, 0.4, 1] })).toBeCloseTo(0.1)
    expect(cageOf({ box: [1, 0.02, 1] }, sideFor({ box: [1, 0.02, 1] })).cubes.length).toBeLessThan(
      3000,
    )
  })

  it('refuses a surface with no inside', () => {
    expect(() => cageOf({ surface: { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0.5] } }, 0.1)).toThrow(
      RangeError,
    )
  })
})

describe('the texture of the fields', () => {
  it('keeps each field apart from the others', () => {
    const sizes = [
      [30, 20, 10],
      [12, 40, 25],
      [5, 5, 60],
      [30, 30, 30],
      [30, 30, 30],
    ] as [number, number, number][]
    const { at, size } = packFields(sizes)
    for (let i = 0; i < sizes.length; i++) {
      for (let a = 0; a < 3; a++) expect(at[i][a] + sizes[i][a]).toBeLessThanOrEqual(size[a])
      for (let j = 0; j < i; j++) {
        const apart = [0, 1, 2].some(
          (a) => at[i][a] + sizes[i][a] <= at[j][a] || at[j][a] + sizes[j][a] <= at[i][a],
        )
        expect(apart).toBe(true)
      }
    }
  })

  it('writes numbers as half floats', () => {
    expect(halfOf(1)).toBe(0x3c00)
    expect(halfOf(-2)).toBe(0xc000)
    expect(halfOf(0.5)).toBe(0x3800)
    expect(halfOf(0)).toBe(0)
    expect(halfOf(65504)).toBe(0x7bff)
    expect(halfOf(1e9)).toBe(0x7bff)
    expect(halfOf(2 ** -24)).toBe(1)
    expect(halfOf(0.333251953125)).toBe(0x3555)
    expect(halfOf(1.99999)).toBe(0x4000) // rounded up to the next power
  })
})

describe('a soft body given as a shape', () => {
  it('is a cage where it was put, as heavy as its density says', () => {
    const body = new SoftBody({ shape: { box: [0.6, 0.6, 0.6] }, position: [0, 2, 0], cell: 0.1 })
    expect(body.cell).toBe(0.1)
    expect(body.count).toBe(343)
    const placed = body.placed()
    expect(placed.mass).toBeCloseTo(216)
    expect(placed.position).toEqual([0, 2, 0])
    expect(placed.stiffness).toBe(100)
    expect(new SoftBody({ shape: { ball: 0.3 }, mass: 7 }).placed().mass).toBe(7)
    expect(new SoftBody({ shape: { ball: 0.3 }, density: 250 }).placed().mass).toBeCloseTo(28.3, 0)
  })

  it('copies a surface it is given', () => {
    const positions = Float32Array.from(boxSurface(0.4, 0.4, 0.4))
    const body = new SoftBody({ shape: { surface: { positions } }, cell: 0.1 })
    positions.fill(0)
    expect(body.count).toBe(125)
  })

  it('ties a mesh to its nodes once its world has started', () => {
    const body = new SoftBody({ shape: { box: [0.4, 0.4, 0.4] }, position: [0, 1, 0], cell: 0.1 })
    expect(() => body.skin([0, 0, 0])).toThrow(Error)
    body.start(10)
    const points = [0.05, -0.02, 0.13, 0.2, 0.2, 0.2]
    const { nodes, weights } = body.skin(points)
    const { cage } = body.placed()
    for (let i = 0; i < 2; i++) {
      const own = nodes.subarray(i * 4, i * 4 + 4).map((k) => k - 10)
      const at = whereIs(cage, own, weights.subarray(i * 4, i * 4 + 4))
      for (let a = 0; a < 3; a++) expect(at[a]).toBeCloseTo(points[i * 3 + a])
    }
  })

  it('needs no particles in its world, and cannot be tied', () => {
    const world = new World()
    const jelly = world.add(new SoftBody({ shape: { ball: 0.3 } }))
    expect(() => world.tie(jelly, 0, jelly, 1)).toThrow(Error)
    expect(() => world.add(jelly)).toThrow(Error)
    // one of particles does need them
    const net = new SoftBody({ positions: new Float32Array([0, 0, 0, 1]) })
    expect(() => new World().add(net)).toThrow(Error)
  })

  it('is held where a function says', () => {
    const body = new SoftBody({ shape: { box: [0.2, 0.6, 0.2] }, position: [0, 5, 0], cell: 0.1 })
    // asked in the coordinates of the shape, not of the world: the lowest nodes, 3 by 3
    expect(body.pin((_x, y) => y < -0.29)).toBe(body)
    const { cage, held } = body.placed()
    expect(held.size).toBe(9)
    for (const k of held) expect(cage.nodes[k * 3 + 1]).toBeCloseTo(-0.3)
    // two calls add up
    body.pin((_x, y) => y > 0.29)
    expect(body.placed().held.size).toBe(18)
    // nothing there, and a number, which a body with a shape has no use for
    expect(() => body.pin((_x, y) => y > 1)).toThrow(RangeError)
    expect(() => body.pin(0)).toThrow(TypeError)
    // and a body of particles is held by numbers
    const net = new SoftBody({ positions: new Float32Array([0, 0, 0, 1]) })
    expect(() => net.pin(() => true)).toThrow(RangeError)
  })

  it('is held by a rigid body, each node by one thing', () => {
    const soft = new SoftBody({ shape: { box: [0.2, 0.6, 0.2] }, cell: 0.1, mass: 7 })
    const [low, high] = [0, 1].map(() => new Body({ shape: { ball: 0.2 }, mass: 3 }))
    expect(soft.pin((_x, y) => y < -0.29, low)).toBe(soft)
    soft.pin((_x, y) => y > 0.29, high)
    const { cage, held } = soft.placed()
    expect(held.size).toBe(0)
    const holders = soft.holders()
    expect(holders.map(({ by }) => by)).toEqual([low, high])
    expect(holders.map(({ nodes }) => nodes.size)).toEqual([9, 9])
    // how heavy what each holds is
    const kg = [...holders[0].nodes].reduce((sum, k) => sum + 7 * cage.shares[k], 0)
    expect(holders[0].mass).toBeCloseTo(kg)
    // the last that was said counts: the lowest nodes go to the other body, then to the world
    soft.pin((_x, y) => y < -0.29, high)
    expect(soft.holders().map(({ by, nodes }) => [by === high, nodes.size])).toEqual([[true, 18]])
    soft.pin(() => true)
    expect(soft.holders()).toHaveLength(0)
    expect(soft.placed().held.size).toBe(cage.shares.length)
    expect(() => soft.pin(() => true, {} as Body)).toThrow(TypeError)
  })

  it('knows how far a body gives way to what it holds', () => {
    const half = [0.5, 0.5, 0.5] as const
    // the ball it holds is at its center: it only moves, by the two masses
    expect(yieldOf({ mass: 10, half }, [], [[0, 0, 0, 40]])).toBeCloseTo(4)
    // what goes with it makes it heavier
    expect(yieldOf({ mass: 10, half }, [[0, 0, 0, 10]], [[0, 0, 0, 40]])).toBeCloseTo(2)
    // far from the center it turns too
    expect(yieldOf({ mass: 10, half }, [], [[0, 2, 0, 40]])).toBeGreaterThan(20)
    // and one that nothing moves does not give way
    expect(yieldOf({ mass: 0, half }, [], [[0, 2, 0, 40]])).toBe(0)
  })

  it('refuses what cannot be', () => {
    expect(() => new SoftBody({})).toThrow(RangeError)
    expect(() => new SoftBody({ shape: { ball: 0 } })).toThrow(RangeError)
    expect(() => new SoftBody({ shape: { ball: 1 }, cell: 0 })).toThrow(RangeError)
    expect(() => new SoftBody({ shape: { ball: 1 }, stiffness: 0 })).toThrow(RangeError)
    expect(() => new SoftBody({ shape: { ball: 1 }, volume: 2 })).toThrow(RangeError)
    expect(() => new SoftBody({ shape: { ball: 1 }, firmness: -1 })).toThrow(RangeError)
    expect(() => new SoftBody({ shape: { ball: 1 }, damping: 2 })).toThrow(RangeError)
    expect(() => new SoftBody({ shape: { ball: 1 }, mass: -1 })).toThrow(RangeError)
    expect(() => new SoftBody({ shape: { ball: 1 }, density: 0 })).toThrow(RangeError)
    expect(() => new SoftBody({ shape: { ball: 1 } }).spring(0, 1)).toThrow(Error)
    // a flat surface has no inside
    const flat = [0, 0, 0, 1, 0, 0, 0, 1, 0]
    expect(() => new SoftBody({ shape: { surface: { positions: flat } } })).toThrow(RangeError)
    expect(() => new World().set({ softSteps: 0 })).toThrow(RangeError)
    expect(() => new World().set({ softSteps: 17 })).toThrow(RangeError)
  })
})

describe('how far a point is from a shape', () => {
  it('is below 0 inside, for each shape', () => {
    expect(farFrom({ box: [2, 4, 6] }, [0, 0, 0])).toBeCloseTo(-1)
    expect(farFrom({ box: [2, 4, 6] }, [4, 6, 0])).toBeCloseTo(5)
    expect(farFrom({ ball: 0.5 }, [0, 0, 2])).toBeCloseTo(1.5)
    expect(farFrom({ capsule: [0.2, 1] }, [0, 0.4, 0])).toBeCloseTo(-0.2)
    expect(farFrom({ capsule: [0.2, 1] }, [0, 1.7, 0])).toBeCloseTo(1)
    const cube = [0, 1, 2, 3, 4, 5, 6, 7].map(
      (k) => [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1] as const,
    )
    const hull = new Hull(cube)
    expect(farFrom({ hull }, [0, 0, 0])).toBeCloseTo(-1)
    expect(farFrom({ hull }, [3, 0, 0])).toBeCloseTo(2)
    // two balls on a turned bar: the nearest part counts, as it is turned
    const quarter = Math.SQRT1_2
    const compound = new Compound([
      { shape: { box: [2, 0.2, 0.2] }, position: [0, 0, 0], turn: [0, 0, quarter, quarter] },
      { shape: { ball: 0.3 }, position: [0, 1, 0] },
      { shape: { ball: 0.3 }, position: [0, -1, 0] },
    ])
    expect(farFrom({ compound }, [0, 0.5, 0])).toBeCloseTo(-0.1)
    expect(farFrom({ compound }, [1, 0, 0])).toBeCloseTo(0.9)
    expect(farFrom({ compound }, [0, 1.8, 0])).toBeCloseTo(0.5)
  })
})
