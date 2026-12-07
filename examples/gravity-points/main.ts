// A solar system: a sun in the middle and seven planets that go around it, each a pull shown as a
// red point, and a disk of particles, small crates and small balls that start turning all at the
// same angular speed. No ground and no gravity downward: the eight pulls add up (decision 078).
//
// Each pull falls with the square of the distance, as a planet's does, from the radius of the
// planet it stands for: inside, it is as strong as there. That radius grows with the cube root of
// the pull, as if the pull came from a mass as large as its volume, and the red point with it. The
// page moves the planets along their circles, as fast as a real orbit around the sun would go at
// that distance. The points are not bodies: what falls on one goes through it.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world with its gravity, adds bodies and particles, starts it and calls `update` at
// every frame. What is not physics (the three.js scene, the test with no screen) is in ../kit.

import { Body, Particles, PointGravity, requestGPUDevice, World } from 'force-gpu'
import { Color, GridHelper, Mesh, MeshBasicMaterial, SphereGeometry } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { ParticleView } from '../debug/particles.js'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const PARTICLES = 24000
const RADIUS = 0.1 // meters, of a particle
const DENSITY = 400 // kg/m³, about a light wood
const HEAVIEST = 100 // kg: the lightest particle is 1 kg
const DISK = [4, 50] as const // meters from the sun: where the disk begins and ends
/** The radius of a planet, in meters, from its pull: the cube root of it, a sun of 135 is 2.5 m. */
const SIZE = 2.5 / Math.cbrt(135)
const sizeOf = (pull: number) => SIZE * Math.cbrt(pull)
/** How large a red point is, for a radius: small enough not to hide what is near it. */
const MARK = 0.14
/** The colors of the particles, by mass: light blue the lightest, pink the heaviest. */
const LIGHT_BLUE = new Color(0x7fd6ff)
const PINK = new Color(0xff8fcf)

/**
 * A pull, in m³/s²: what it pulls by at a distance d from the center, beyond the planet's radius,
 * is pull / d², in m/s². The sun's is the largest; then the planets', and their orbits.
 */
const settings = {
  sun: 135,
  planets: [
    { orbit: 8, pull: 57 },
    { orbit: 13, pull: 40 },
    { orbit: 18, pull: 67 },
    { orbit: 24, pull: 40 },
    { orbit: 31, pull: 60 },
    { orbit: 39, pull: 59 },
    { orbit: 48, pull: 94 },
  ],
  bodies: 600, // small bodies in the disk: half crates, half balls
  spin: 0.09, // radians a second: how fast the disk turns at the start, the same at every distance
  moving: true, // whether the planets go around
  speed: 2, // how many times faster than a real orbit around the sun the planets go
}

/** A pull that falls with the square of the distance from the surface of its body on. */
const pullOf = (pull: number, position: [number, number, number]) =>
  new PointGravity({
    position,
    strength: pull / sizeOf(pull) ** 2,
    falloff: 'inverse-square',
    radius: sizeOf(pull),
  })

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const sun = pullOf(settings.sun, [0, 0, 0])
  const random = seeded(7)
  // Where each planet starts on its circle: by chance, the same at every start.
  const phases = settings.planets.map(() => random() * 2 * Math.PI)
  const pulls = settings.planets.map((planet, k) =>
    pullOf(planet.pull, [
      planet.orbit * Math.cos(phases[k]),
      0,
      planet.orbit * Math.sin(phases[k]),
    ]),
  )
  // No ground: a world has none unless it is given one. And its gravity is the eight pulls.
  const world = new World({
    device,
    gravity: [sun, ...pulls],
    particles: { radius: RADIUS, friction: 0.3 },
  })
  let angles = [...phases] // where each planet is on its circle now, in radians

  /** Where planet k is now. */
  const placeOf = (k: number): [number, number, number] => {
    const { orbit } = settings.planets[k]
    return [orbit * Math.cos(angles[k]), 0, orbit * Math.sin(angles[k])]
  }

  /** The scene: the disk, and the planets where they start. */
  const build = async () => {
    world.clear()
    angles = [...phases]
    const random = seeded(3) // the same disk at every start
    /** A point of the disk by chance, as many in every square meter, and its speed at the start. */
    const somewhere = () => {
      const [near, far] = DISK
      const r = Math.sqrt(near * near + random() * (far * far - near * near))
      const angle = random() * 2 * Math.PI
      const [x, z] = [r * Math.cos(angle), r * Math.sin(angle)]
      const position: [number, number, number] = [x, (random() - 0.5) * 0.6, z]
      // turning around the y axis: at a speed that grows with the distance, the same in angle
      const velocity: [number, number, number] = [-settings.spin * z, 0, settings.spin * x]
      return { position, velocity }
    }
    // Four numbers for each particle: where it starts, and 1 / its mass, from 1 to 100 kg by
    // chance, as many light as heavy on a scale of ratios; three for its speed.
    const positions = new Float32Array(PARTICLES * 4)
    const velocities = new Float32Array(PARTICLES * 3)
    for (let i = 0; i < PARTICLES; i++) {
      const { position, velocity } = somewhere()
      positions.set([...position, 1 / HEAVIEST ** random()], i * 4)
      velocities.set(velocity, i * 3)
    }
    world.add(new Particles({ positions, velocities }))
    for (let i = 0; i < settings.bodies; i++) {
      const size = 0.1 + random() * 0.15
      const { position, velocity } = somewhere()
      world.add(
        new Body({
          shape: i % 2 === 0 ? { ball: size } : { box: [2 * size, 2 * size, 2 * size] },
          position,
          velocity,
          density: DENSITY,
        }),
      )
    }
    settings.planets.forEach((_, k) => {
      pulls[k].position = placeOf(k)
    })
    await world.init()
  }
  await build()

  /**
   * As time goes by, each planet goes on along its circle, and its pull with it: `speed` times as
   * fast as a real orbit around the sun would go at that distance, a little more slowly far out.
   */
  const orbit = (seconds: number) => {
    settings.planets.forEach(({ orbit }, k) => {
      if (settings.moving)
        angles[k] += settings.speed * Math.sqrt(settings.sun / orbit ** 3) * seconds
    })
    settings.planets.forEach((_, k) => {
      pulls[k].position = placeOf(k)
    })
  }
  if (await checked(world, orbit)) return

  const stage = await makeStage(device)
  // Space: black, and no floor, since there is no ground.
  stage.view.background = new Color(0x000000)
  for (const grid of stage.view.children.filter((child) => child instanceof GridHelper)) {
    stage.view.remove(grid)
  }
  const bodies = bodiesView(stage.renderer, world)
  stage.view.add(bodies.group)
  const grains = world.particles
  let view: ParticleView | undefined
  /** The particles are drawn from the world's buffer, which is another after every `init`. */
  const drawParticles = () => {
    if (view) stage.view.remove(view.mesh)
    if (!grains?.buffer) return
    view = new ParticleView(
      stage.renderer,
      { particleCount: grains.count, positionBuffer: grains.buffer, radius: RADIUS },
      // by mass, on a scale of ratios: light blue the lightest, pink the heaviest
      { massRange: [1, HEAVIEST], massColors: [LIGHT_BLUE, PINK] },
    )
    stage.view.add(view.mesh)
  }
  drawParticles()
  // The sun and the planets, as red points as large as their pulls: drawn over everything, since
  // what they pull gathers on them.
  const look = new MeshBasicMaterial({ color: 0xd32f2f, depthTest: false })
  const marks = [settings.sun, ...settings.planets.map((planet) => planet.pull)].map((pull) => {
    const mark = new Mesh(new SphereGeometry(1, 24, 12), look)
    mark.scale.setScalar(MARK * sizeOf(pull))
    mark.renderOrder = 10
    stage.view.add(mark)
    return mark
  })
  stage.look([0, 0, 0], [0, 56, 68])

  const pane = new Pane({ title: 'A solar system', expanded: window.innerWidth >= 600 })
  const forces = pane.addFolder({ title: 'pulls (m³/s²)' })
  // A pull that changes: the strength of its gravity, the radius it falls from, and its body.
  forces
    .addBinding(settings, 'sun', { label: 'sun', min: 10, max: 400, step: 5 })
    .on('change', () => {
      sun.strength = settings.sun / sizeOf(settings.sun) ** 2
      sun.radius = sizeOf(settings.sun)
      marks[0].scale.setScalar(MARK * sizeOf(settings.sun))
    })
  settings.planets.forEach((planet, k) => {
    forces
      .addBinding(planet, 'pull', { label: `planet ${k + 1}`, min: 1, max: 120, step: 1 })
      .on('change', () => {
        pulls[k].strength = planet.pull / sizeOf(planet.pull) ** 2
        pulls[k].radius = sizeOf(planet.pull)
        marks[k + 1].scale.setScalar(MARK * sizeOf(planet.pull))
      })
  })
  pane.addBinding(settings, 'moving', { label: 'planets move' })
  pane.addBinding(settings, 'speed', {
    label: 'planets × orbit speed',
    min: 0.5,
    max: 5,
    step: 0.1,
  })
  pane.addBinding(settings, 'bodies', { label: 'bodies in the disk', min: 0, max: 1000, step: 10 })
  pane.addBinding(settings, 'spin', { label: 'disk spin (rad/s)', min: 0, max: 0.6, step: 0.01 })
  const restart = oneAtATime(async () => {
    await build()
    drawParticles()
  }, showError)
  pane.addButton({ title: 'restart' }).on('click', restart)

  // The planets are moved, then the world spends the time of the frame in whole steps: it reads
  // the pulls again before them.
  stage.start((seconds) => {
    orbit(seconds)
    world.update(seconds)
    bodies.draw()
    marks[0].position.set(...sun.position)
    pulls.forEach((pull, k) => {
      marks[k + 1].position.set(...pull.position)
    })
  })
}

start().catch(showError)
