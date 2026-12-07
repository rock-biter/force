// Particles in a disk around a point that pulls them, each started at the speed of a circle at its
// distance. With a pull that falls with the square of the distance, as a planet's, the disk turns
// for long; change the falloff while it turns, and the circles no longer hold. The example of the
// page "Gravity" (docs/manual/api-gravity.md).

import { Particles, PointGravity, requestGPUDevice, World } from 'force-gpu'
import { Pane } from 'tweakpane'
import { showError } from '../../../debug/viewer.js'
import { checked } from '../../../kit/check.js'
import { drawParticles } from '../../../kit/particles-view.js'
import { oneAtATime } from '../../../kit/serial.js'
import { makeStage } from '../../../kit/stage.js'

const RADIUS = 0.04 // meters, of a particle
const CENTER = [0, 2, 0] as const
const settings = {
  particles: 3000,
  strength: 4, // m/s², the pull at `radius` from the point
  radius: 1, // meters
  falloff: 'inverse-square' as 'none' | 'linear' | 'inverse-square',
}

/** How strong the pull is at a distance, as the engine works it out (src/gravity.ts). */
const pullAt = (far: number) =>
  settings.falloff === 'inverse-square'
    ? settings.strength * Math.min(1, (settings.radius / far) ** 2)
    : settings.strength // 'linear' falls to nothing at a range, and this pull has none

/**
 * A disk from 1.5 to 4 m around the point, its particles on a square grid a hair wider than a
 * particle, so that none starts inside another: spread over the whole disk, then layer after
 * layer when `count` needs more. Each starts at the speed of a circle at its distance.
 */
function disk(count: number): { positions: Float32Array; velocities: Float32Array } {
  const gap = 2 * RADIUS + 0.02
  const places: [number, number][] = []
  for (let x = -4; x <= 4; x += gap)
    for (let z = -4; z <= 4; z += gap) {
      const far = Math.hypot(x, z)
      if (far >= 1.5 && far <= 4) places.push([x, z])
    }
  const positions = new Float32Array(count * 4)
  const velocities = new Float32Array(count * 3)
  const n = places.length
  for (let i = 0; i < count; i++) {
    // fewer than the places: spread over all of them; more: a layer above, and so on
    const [x, z] = places[count <= n ? Math.floor((i * n) / count) : i % n]
    const layer = count <= n ? 0 : Math.floor(i / n)
    const far = Math.hypot(x, z)
    positions.set([CENTER[0] + x, CENTER[1] + layer * gap, CENTER[2] + z, 1], i * 4)
    // a circle: the pull is what turns the speed, v² / far
    const speed = Math.sqrt(pullAt(far) * far)
    velocities.set([(-z / far) * speed, 0, (x / far) * speed], i * 3)
  }
  return { positions, velocities }
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const pull = new PointGravity({
    position: [...CENTER],
    strength: settings.strength,
    falloff: settings.falloff,
    radius: settings.radius,
  })
  // No ground, and no gravity but the point's.
  const world = new World({ device, gravity: [pull], particles: { radius: RADIUS, friction: 0.1 } })

  const build = async () => {
    world.clear()
    world.add(new Particles(disk(settings.particles)))
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  const redraw = drawParticles(stage, world, RADIUS, { massRange: [1, 1] }) // all of 1 kg: light blue
  stage.look([...CENTER], [0, 7, 7])
  const restart = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)

  // The fields of a PointGravity can change while the world runs: it reads them before its steps.
  const pane = new Pane({ title: 'A point that pulls', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'strength', { label: 'strength (m/s²)', min: 0, max: 20, step: 0.1 })
    .on('change', () => {
      pull.strength = settings.strength
    })
  pane
    .addBinding(settings, 'radius', { label: 'radius (m)', min: 0.2, max: 3, step: 0.1 })
    .on('change', () => {
      pull.radius = settings.radius
    })
  pane
    .addBinding(settings, 'falloff', {
      label: 'falloff',
      options: { 'inverse square': 'inverse-square', none: 'none' },
    })
    .on('change', () => {
      pull.falloff = settings.falloff
    })
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 500, max: 12000, step: 500 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane.addButton({ title: 'start again' }).on('click', restart)

  stage.start((seconds) => world.update(seconds))
}

start().catch(showError)
