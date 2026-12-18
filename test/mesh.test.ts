import { BoxGeometry, PlaneGeometry, TorusKnotGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../src/index.js'
import {
  BOTH_SIDES,
  EDGE_AB,
  EDGE_BC,
  EDGE_CA,
  EDGE_OWNED,
  MESH_HEAD,
  MESH_LEAF,
  Mesh,
  walk,
} from '../src/mesh.js'

// A mesh is pure arithmetic: each shape here is one whose numbers can be worked out by hand, or
// checked against trying every triangle.

/** A three.js geometry as a mesh takes it. */
const from = (geometry: BoxGeometry | PlaneGeometry | TorusKnotGeometry) => ({
  positions: geometry.attributes.position.array as Float32Array,
  indices: geometry.index?.array,
})

/** The two ends of each edge of a triangle that counts, as pairs of corners. */
function edgesThatCount(mesh: Mesh): [Vec3, Vec3][] {
  const list: [Vec3, Vec3][] = []
  const point = (name: number): Vec3 => [
    mesh.positions[name * 3],
    mesh.positions[name * 3 + 1],
    mesh.positions[name * 3 + 2],
  ]
  for (let t = 0; t < mesh.count; t++) {
    for (let e = 0; e < 3; e++) {
      if (mesh.flags[t] & (1 << e)) {
        list.push([point(mesh.indices[t * 3 + e]), point(mesh.indices[t * 3 + ((e + 1) % 3)])])
      }
    }
  }
  return list
}

/** Two triangles that share the edge from (0,0,0) to (0,0,1), the second lifted by an angle. */
const hinge = (degrees: number, options = {}) => {
  const angle = (degrees * Math.PI) / 180
  return new Mesh({
    // the first lies flat, x from −1 to 0; the second goes on from the edge, turned about z's axis
    positions: [-1, 0, 0, 0, 0, 0, 0, 0, 1, Math.cos(angle), Math.sin(angle), 0],
    indices: [0, 2, 1, 1, 2, 3],
    ...options,
  })
}

/** How many of the triangles' edges on the shared edge count. */
const sharedThatCount = (mesh: Mesh) =>
  edgesThatCount(mesh).filter(([a, b]) => a[0] === 0 && b[0] === 0 && a[1] === 0 && b[1] === 0)
    .length

describe('a mesh that does not move', () => {
  it('joins the corners that lie at one place', () => {
    // three.js writes a box with 24 corners, 4 for each face: a box has 8
    const mesh = new Mesh(from(new BoxGeometry(2, 2, 2)))
    expect(mesh.positions.length / 3).toBe(8)
    expect(mesh.count).toBe(12)
  })

  it('counts the 12 edges of a box, and not the 6 seams across its faces', () => {
    const mesh = new Mesh(from(new BoxGeometry(2, 2, 2)))
    const edges = edgesThatCount(mesh)
    // each edge of the box is an edge of two triangles
    expect(edges.length).toBe(24)
    for (const [a, b] of edges) {
      // along an edge of a box two of the three numbers stay the same
      expect([0, 1, 2].filter((k) => a[k] === b[k]).length).toBe(2)
    }
  })

  it('counts no edge inside a room, seen from within', () => {
    // a box turned inside out: the same corners, each triangle the other way around
    const box = from(new BoxGeometry(2, 2, 2))
    const indices = Array.from(box.indices ?? [])
    for (let k = 0; k < indices.length; k += 3) {
      ;[indices[k + 1], indices[k + 2]] = [indices[k + 2], indices[k + 1]]
    }
    expect(edgesThatCount(new Mesh({ positions: box.positions, indices })).length).toBe(0)
    // met from both sides, a corner of the room is a ridge from outside
    const both = new Mesh({ positions: box.positions, indices, doubleSided: true })
    expect(edgesThatCount(both).length).toBe(24)
    expect(both.flags[0] & BOTH_SIDES).toBe(BOTH_SIDES)
  })

  it('counts the border of a floor, and no seam on it', () => {
    const mesh = new Mesh(from(new PlaneGeometry(4, 4, 4, 4)))
    expect(mesh.count).toBe(32)
    const edges = edgesThatCount(mesh)
    expect(edges.length).toBe(16) // 4 sides of 4 squares
    for (const [a, b] of edges) {
      // on the border, x or y is 2 or −2 at both ends
      expect([0, 1].some((k) => Math.abs(a[k]) === 2 && a[k] === b[k])).toBe(true)
    }
  })

  it('counts an edge where two triangles fold by more than 5 degrees, outward', () => {
    // lifted, the second triangle makes a valley; lowered, a ridge
    expect(sharedThatCount(hinge(-3))).toBe(0)
    expect(sharedThatCount(hinge(-10))).toBe(2)
    expect(sharedThatCount(hinge(10))).toBe(0)
    expect(sharedThatCount(hinge(10, { doubleSided: true }))).toBe(2)
    expect(sharedThatCount(hinge(-10, { fold: 20 }))).toBe(0)
  })

  it('counts the seam of two triangles that turn opposite ways', () => {
    const mesh = new Mesh({
      positions: [-1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0],
      indices: [0, 2, 1, 1, 3, 2],
    })
    expect(sharedThatCount(mesh)).toBe(2)
  })

  it('is turned back when its scale turns it inside out', () => {
    const mesh = new Mesh({ ...from(new BoxGeometry(2, 2, 2)), scale: [-1, 1, 1] })
    expect(edgesThatCount(mesh).length).toBe(24)
  })

  it('counts the border of a sheet given with a front and a back, and not its seam', () => {
    // a square of two triangles, and the same two seen from behind
    const mesh = new Mesh({
      positions: [0, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0, -1],
      indices: [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2],
    })
    expect(mesh.count).toBe(4)
    // the four sides, each an edge of a front and of a back triangle; the diagonal of none
    expect(edgesThatCount(mesh).length).toBe(8)
    for (const [a, b] of edgesThatCount(mesh)) {
      expect(a[0] === b[0] || a[2] === b[2]).toBe(true)
    }
  })

  it('names the edges of a triangle in the order of its corners', () => {
    const mesh = new Mesh({ positions: [0, 0, 0, 1, 0, 0, 0, 0, -1] })
    // each edge counts, and this triangle alone speaks for it
    expect(mesh.flags[0]).toBe((EDGE_AB | EDGE_BC | EDGE_CA) * (1 + EDGE_OWNED))
  })

  it('gives each edge that counts to one triangle alone', () => {
    const mesh = new Mesh(from(new BoxGeometry(2, 2, 2)))
    let owned = 0
    for (let t = 0; t < mesh.count; t++) {
      for (let e = 0; e < 3; e++) {
        if (mesh.flags[t] & ((EDGE_OWNED << e) as number)) {
          owned += 1
          expect(mesh.flags[t] & (1 << e)).toBeTruthy() // only an edge that counts is owned
        }
      }
    }
    expect(owned).toBe(12) // the 12 edges of a box, each an edge of two triangles
  })

  it('leaves out the triangles with no area', () => {
    const mesh = new Mesh({
      positions: [0, 0, 0, 1, 0, 0, 0, 0, -1, 2, 0, 0],
      indices: [0, 1, 2, 0, 1, 1, 0, 1, 3],
    })
    expect(mesh.count).toBe(1)
    expect(() => new Mesh({ positions: [0, 0, 0, 1, 0, 0, 2, 0, 0] })).toThrow(RangeError)
    expect(() => new Mesh({ positions: [0, 0, 0, 1, 0, 0], indices: [0, 1, 2] })).toThrow(
      RangeError,
    )
  })

  it('has a thickness of 0 unless given one, and refuses one below 0', () => {
    const corners = [0, 0, 0, 1, 0, 0, 0, 0, -1]
    expect(new Mesh({ positions: corners }).thickness).toBe(0)
    expect(new Mesh({ positions: corners, thickness: 1.5 }).thickness).toBe(1.5)
    expect(() => new Mesh({ positions: corners, thickness: -1 })).toThrow(RangeError)
    expect(() => new Mesh({ positions: corners, thickness: Number.NaN })).toThrow(RangeError)
  })

  it('keeps in the boxes of its tree what is behind its faces within its thickness', () => {
    // a floor of 8 by 8 squares at y 0, facing up: 2 m thick, its boxes go down to -2 and no wider
    const floor = () => from(new PlaneGeometry(8, 8, 8, 8).rotateX(-Math.PI / 2))
    const thin = new Mesh(floor())
    const thick = new Mesh({ ...floor(), thickness: 2 })
    expect(thin.bounds[0][1]).toBeCloseTo(0, 4)
    expect(thick.bounds[0][1]).toBeCloseTo(-2, 4)
    expect(thick.bounds[1][1]).toBeCloseTo(0, 4)
    expect(thick.bounds[0][0]).toBeCloseTo(-4, 4)
    expect(thick.bounds[1][0]).toBeCloseTo(4, 4)
    for (let node = 0; node < thick.nodes.length / 8; node++) {
      expect(thick.nodes[node * 8 + 1]).toBeCloseTo(-2, 4)
      expect(thick.nodes[node * 8 + 5]).toBeCloseTo(0, 4)
    }
    // the triangles are cut in halves as those of the thin one: the same tree, with deeper boxes
    expect(thick.nodes.length).toBe(thin.nodes.length)
    expect(Array.from(thick.indices)).toEqual(Array.from(thin.indices))
    // a mesh met from both sides has nothing behind it
    const both = new Mesh({ ...floor(), thickness: 2, doubleSided: true })
    expect(both.bounds[0][1]).toBeCloseTo(0, 4)
  })

  it('counts no ridge with a fold of 180 degrees, only where the surface ends', () => {
    expect(edgesThatCount(new Mesh({ ...from(new BoxGeometry(2, 2, 2)), fold: 180 })).length).toBe(
      0,
    )
    expect(
      edgesThatCount(new Mesh({ ...from(new PlaneGeometry(4, 4, 4, 4)), fold: 180 })).length,
    ).toBe(16)
  })

  it('is placed, turned and sized in the world', () => {
    const half = Math.SQRT1_2
    const mesh = new Mesh({
      ...from(new BoxGeometry(2, 2, 2)),
      scale: [1, 2, 3],
      turn: [0, 0, half, half], // a quarter turn about z: x goes to y, y to −x
      position: [10, 0, 0],
    })
    // sized 2 × 4 × 6, then turned: 4 along x, 2 along y, 6 along z
    for (const [k, value] of [8, -1, -3].entries()) expect(mesh.bounds[0][k]).toBeCloseTo(value, 4)
    for (const [k, value] of [12, 1, 3].entries()) expect(mesh.bounds[1][k]).toBeCloseTo(value, 4)
  })

  it('has a tree whose leaves hold every triangle once, four at most', () => {
    const mesh = new Mesh(from(new TorusKnotGeometry(2, 0.5, 120, 12)))
    const nodes = mesh.nodes.length / 8
    const seen = new Uint8Array(mesh.count)
    for (let n = 0; n < nodes; n++) {
      const [past, leaf] = [mesh.nodes[n * 8 + 3], mesh.nodes[n * 8 + 7]]
      expect(past).toBeGreaterThan(n)
      expect(past).toBeLessThanOrEqual(nodes)
      if (leaf < 0) continue
      const [first, count] = [Math.floor(leaf / 8), leaf % 8]
      expect(count).toBeGreaterThan(0)
      expect(count).toBeLessThanOrEqual(MESH_LEAF)
      for (let t = first; t < first + count; t++) {
        seen[t] += 1
        // each corner of the triangle is in the box of its leaf
        for (let c = 0; c < 3; c++) {
          for (let k = 0; k < 3; k++) {
            const at = mesh.positions[mesh.indices[t * 3 + c] * 3 + k]
            expect(at).toBeGreaterThanOrEqual(mesh.nodes[n * 8 + k])
            expect(at).toBeLessThanOrEqual(mesh.nodes[n * 8 + 4 + k])
          }
        }
      }
    }
    expect(seen.every((times) => times === 1)).toBe(true)
  })

  it('finds by its tree the triangles that trying every one finds', () => {
    const mesh = new Mesh(from(new TorusKnotGeometry(2, 0.5, 200, 16)))
    expect(mesh.count).toBe(6400)
    const texels = mesh.texels()
    expect(Array.from(texels.subarray(0, 3))).toEqual([
      mesh.nodes.length / 8,
      mesh.count,
      MESH_HEAD + mesh.nodes.length / 4,
    ])
    // a generator of numbers that gives the same ones at every run
    let seed = 12345
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    let found = 0
    for (let trial = 0; trial < 300; trial++) {
      const middle = [0, 1, 2].map(() => (random() - 0.5) * 7)
      const half = [0, 1, 2].map(() => 0.02 + random() * random() * 1.5)
      const low: Vec3 = [middle[0] - half[0], middle[1] - half[1], middle[2] - half[2]]
      const high: Vec3 = [middle[0] + half[0], middle[1] + half[1], middle[2] + half[2]]
      const every: number[] = []
      for (let t = 0; t < mesh.count; t++) {
        let out = false
        for (let k = 0; k < 3; k++) {
          const along = [0, 1, 2].map((c) => mesh.positions[mesh.indices[t * 3 + c] * 3 + k])
          if (Math.min(...along) > high[k] || Math.max(...along) < low[k]) out = true
        }
        if (!out) every.push(t)
      }
      expect(walk(texels, low, high)).toEqual(every)
      found += every.length
    }
    expect(found).toBeGreaterThan(1000) // the boxes did meet the knot
    // a box around everything finds everything; one far away, nothing
    expect(mesh.trianglesIn([-9, -9, -9], [9, 9, 9]).length).toBe(mesh.count)
    expect(mesh.trianglesIn([20, 20, 20], [21, 21, 21])).toEqual([])
  })
})
