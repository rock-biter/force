import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebGPUUnavailableError, World } from '../src/index.js'

// Only what runs before the GPU is touched: the GPU part is checked by examples/world.
describe('World.create', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('rejects a room for bodies that is not a whole number of at least 1', async () => {
    for (const bodies of [0, 1.5, Number.NaN]) {
      await expect(World.create({ bodies })).rejects.toBeInstanceOf(RangeError)
    }
  })

  it('rejects particles with no radius, or with substeps that are not a whole number', async () => {
    await expect(World.create({ particles: { radius: 0 } })).rejects.toBeInstanceOf(RangeError)
    await expect(
      World.create({ particles: { radius: 0.1, substeps: 1.5 } }),
    ).rejects.toBeInstanceOf(RangeError)
    await expect(World.create({ particles: { radius: 0.1, friction: -1 } })).rejects.toBeInstanceOf(
      RangeError,
    )
  })

  it('requests a device of its own when none is given', async () => {
    vi.stubGlobal('navigator', {})

    await expect(World.create()).rejects.toBeInstanceOf(WebGPUUnavailableError)
  })
})
