// A fountain: particles thrown up from the top of a pillar in a narrow cone, in sets of 25 one
// after the other. They land on the ground around it and pile up; when all 5000 are out, the
// oldest set leaves the ground and is thrown again (decision 087).
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world with a ground and a pillar, prepares the sets of particles, starts it, and at
// every frame lets a set in, or takes the oldest out and in again. Unlike the first world, which
// this demo was made for, the particles meet each other, and do not bounce.

import { Body, Ground, Particles, World } from 'force-gpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  AxesHelper,
  Color,
  GridHelper,
  PerspectiveCamera,
  Scene,
  WebGPURenderer,
} from 'three/webgpu'
import { type Controls, Panel, type Stats } from '../debug/panel.js'
import { ParticleView } from '../debug/particles.js'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'

const RADIUS = 0.04 // meters, of a particle
const SETS = 200 // sets thrown one after the other
const EACH = 5 // particles along a side of a set: 25 in a square
const MIN_SPEED = 4 // m/s
const MAX_SPEED = 10 // m/s: about 5 m high at most
const NARROW = (6 * Math.PI) / 180 // the angles from straight up a particle leaves at
const WIDE = (15 * Math.PI) / 180
const TOP = 1 // meters: the height of the pillar, where the particles leave from
const random = seeded(4)

/**
 * Where a set starts, a small square on the top of the pillar, a hair more than a diameter
 * between two particles; and a speed for each, up and a little out, by chance. It lands away from
 * the pillar, so that the sets that leave after it find the top clear.
 */
function aim(set: Particles): void {
  for (let i = 0; i < EACH * EACH; i++) {
    const gap = 2.1 * RADIUS
    set.positions.set(
      [
        ((i % EACH) - (EACH - 1) / 2) * gap,
        TOP + RADIUS + 0.01,
        (Math.floor(i / EACH) - (EACH - 1) / 2) * gap,
        1,
      ],
      i * 4,
    )
    const theta = NARROW + random() * (WIDE - NARROW)
    const phi = random() * 2 * Math.PI
    const speed = MIN_SPEED + random() * (MAX_SPEED - MIN_SPEED)
    ;(set.velocities as Float32Array).set(
      [
        speed * Math.sin(theta) * Math.cos(phi),
        speed * Math.cos(theta),
        speed * Math.sin(theta) * Math.sin(phi),
      ],
      i * 3,
    )
  }
}

async function start(): Promise<void> {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available here')
  const device = await adapter.requestDevice()
  const controls: Controls = { step: 1 / 60, substeps: 2 }
  // The sets, all prepared: the world keeps room for them, and lets them in one by one.
  const sets = Array.from({ length: SETS }, () => {
    const set = new Particles({
      positions: new Float32Array(EACH * EACH * 4),
      velocities: new Float32Array(EACH * EACH * 3),
    })
    aim(set)
    return set
  })
  let world = new World({ device })
  let thrown = 0 // how many sets have been thrown since the start
  /** A world with a ground and a pillar, and the sets prepared. */
  const make = async () => {
    world.destroy()
    world = new World({
      device,
      ground: new Ground(),
      particles: { radius: RADIUS },
      step: controls.step,
      substeps: controls.substeps,
    })
    world.add(
      new Body({ type: 'fixed', shape: { box: [0.6, TOP, 0.6] }, position: [0, TOP / 2, 0] }),
    )
    world.prepare(...sets)
    // The safe speed of particles so small, a radius in a substep (decision 027), is 4.8 m/s:
    // too slow for a fountain. Its jet is thin, and a particle has room to go faster.
    world.particles?.set({ maxSpeed: 11 })
    thrown = 0
    await world.init()
  }
  /** Throws the next set: one not yet in, or the oldest, taken out and thrown again. */
  const throwOne = () => {
    const set = sets[thrown % SETS]
    if (thrown >= SETS) world.remove(set)
    aim(set)
    world.add(set)
    thrown++
  }
  await make()
  // For the test with no screen, a set every step.
  if (await checked(world, throwOne)) return

  const renderer = new WebGPURenderer({ device, antialias: true })
  await renderer.init()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  document.body.append(renderer.domElement)
  const scene = new Scene()
  scene.background = new Color(0xd8d8d8)
  scene.add(new GridHelper(20, 20, 0x888888, 0xb0b0b0)) // cells of 1 m
  scene.add(new AxesHelper(1)) // 1 m long: X red, Y green, Z blue
  const camera = new PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200)
  camera.position.set(8, 4, 10)
  const orbit = new OrbitControls(camera, renderer.domElement)
  orbit.target.set(0, 2, 0)
  orbit.enableDamping = true
  orbit.dampingFactor = 0.08
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })
  const pillar = bodiesView(renderer, world)
  scene.add(pillar.group)
  // The particles, all the room the world keeps: only those in are drawn, the first rows.
  let particles: ParticleView | undefined
  const draw = () => {
    if (particles) {
      scene.remove(particles.mesh)
      particles.dispose()
    }
    const grains = world.particles
    if (!grains?.buffer) return
    particles = new ParticleView(renderer, {
      particleCount: SETS * EACH * EACH,
      positionBuffer: grains.buffer,
      radius: RADIUS,
    })
    scene.add(particles.mesh)
  }
  draw()

  const stats: Stats = {
    particles: 0,
    time: 0,
    steps: 0,
    stepsLastFrame: 0,
    cpuMs: 0,
    heapMb: Number.NaN,
    gpuMb: 0,
  }
  let paused = false
  const restart = oneAtATime(async () => {
    await make()
    // the pillar's view follows the world it draws
    scene.remove(pillar.group)
    Object.assign(pillar, bodiesView(renderer, world))
    scene.add(pillar.group)
    draw()
  }, showError)
  const panel = new Panel(controls, stats, {
    togglePause: () => {
      paused = !paused
      return paused
    },
    stepOnce: () => {
      if (!paused) return
      throwOne()
      world.update(world.step)
    },
    restart,
  })

  let last: number | undefined
  renderer.setAnimationLoop((now) => {
    panel.beginFrame()
    const begun = performance.now()
    const seconds = last === undefined ? 0 : Math.min((now - last) / 1000, 4 * controls.step)
    last = now
    if (!paused && seconds > 0 && world.isStarted) {
      throwOne() // a set every frame
      stats.stepsLastFrame = world.update(seconds)
    }
    const grains = world.particles
    stats.particles = grains?.count ?? 0
    stats.time = world.time
    stats.steps = world.stepCount
    if (particles) particles.count = stats.particles // the first rows: those in
    pillar.draw()
    orbit.update()
    renderer.render(scene, camera)
    stats.cpuMs = performance.now() - begun
    stats.gpuMb = renderer.info.memory.total / 1e6
    panel.endFrame()
  })
}

start().catch(showError)
