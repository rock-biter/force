import {
  BoxGeometry,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  SphereGeometry,
  TorusKnotGeometry,
} from 'three'
import { describe, expect, it } from 'vitest'
import { BODY_FLOATS, Body, Ground, Hull, type Vec3, World, writeBody } from '../src/index.js'

// A hull is pure arithmetic: each shape here is one whose numbers can be worked out by hand.

/** The corners of a box of the sizes given, around the origin. */
const box = (x: number, y: number, z: number): Vec3[] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [
    k & 1 ? x / 2 : -x / 2,
    k & 2 ? y / 2 : -y / 2,
    k & 4 ? z / 2 : -z / 2,
  ])

/** A prism: two rings of `sides` points around the y axis, `height` apart. */
const prism = (sides: number, radius: number, height: number): Vec3[] =>
  Array.from({ length: sides * 2 }, (_, k): Vec3 => {
    const angle = (2 * Math.PI * (k % sides)) / sides
    return [
      radius * Math.cos(angle),
      k < sides ? -height / 2 : height / 2,
      radius * Math.sin(angle),
    ]
  })

const rotate = (q: ArrayLike<number>, v: ArrayLike<number>): Vec3 => {
  // read by place: a quaternion or a slice of a typed array
  const [x, y, z, w] = [q[0], q[1], q[2], q[3]]
  const [a, b, c] = [v[0], v[1], v[2]]
  // v + 2w(q × v) + 2 q × (q × v)
  const cx = y * c - z * b
  const cy = z * a - x * c
  const cz = x * b - y * a
  return [
    a + 2 * (w * cx + y * cz - z * cy),
    b + 2 * (w * cy + z * cx - x * cz),
    c + 2 * (w * cz + x * cy - y * cx),
  ]
}

/** What every hull must be: closed, convex, each edge between two faces. */
function sound(hull: Hull) {
  const vertices = hull.count
  // Euler's rule for a solid with no holes
  expect(vertices - hull.edges.length + hull.faces.length).toBe(2)
  for (const face of hull.faces) {
    const [x, y, z, distance] = face.plane
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6)
    // no vertex is outside a face, and the face's own are on it
    for (let v = 0; v < vertices; v++) {
      const height =
        x * hull.positions[v * 3] + y * hull.positions[v * 3 + 1] + z * hull.positions[v * 3 + 2]
      expect(height).toBeLessThan(distance + 1e-5)
      if (face.vertices.includes(v)) expect(height).toBeCloseTo(distance, 5)
    }
  }
  for (const [from, to, left, right] of hull.edges) {
    expect(left).not.toBe(right)
    for (const face of [left, right]) {
      expect(hull.faces[face].vertices).toContain(from)
      expect(hull.faces[face].vertices).toContain(to)
    }
  }
  expect(hull.indices.length % 3).toBe(0)
}

describe('Hull', () => {
  it('makes a cube of 8 vertices, 6 faces and 12 edges, whatever lies in and on it', () => {
    const points: Vec3[] = [
      ...box(2, 2, 2),
      [0, 0, 0], // inside
      [0.3, -0.2, 0.5],
      [1, 0, 0], // the middle of a face
      [1, 1, 0], // the middle of an edge
      [1, 0.5, 0.25], // on a face
    ]
    const hull = new Hull(points)
    expect(hull.count).toBe(8)
    expect(hull.faces.length).toBe(6)
    expect(hull.edges.length).toBe(12)
    for (const face of hull.faces) expect(face.vertices.length).toBe(4)
    expect(hull.indices.length).toBe(36) // two triangles a face
    expect(hull.volume).toBeCloseTo(8, 9)
    expect(hull.center.map((v) => Math.abs(v))).toEqual([0, 0, 0])
    // straight as it was given
    expect(hull.turn).toEqual([0, 0, 0, 1])
    expect(hull.half).toEqual([1, 1, 1])
    // a cube of side 2 and 1 kg: (2² + 2²) / 12 around each axis
    for (const moment of hull.moments) expect(moment).toBeCloseTo(8 / 12, 9)
    sound(hull)
  })

  it('takes points flat, as a three.js attribute holds them', () => {
    const flat = new Float32Array(box(1, 2, 3).flat())
    const hull = new Hull(flat)
    expect(hull.count).toBe(8)
    expect(hull.volume).toBeCloseTo(6, 5)
    expect(hull.half[0]).toBeCloseTo(0.5, 6)
    expect(hull.half[1]).toBeCloseTo(1, 6)
    expect(hull.half[2]).toBeCloseTo(1.5, 6)
    // a box of 1 × 2 × 3 and 1 kg
    expect(hull.moments[0]).toBeCloseTo((4 + 9) / 12, 5)
    expect(hull.moments[1]).toBeCloseTo((1 + 9) / 12, 5)
    expect(hull.moments[2]).toBeCloseTo((1 + 4) / 12, 5)
  })

  it('makes a coin with five sides of 10 vertices, 7 faces and 15 edges', () => {
    const hull = new Hull(prism(5, 1, 0.2))
    expect(hull.count).toBe(10)
    expect(hull.faces.length).toBe(7)
    expect(hull.edges.length).toBe(15)
    expect(hull.faces.filter((face) => face.vertices.length === 5).length).toBe(2)
    expect(hull.faces.filter((face) => face.vertices.length === 4).length).toBe(5)
    // a pentagon of radius 1: five triangles of two sides 1 with 72° between them
    expect(hull.volume).toBeCloseTo(2.5 * Math.sin((2 * Math.PI) / 5) * 0.2, 9)
    sound(hull)
  })

  it('makes of a star the pentagon of its points', () => {
    // the 5 points and the 5 corners that look in, as a slab
    const star: Vec3[] = []
    for (const y of [-0.1, 0.1]) {
      for (let k = 0; k < 10; k++) {
        const radius = k % 2 === 0 ? 1 : 0.4
        star.push([radius * Math.cos((Math.PI * k) / 5), y, radius * Math.sin((Math.PI * k) / 5)])
      }
    }
    const hull = new Hull(star)
    expect(hull.count).toBe(10)
    expect(hull.faces.length).toBe(7)
  })

  it('makes a cylinder of 16 sides of 32 vertices, 18 faces and 48 edges', () => {
    const hull = new Hull(prism(16, 0.5, 2))
    expect(hull.count).toBe(32)
    expect(hull.faces.length).toBe(18)
    expect(hull.edges.length).toBe(48)
    expect(hull.volume).toBeCloseTo(8 * Math.sin(Math.PI / 8) * 0.25 * 2, 9)
    // its axis stays along y
    expect(hull.half[1]).toBeCloseTo(1, 6)
    sound(hull)
  })

  it('says where its center and its axes are among the points given', () => {
    // a box of 1 × 2 × 3, turned and moved away
    const turn = [0.2, -0.5, 0.3, 0.8].map((v) => v / Math.hypot(0.2, 0.5, 0.3, 0.8))
    const at: Vec3 = [4, -2, 7]
    const points = box(1, 2, 3).map((p): Vec3 => {
      const turned = rotate(turn, p)
      return [turned[0] + at[0], turned[1] + at[1], turned[2] + at[2]]
    })
    const hull = new Hull(points)
    for (let k = 0; k < 3; k++) expect(hull.center[k]).toBeCloseTo(at[k], 9)
    expect([...hull.half].sort()).toEqual([0.5, 1, 1.5].map((v) => expect.closeTo(v, 9)))
    expect([...hull.moments].sort()).toEqual(
      [5 / 12, 10 / 12, 13 / 12].map((v) => expect.closeTo(v, 9)),
    )
    // each vertex, turned and moved back, is one of the points given
    for (let v = 0; v < hull.count; v++) {
      const back = rotate(hull.turn, hull.positions.subarray(v * 3, v * 3 + 3))
      const there = back.map((x, k) => x + hull.center[k])
      const nearest = Math.min(
        ...points.map((p) => Math.hypot(p[0] - there[0], p[1] - there[1], p[2] - there[2])),
      )
      expect(nearest).toBeLessThan(1e-5)
    }
    sound(hull)
  })

  it('finds the center of mass of a shape that is not even', () => {
    // a pyramid on a square of side 2, 3 high: its center is a quarter of the way up
    const hull = new Hull([
      [-1, 0, -1],
      [1, 0, -1],
      [1, 0, 1],
      [-1, 0, 1],
      [0, 3, 0],
    ])
    expect(hull.count).toBe(5)
    expect(hull.faces.length).toBe(5)
    expect(hull.edges.length).toBe(8)
    expect(hull.volume).toBeCloseTo(4, 9) // a third of base times height
    expect(hull.center[0]).toBeCloseTo(0, 9)
    expect(hull.center[1]).toBeCloseTo(0.75, 9)
    expect(hull.center[2]).toBeCloseTo(0, 9)
    sound(hull)
  })

  it('makes a shape of too many vertices simpler', () => {
    // 600 points on a ball of radius 1, spread by the golden angle
    const ball = Array.from({ length: 600 }, (_, k): Vec3 => {
      const y = 1 - (2 * (k + 0.5)) / 600
      const ring = Math.sqrt(1 - y * y)
      const angle = k * Math.PI * (3 - Math.sqrt(5))
      return [ring * Math.cos(angle), y, ring * Math.sin(angle)]
    })
    const hull = new Hull(ball)
    expect(hull.count).toBe(32)
    expect(hull.faces.length).toBeLessThanOrEqual(60)
    expect(hull.edges.length).toBeLessThanOrEqual(90)
    // inside the ball, and most of it
    for (let v = 0; v < hull.count; v++) {
      const [x, y, z] = hull.positions.subarray(v * 3, v * 3 + 3)
      // measured from its center of mass, which is near the middle of the ball
      const far = Math.hypot(x, y, z)
      expect(far).toBeLessThan(1.1)
    }
    const whole = (4 / 3) * Math.PI
    expect(hull.volume).toBeLessThan(whole)
    expect(hull.volume).toBeGreaterThan(0.8 * whole)
    sound(hull)
    const fewer = new Hull(ball, { vertices: 12 })
    expect(fewer.count).toBe(12)
    sound(fewer)
  })

  it('holds a random cloud', () => {
    let seed = 7
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const cloud = Array.from({ length: 300 }, (): Vec3 => [random() * 4, random(), random() * 2])
    const hull = new Hull(cloud, { vertices: 24 })
    expect(hull.count).toBeLessThanOrEqual(24)
    sound(hull)
  })

  it('takes the geometries of three.js, with their 32-bit floats and their doubled vertices', () => {
    const of = (geometry: BufferGeometry) => new Hull(geometry.getAttribute('position').array)
    // a box cut in 3 × 3 × 3: the points on its faces and edges are not corners
    const box = of(new BoxGeometry(1, 2, 3, 3, 3, 3))
    expect([box.count, box.faces.length, box.edges.length]).toEqual([8, 6, 12])
    const cylinder = of(new CylinderGeometry(0.5, 0.5, 2, 16))
    expect([cylinder.count, cylinder.faces.length, cylinder.edges.length]).toEqual([32, 18, 48])
    // a cone of 16 sides: a ring, a tip, and the middle of its base, which is no corner
    const cone = of(new ConeGeometry(0.5, 2, 16))
    expect([cone.count, cone.faces.length, cone.edges.length]).toEqual([17, 17, 32])
    // its center of mass is a quarter of the way up from its base
    expect(cone.center[1]).toBeCloseTo(-0.5, 5)
    const twenty = of(new IcosahedronGeometry(1))
    expect([twenty.count, twenty.faces.length, twenty.edges.length]).toEqual([12, 20, 30])
    // twelve faces of five sides, which three.js draws as three triangles each
    const twelve = of(new DodecahedronGeometry(1))
    expect([twelve.count, twelve.faces.length, twelve.edges.length]).toEqual([20, 12, 30])
    for (const face of twelve.faces) expect(face.vertices.length).toBe(5)
    const ball = of(new SphereGeometry(1, 32, 16))
    expect(ball.count).toBe(32)
    // a shape that is not convex: the film around it
    const knot = of(new TorusKnotGeometry(1, 0.3, 64, 8))
    expect(knot.count).toBeLessThanOrEqual(32)
    for (const hull of [box, cylinder, cone, twenty, twelve, ball, knot]) sound(hull)
  })

  it('writes itself as the GPU holds it, four numbers a texel', () => {
    const cone = new Hull(new ConeGeometry(0.5, 2, 16).getAttribute('position').array)
    const texels = cone.texels()
    // 17 vertices, 17 faces, 32 edges; the base has 16 corners and each side 3: 64 in all
    expect(Array.from(texels.subarray(0, 4))).toEqual([17, 17, 32, 64])
    expect(texels.length).toBe((4 + 17 + 17 * 2 + 64 / 4 + 32) * 4)
    for (let k = 0; k < 3; k++) expect(texels[4 + k]).toBeCloseTo(cone.moments[k], 6)
    // the box that holds it tightly: its center of mass is a quarter of the way up, so the
    // box, 2 m high, has its middle half a meter above it
    expect(Math.abs(texels[8])).toBeLessThan(1e-6)
    expect(texels[9]).toBeCloseTo(0.5, 5)
    expect(Array.from(texels.subarray(12, 15))).toEqual(
      [0.5, 1, 0.5].map((v) => expect.closeTo(v, 5)),
    )
    // the first vertex, the first plane, and the last edge
    expect(Array.from(texels.subarray(16, 19))).toEqual(Array.from(cone.positions.subarray(0, 3)))
    const planes = (4 + 17) * 4
    expect(Array.from(texels.subarray(planes, planes + 4))).toEqual(
      cone.faces[0].plane.map((v) => expect.closeTo(v, 6)),
    )
    expect(Array.from(texels.subarray(texels.length - 4))).toEqual([...cone.edges[31]])
  })

  it('is the shape of a body, and has a number in the world the body is given to', () => {
    const cube = new Hull(box(1, 2, 3))
    const row = new Float32Array(BODY_FLOATS)
    writeBody(row, { shape: { hull: cube }, density: 500 })
    expect(row[3]).toBeCloseTo(500 * 6, 3) // its mass: its volume times its density
    expect(Array.from(row.subarray(16, 19))).toEqual([0.5, 1, 1.5]) // half the box around it
    expect(row[20]).toBe(3) // a hull: the world adds where it starts
    const world = new World({ ground: new Ground() })
    const stone = new Hull(prism(5, 1, 0.2))
    expect(world.shapeOf(cube)).toBeUndefined()
    world.add(new Body({ shape: { hull: cube } }), new Body({ shape: { hull: stone } }))
    world.add(new Body({ shape: { hull: cube } }))
    // after the cube a box is taken for when it meets a hull: 4 + 8 + 12 + 6 + 12 texels
    expect(world.shapeOf(cube)).toBe(3 + 42)
    expect(world.shapeOf(stone)).toBe(3 + 42 + cube.texels().length / 4)
    expect(world.shapeOf(new Hull(box(1, 1, 1)))).toBeUndefined()
  })

  it('refuses what is not a solid', () => {
    expect(() => new Hull([[0, 0, 0]])).toThrow(RangeError)
    expect(() => new Hull([0, 0, 0, 1, 0, 0, 0, 1])).toThrow(RangeError)
    // all on one plane
    const flat: Vec3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 0, 1],
      [1, 0, 1],
      [0.5, 0, 0.5],
    ]
    expect(() => new Hull(flat)).toThrow(RangeError)
    // all on one line
    expect(
      () =>
        new Hull([
          [0, 0, 0],
          [1, 1, 1],
          [2, 2, 2],
          [3, 3, 3],
        ]),
    ).toThrow(RangeError)
    expect(() => new Hull([...box(1, 1, 1), [Number.NaN, 0, 0] as Vec3])).toThrow(RangeError)
    expect(() => new Hull(box(1, 1, 1), { vertices: 3 })).toThrow(RangeError)
    expect(() => new Hull(box(1, 1, 1), { vertices: 33 })).toThrow(RangeError)
  })
})
