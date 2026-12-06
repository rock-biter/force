// A test with no screen. With ?check=180 in its address a demo runs that many steps at once and
// writes its bodies as numbers on the page, without drawing; with &report=<address> it also sends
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
  const size = world.bodies.count * BODY_FLOATS * 4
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
  for (let i = 0; i < world.bodies.count; i++) {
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
  output.textContent = JSON.stringify({ steps, ms: performance.now() - started, trace: [], rows })
  document.body.append(output)
  const report = query.get('report')
  if (report) await fetch(report, { method: 'POST', body: output.textContent })
  return true
}
