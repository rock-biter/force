// A test with no screen. With ?check=180 in its address a demo runs that many steps at once and
// writes its bodies, and a few numbers of its particles, on the page, without drawing; with &report=<address> it also sends
// them there, since a browser with no window cannot be read from outside. It reads the world's
// buffer, as a renderer does: nothing of the engine's inside.

import { BODY_FLOATS, type World } from 'force-gpu'

/**
 * Runs the check, if the address asks for one, and says whether it did: then the demo stops
 * there. `before` is called before every step with the seconds a step lasts, for a demo that does
 * something as time goes by.
 */
export async function checked(world: World, before?: (seconds: number) => void): Promise<boolean> {
  const query = new URLSearchParams(location.search)
  const steps = Number(query.get('check') ?? 0)
  if (!(steps > 0)) return false
  const { device, bodyBuffer } = world
  await device.queue.onSubmittedWorkDone()
  const started = performance.now()
  for (let done = 0; done < steps; done++) {
    before?.(world.step)
    world.run(1)
  }
  const size = world.bodyCount * BODY_FLOATS * 4
  const copy = device.createBuffer({
    size,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  const encoder = device.createCommandEncoder()
  encoder.copyBufferToBuffer(bodyBuffer, 0, copy, 0, size)
  device.queue.submit([encoder.finish()])
  await copy.mapAsync(GPUMapMode.READ)
  const data = new Float32Array(copy.getMappedRange())
  const rows = []
  for (let i = 0; i < world.bodyCount; i++) {
    const c = Array.from(data.subarray(i * BODY_FLOATS, (i + 1) * BODY_FLOATS))
    rows.push({
      position: c.slice(0, 3),
      mass: c[3],
      turn: c.slice(4, 8),
      velocity: c.slice(8, 11),
      spin: c.slice(12, 15),
      half: c.slice(16, 19),
      asleep: c[19],
      shape: c[20],
    })
  }
  const output = document.createElement('pre')
  output.id = 'check'
  const grains = await particlesOf(world)
  const soft = await softOf(world)
  output.textContent = JSON.stringify({
    steps,
    ms: performance.now() - started,
    trace: [],
    rows,
    grains,
    soft,
  })
  document.body.append(output)
  const report = query.get('report')
  if (report) await fetch(report, { method: 'POST', body: output.textContent })
  return true
}

/**
 * The particles of a world, as a few numbers: how many, how many are not where a number can say,
 * how low and how high they are, how far from the y axis the farthest is, and how fast the
 * fastest goes, in m/s.
 */
async function particlesOf(world: World): Promise<Record<string, number> | undefined> {
  const particles = world.particles
  if (!particles?.buffer || !particles.velocityBuffer) return undefined
  const { device } = world
  const size = particles.count * 16
  const read = async (buffer: GPUBuffer) => {
    const copy = device.createBuffer({
      size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(buffer, 0, copy, 0, size)
    device.queue.submit([encoder.finish()])
    await copy.mapAsync(GPUMapMode.READ)
    return new Float32Array(copy.getMappedRange())
  }
  const at = await read(particles.buffer)
  const speeds = await read(particles.velocityBuffer)
  const grains = {
    count: particles.count,
    notNumbers: 0,
    lowest: 1e9,
    highest: -1e9,
    farthest: 0,
    fastest: 0,
  }
  for (let i = 0; i < particles.count; i++) {
    const [x, y, z] = at.subarray(i * 4, i * 4 + 3)
    if (!Number.isFinite(x + y + z)) {
      grains.notNumbers++
      continue
    }
    grains.lowest = Math.min(grains.lowest, y)
    grains.highest = Math.max(grains.highest, y)
    grains.farthest = Math.max(grains.farthest, Math.hypot(x, z))
    grains.fastest = Math.max(grains.fastest, Math.hypot(...speeds.subarray(i * 4, i * 4 + 3)))
  }
  return grains
}

/** The nodes of the soft bodies that hold their shape, in the same few numbers. */
async function softOf(world: World): Promise<Record<string, number> | undefined> {
  const { device, softBuffer } = world
  if (!softBuffer) return undefined
  const copy = device.createBuffer({
    size: softBuffer.size,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  const encoder = device.createCommandEncoder()
  encoder.copyBufferToBuffer(softBuffer, 0, copy, 0, softBuffer.size)
  device.queue.submit([encoder.finish()])
  await copy.mapAsync(GPUMapMode.READ)
  const data = new Float32Array(copy.getMappedRange().slice(0))
  copy.destroy()
  const found = { count: data.length / 16, notNumbers: 0, lowest: 1e9, highest: -1e9, farthest: 0 }
  for (let k = 0; k < data.length; k += 16) {
    const [x, y, z] = data.subarray(k, k + 3)
    if (!Number.isFinite(x + y + z)) found.notNumbers++
    found.lowest = Math.min(found.lowest, y)
    found.highest = Math.max(found.highest, y)
    found.farthest = Math.max(found.farthest, Math.hypot(x, z))
  }
  return found
}
