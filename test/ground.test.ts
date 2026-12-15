import { PlaneGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { Ground, Particles, World } from '../src/index.js'

// Only what runs before the GPU is touched: how the ground is met is checked by the demo of the
// hills, with no screen.
const grid = (rows: number, columns: number, f: (column: number, row: number) => number) => {
  const heights = new Float32Array(rows * columns)
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++)
      heights[column + row * columns] = f(column, row)
  return heights
}

describe('Ground', () => {
  it('is level, a wall that faces up, when it is given no heights', () => {
    const ground = new Ground()
    expect(ground.wall?.plane()).toEqual([0, 1, 0, 0])
    expect(ground.heights).toBeUndefined()
    expect(ground.heightAt(3, -2)).toBe(0)
  })

  it('has hills when it is given heights, and is then no wall', () => {
    const ground = new Ground({
      heights: grid(3, 5, (column) => column),
      rows: 3,
      columns: 5,
      size: [8, 4],
    })
    expect(ground.wall).toBeUndefined()
    expect(ground.cell).toEqual([2, 2])
    expect(ground.origin).toEqual([-4, -2])
    // the heights rise by 1 every 2 m along x: 2 in the middle, and nothing past the rim
    expect(ground.heightAt(0, 0)).toBeCloseTo(2)
    expect(ground.heightAt(-4, -2)).toBe(0)
    expect(ground.heightAt(4, 2)).toBe(4)
    expect(ground.heightAt(1, 0.5)).toBeCloseTo(2.5)
    expect(ground.heightAt(4.01, 0)).toBeUndefined()
  })

  it('keeps a copy of the heights it is given', () => {
    const heights = [0, 1, 2, 3]
    const ground = new Ground({ heights, rows: 2, columns: 2, size: [1, 1] })
    heights[0] = 9
    expect(ground.heights?.[0]).toBe(0)
  })

  it('refuses a grid that cannot be', () => {
    const four = [0, 0, 0, 0]
    expect(() => new Ground({ heights: four, rows: 2, columns: 3, size: [1, 1] })).toThrow(
      RangeError,
    )
    expect(() => new Ground({ heights: [0], rows: 1, columns: 1, size: [1, 1] })).toThrow(
      RangeError,
    )
    expect(() => new Ground({ heights: four, rows: 2, columns: 2, size: [1, 0] })).toThrow(
      RangeError,
    )
    expect(() => new Ground({ heights: four, rows: 2, columns: 2 })).toThrow(RangeError)
    expect(
      () => new Ground({ heights: [0, 0, Number.NaN, 0], rows: 2, columns: 2, size: [1, 1] }),
    ).toThrow(RangeError)
    expect(() => new Ground({ rows: 2, columns: 2 })).toThrow(RangeError)
  })

  it('is laid out and cut as a PlaneGeometry of three.js turned to lie flat', () => {
    // a ground that is no plane: the two ways to cut a square give two heights at its middle
    const rows = 3
    const columns = 4
    const heights = grid(
      rows,
      columns,
      (column, row) => Math.sin(column * 2.1) + Math.cos(row * 1.3) * column,
    )
    const ground = new Ground({ heights, rows, columns, size: [6, 4] })
    const plane = new PlaneGeometry(6, 4, columns - 1, rows - 1).rotateX(-Math.PI / 2)
    const at = plane.attributes.position
    // height k is at the x and z of vertex k
    for (let k = 0; k < at.count; k++) {
      expect(ground.heightAt(at.getX(k), at.getZ(k))).toBeCloseTo(heights[k], 5)
    }
    // and at the middle of each triangle three.js draws, the ground is where the triangle is
    const index = plane.index
    if (!index) throw new Error('a plane has an index')
    for (let face = 0; face < index.count; face += 3) {
      const [a, b, c] = [index.getX(face), index.getX(face + 1), index.getX(face + 2)]
      const x = (at.getX(a) + at.getX(b) + at.getX(c)) / 3
      const z = (at.getZ(a) + at.getZ(b) + at.getZ(c)) / 3
      expect(ground.heightAt(x, z)).toBeCloseTo((heights[a] + heights[b] + heights[c]) / 3, 5)
    }
  })

  it('takes other heights, and another grid or size, and counts each time', () => {
    const ground = new Ground({ heights: [0, 0, 0, 0], rows: 2, columns: 2, size: [4, 4] })
    const before = ground.version
    ground.update({ heights: [1, 1, 1, 1] })
    expect(ground.heightAt(0, 0)).toBe(1)
    expect(ground.version).toBe(before + 1)
    // another grid needs its heights, and what cannot be changes nothing
    expect(() => ground.update({ rows: 3 })).toThrow(RangeError)
    expect(() => ground.update({ heights: [0, Number.NaN, 0, 0] })).toThrow(RangeError)
    expect(ground.rows).toBe(2)
    expect(ground.version).toBe(before + 1)
    ground.update({ heights: new Float32Array(9).fill(2), rows: 3, columns: 3, size: [8, 2] })
    expect(ground.cell).toEqual([4, 1])
    expect(ground.heightAt(3.9, 0.9)).toBe(2)
    expect(() => new Ground().update({ heights: [0, 0, 0, 0] })).toThrow(Error)
  })

  it('refuses squares narrower than the least it was told, when told and after', () => {
    const ground = new Ground({ heights: [0, 0, 0, 0], rows: 2, columns: 2, size: [1, 1] })
    expect(() => ground.atLeast(2)).toThrow(RangeError)
    ground.atLeast(0.5)
    expect(() => ground.update({ size: [0.4, 1] })).toThrow(RangeError)
    expect(ground.size).toEqual([1, 1])
    ground.update({ size: [0.5, 1] })
  })

  it('keeps a shader for its heights until its world starts, and eight numbers for it', async () => {
    const ground = new Ground({ heights: [0, 0, 0, 0], rows: 2, columns: 2, size: [4, 4] })
    const code = 'fn height(place: vec2f, base: f32, time: f32) -> f32 { return base + value(0); }'
    await ground.animate(code)
    expect(ground.shader).toBe(code)
    ground.values[0] = 2
    expect(ground.values.length).toBe(8)
    await ground.read() // nothing to read before a world has it on the GPU
    expect(ground.heightAt(0, 0)).toBe(0)
    await ground.animate()
    expect(ground.shader).toBeUndefined()
    await expect(new Ground().animate(code)).rejects.toThrow(Error)
  })

  it("takes passes of one's own in the place of a shader, and one in the place of the other", async () => {
    const ground = new Ground({ heights: [0, 0, 0, 0], rows: 2, columns: 2, size: [4, 4] })
    const write = () => {}
    ground.compute(write)
    expect(ground.writer).toBe(write)
    await ground.animate('fn height(place: vec2f, base: f32, time: f32) -> f32 { return base; }')
    expect(ground.writer).toBeUndefined()
    ground.compute(write)
    expect(ground.shader).toBeUndefined()
    ground.compute()
    expect(ground.writer).toBeUndefined()
    // before a world has it on the GPU there is no texture to write
    expect(ground.texture).toBeUndefined()
    expect(ground.takeWritten()).toBe(false)
    ground.wrote()
    expect(ground.takeWritten()).toBe(true)
    expect(ground.takeWritten()).toBe(false)
    expect(() => new Ground().compute(write)).toThrow(Error)
  })

  it('goes in a world, and takes none of its 6 walls', () => {
    const hills = new Ground({ heights: [0, 0, 0, 0], rows: 2, columns: 2, size: [4, 4] })
    const world = new World({ ground: hills, particles: { radius: 0.1 } })
    world.add(new Particles({ positions: new Float32Array([0, 1, 0, 1]) }))
    expect(world.isStarted).toBe(false)
  })
})
