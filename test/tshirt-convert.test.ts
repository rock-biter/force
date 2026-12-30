import { describe, expect, it } from 'vitest'
import { convert, type Link, parseObj, walk, weld } from '../examples/tshirt/convert.js'
import { toObj, tshirt } from '../examples/tshirt/pattern.js'

/** No two springs of one group share a particle: a group runs in one dispatch. */
function clashes(links: Link[]) {
  const taken = new Map<number, Set<number>>()
  let clash = 0
  for (const [a, b, g] of links) {
    const group = taken.get(g) ?? new Set<number>()
    taken.set(g, group)
    if (group.has(a) || group.has(b)) clash++
    group.add(a).add(b)
  }
  return clash
}

// A square of side 1 cut into two triangles along its diagonal, each triangle a piece of its own
// on the pattern: the diagonal is a seam.
const SQUARE = `
v 0 0 0
v 1 0 0
v 1 1 0
v 0 1 0
v 1 0 0
vt 0 0
vt 1 0
vt 1 1
vt 5 5
vt 6 6
vt 5 6
f 1/1 2/2 3/3
f 1/4 3/5 4/6
`

describe('the converter of a model into a cloth', () => {
  it('welds two vertices in one place, and keeps the triangles', () => {
    const model = weld(parseObj(SQUARE), 1e-6)
    expect(model.positions.length / 3).toBe(4)
    expect(model.triangles.length / 3).toBe(2)
  })

  it('makes a spring per edge and one against folding across the shared edge', () => {
    const cloth = convert(weld(parseObj(SQUARE), 1e-6), 'model', 0.4)
    const edges = cloth.links.filter((link) => !link[4])
    const bends = cloth.links.filter((link) => link[4])
    expect(edges).toHaveLength(5)
    expect(bends).toHaveLength(1)
    expect(bends[0][3]).toBeCloseTo(Math.SQRT2)
    expect(cloth.seams).toBe(1)
    expect(clashes(cloth.links)).toBe(0)
  })

  it('leaves a fold on a seam free when the springs rest on the pattern', () => {
    const cloth = convert(weld(parseObj(SQUARE), 1e-6), 'pattern', 0.4)
    expect(cloth.links.filter((link) => link[4])).toHaveLength(0)
    expect(cloth.freeFolds).toBe(1)
  })

  // 2 s of work on a quiet Mac: the 5 s a test is given were not enough on a busy one
  it('makes the T-shirt of the page into groups that share no particle, at any spacing', {
    timeout: 60_000,
  }, () => {
    for (const [spacing, particles] of [
      [0.025, 1491],
      [0.01, 9334],
    ]) {
      const model = tshirt(spacing)
      expect(model.positions.length / 3).toBe(particles)
      for (const rest of ['model', 'pattern'] as const) {
        const cloth = convert(model, rest, spacing / 2)
        expect(clashes(cloth.links)).toBe(0)
        expect(cloth.groups).toBeLessThanOrEqual(32) // MAX_SPRING_GROUPS of the page
        expect(cloth.typical).toBeCloseTo(spacing, 4)
      }
    }
  })

  it('writes the T-shirt as an OBJ file that reads back the same', () => {
    const shirt = tshirt(0.025)
    const back = weld(parseObj(toObj(shirt, 0.025)), 1e-6)
    expect(back.positions.length).toBe(shirt.positions.length)
    expect([...back.triangles]).toEqual([...shirt.triangles])
    expect([...(back.patternIds ?? [])]).toEqual([...shirt.patternIds])
  })

  it('walks along the cloth, not through the air', () => {
    const cloth = convert(weld(parseObj(SQUARE), 1e-6), 'model', 0.4)
    const far = walk(cloth, 0, 10)
    expect(far.get(2)).toBeCloseTo(Math.SQRT2) // along the diagonal edge
    expect(walk(cloth, 0, 0.5).size).toBe(1)
  })
})
