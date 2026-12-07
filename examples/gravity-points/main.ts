// Two points that pull: particles, crates and balls with no ground under them and no gravity
// downward. Two points pull them, and the pulls add up (decision 078). One point stands still;
// the other can go around it, and what it leaves behind falls back to the first.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world with its gravity, adds bodies and particles and calls `update` at every
// frame. What is not physics (the three.js scene, the test with no screen) is in ../kit.

import { Body, type Falloff, Particles, PointGravity, requestGPUDevice, World } from 'force-gpu'
import { Mesh, MeshBasicMaterial, SphereGeometry } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { ParticleView } from '../debug/particles.js'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const BODIES = 120
const PARTICLES = 8000
const RADIUS = 0.1 // meters, of a particle
const DENSITY = 400 // kg/m³, about a light wood
const ORBIT = 7 // meters: how far from the first point the second goes around
const settings = {
  strength: 9.81, // of each point, in m/s²
  falloff: 'none' as Falloff, // how the pull changes with the distance
  range: 40, // meters: beyond it a point pulls nothing; the slider's most is no limit
  radius: 2, // for a pull that falls with the square of the distance: where it is full
  moving: true, // whether the second point goes around the first
  ballScale: 1, // what gravity is multiplied by for the balls: 0 none, less than 0 pushed away
}
const NO_LIMIT = 40 // the range on the panel that stands for none

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  // The two sources of gravity. The world reads them before every step: to move one or change
  // its strength, the page changes its fields.
  const still = new PointGravity({ position: [0, 0, 0], strength: settings.strength })
  const around = new PointGravity({ position: [ORBIT, 0, 0], strength: settings.strength })
  // No ground: a world has none unless it is given one.
  const world = new World({
    device,
    gravity: [still, around],
    particles: { radius: RADIUS, friction: 0.3 },
  })
  let balls: Body[] = []

  /** What the panel says, written in the two sources. */
  const pull = () => {
    for (const point of [still, around]) {
      point.strength = settings.strength
      point.falloff = settings.falloff
      // a pull that falls in a straight line needs a range to fall to
      const limited = settings.range < NO_LIMIT || settings.falloff === 'linear'
      point.range = limited ? settings.range : Number.POSITIVE_INFINITY
      point.radius = settings.radius
    }
  }
  /** The scene: a cloud of particles between the points, and crates and balls around it. */
  const build = async () => {
    world.clear()
    balls = []
    const random = seeded(7) // the same scene at every start
    /** A point by chance, between `near` and `far` meters from the middle of the two. */
    const somewhere = (near: number, far: number): [number, number, number] => {
      const way = [0, 1, 2].map(() => random() * 2 - 1)
      const reach = (near + random() * (far - near)) / (Math.hypot(...way) || 1)
      return [ORBIT / 2 + way[0] * reach, way[1] * reach, way[2] * reach]
    }
    for (let i = 0; i < BODIES; i++) {
      const size = 0.15 + random() * 0.2
      const ball = i % 2 === 0
      const body = world.add(
        new Body({
          shape: ball ? { ball: size } : { box: [size * 2, size * 2, size * 2] },
          position: somewhere(4, 8),
          density: DENSITY,
          gravityScale: ball ? settings.ballScale : 1,
        }),
      )
      if (ball) balls.push(body)
    }
    // Four numbers for each particle: where it starts, and 1 / its mass.
    const positions = new Float32Array(PARTICLES * 4)
    for (let i = 0; i < PARTICLES; i++) positions.set([...somewhere(0, 3), 1], i * 4)
    world.add(new Particles({ positions }))
    await world.init()
  }
  pull()
  await build()

  let time = 0 // seconds since the second point began to go around
  /** As time goes by, the second point goes around the first: a turn every 12 seconds. */
  const orbit = (seconds: number) => {
    if (settings.moving) time += seconds
    const angle = (time / 12) * 2 * Math.PI
    around.position = [ORBIT * Math.cos(angle), 0, ORBIT * Math.sin(angle)]
  }
  if (await checked(world, orbit)) return

  const stage = await makeStage(device)
  const bodies = bodiesView(stage.renderer, world)
  stage.view.add(bodies.group)
  const grains = world.particles
  let view: ParticleView | undefined
  /** The particles are drawn from the world's buffer, which is another after every `init`. */
  const drawParticles = () => {
    if (view) stage.view.remove(view.mesh)
    if (!grains?.buffer) return
    view = new ParticleView(stage.renderer, {
      particleCount: grains.count,
      positionBuffer: grains.buffer,
      radius: RADIUS,
    })
    stage.view.add(view.mesh)
  }
  drawParticles()
  // The two points, as red balls: drawn over everything, since what they pull gathers on them.
  const marks = [still, around].map(() => {
    const look = new MeshBasicMaterial({ color: 0xd32f2f, depthTest: false })
    const mark = new Mesh(new SphereGeometry(0.4, 24, 12), look)
    mark.renderOrder = 10
    stage.view.add(mark)
    return mark
  })
  stage.look([0, 0, 0], [0, 12, 22])

  const pane = new Pane({ title: 'Two points that pull', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'strength', { label: 'pull (m/s²)', min: 0, max: 30, step: 0.5 })
    .on('change', pull)
  pane
    .addBinding(settings, 'falloff', {
      label: 'with distance',
      options: { 'the same': 'none', 'in a line': 'linear', 'by the square': 'inverse-square' },
    })
    .on('change', pull)
  pane
    .addBinding(settings, 'range', { label: 'range (m)', min: 2, max: NO_LIMIT, step: 1 })
    .on('change', pull)
  pane
    .addBinding(settings, 'radius', { label: 'radius (m)', min: 0.5, max: 6, step: 0.5 })
    .on('change', pull)
  pane.addBinding(settings, 'moving', { label: 'second moves' })
  pane
    .addBinding(settings, 'ballScale', { label: 'balls × gravity', min: -1, max: 2, step: 0.1 })
    .on('change', () => {
      for (const ball of balls) ball.gravityScale = settings.ballScale
    })
  const restart = oneAtATime(async () => {
    await build()
    drawParticles()
  }, showError)
  pane.addButton({ title: 'restart' }).on('click', restart)

  // The second point is moved, then the world spends the time of the frame in whole steps: it
  // reads the sources again before them.
  stage.start((seconds) => {
    orbit(seconds)
    world.update(seconds)
    bodies.draw()
    marks[0].position.set(...still.position)
    marks[1].position.set(...around.position)
  })
}

start().catch(showError)
