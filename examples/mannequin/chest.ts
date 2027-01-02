// The hard chest of the mannequin, without its breasts: how far a place is from it, in meters, less
// than 0 inside. Read between the places of a grid, which model/make.mjs writes.

export type Size = 'small' | 'medium' | 'large'
const grids = {
  small: new URL('./chest-small.bin', import.meta.url),
  medium: new URL('./chest.bin', import.meta.url),
  large: new URL('./chest-large.bin', import.meta.url),
}

export type Chest = (x: number, y: number, z: number) => number

export async function loadChest(size: Size): Promise<Chest> {
  const answer = await fetch(grids[size])
  if (!answer.ok) throw new Error(`chest.bin: ${answer.status}`)
  const numbers = new Float32Array(await answer.arrayBuffer())
  const [lowX, lowY, lowZ, cell, nx, ny, nz] = numbers
  const places = numbers.subarray(7)
  /** Along one axis: the place before, and how far on from it towards the next, 0 to 1. */
  const along = (v: number, low: number, many: number): [number, number] => {
    const at = Math.min(Math.max((v - low) / cell, 0), many - 1.001)
    return [Math.floor(at), at - Math.floor(at)]
  }
  return (x, y, z) => {
    // both sides are the left one
    const [[i, a], [j, b], [k, c]] = [
      along(Math.abs(x), lowX, nx),
      along(y, lowY, ny),
      along(z, lowZ, nz),
    ]
    let sum = 0
    for (let n = 0; n < 8; n++) {
      const [u, v, w] = [n & 1, (n >> 1) & 1, n >> 2]
      const part = (u ? a : 1 - a) * (v ? b : 1 - b) * (w ? c : 1 - c)
      sum += part * places[i + u + nx * (j + v + ny * (k + w))]
    }
    return sum
  }
}
