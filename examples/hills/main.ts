// Sand on hills: particles and rigid crates, balls and capsules fall on a ground that is a grid
// of heights, run, roll and slide down its slopes and gather in its valleys. A ball under the
// pointer pushes them.
//
// A ground with hills is `new Ground({ heights, rows, columns, size })`: a height for each point
// of a grid, laid out as the vertices of a three.js PlaneGeometry turned to lie flat. So the same
// numbers make the ground the particles touch and the one that is drawn: height k is the y of
// vertex k.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it. What is
// not physics (the three.js scene, the ball under the pointer, the test with no screen) is in
// ../kit.

import { Body, type BodyShape, Ground, Particles, requestGPUDevice, Wall, World } from 'force-gpu'
import {
  BufferAttribute,
  Color,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  WireframeGeometry,
} from 'three/webgpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage, type Stage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const SIZE = 32 // meters: how wide the ground is, along x and along z
const POINTS = 65 // heights along each side: a square of the grid is 50 cm wide
const DENSITY = 400 // kg/m³, of the balls and the capsules: about a light wood
const settings = {
  particles: 20000,
  bodies: 60, // rigid crates, balls and capsules that fall with the sand
  height: 3, // meters: how high the highest hill is
  friction: 0.5,
}

/**
 * The heights of the ground: a few round hills and a ripple, `rows × columns` numbers, row after
 * row. Row 0 is the one farthest along −z, and each row goes from −x to +x.
 */
function hills(height: number): Float32Array {
  const heights = new Float32Array(POINTS * POINTS)
  // where each hill is, how wide, and how high as a share of the highest
  const mounds = [
    [0, 0, 4, 1], // the one in the middle, which the sand falls on
    [9, 8, 3.5, 0.6],
    [-10, 7, 3, 0.5],
    [8, -9, 3, 0.55],
    [-9, -9, 3.5, 0.45],
  ]
  for (let row = 0; row < POINTS; row++) {
    for (let column = 0; column < POINTS; column++) {
      const x = -SIZE / 2 + (column * SIZE) / (POINTS - 1)
      const z = -SIZE / 2 + (row * SIZE) / (POINTS - 1)
      let y = 0.04 * (Math.sin(x * 0.9) * Math.cos(z * 0.7) + 1)
      for (const [mx, mz, wide, share] of mounds) {
        y += share * Math.exp(-((x - mx) ** 2 + (z - mz) ** 2) / (2 * wide * wide))
      }
      // a rim all around, so that the sand stays on the ground
      const edge = Math.max(Math.abs(x), Math.abs(z)) / (SIZE / 2)
      heights[column + row * POINTS] = height * (y + 2 * Math.max(edge - 0.85, 0))
    }
  }
  return heights
}

/** The particles at the start: a block of layers over the middle, its lowest layer `low` up. */
function block(count: number, low: number): Float32Array {
  const random = seeded(1)
  const side = Math.max(Math.ceil(Math.cbrt(count)), Math.ceil(Math.sqrt(count / 12)))
  const spacing = 2 * RADIUS + 0.01
  const corner = (-(side - 1) * spacing) / 2
  const jitter = () => (random() - 0.5) * 0.01 // so that no particle is exactly over another
  const positions = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    positions.set(
      [
        corner + (i % side) * spacing + jitter(),
        low + Math.floor(i / (side * side)) * spacing + jitter(),
        corner + (Math.floor(i / side) % side) * spacing + jitter(),
        1,
      ],
      i * 4,
    )
  }
  return positions
}

/**
 * The ground as three.js draws it: a plane with a vertex for each height, turned to lie flat,
 * each vertex lifted to its height. Its triangles are the ones the particles touch.
 */
function drawGround(stage: Stage, ground: Ground): () => void {
  const geometry = new PlaneGeometry(SIZE, SIZE, POINTS - 1, POINTS - 1).rotateX(-Math.PI / 2)
  const heights = ground.heights as Float32Array
  const at = geometry.attributes.position
  const colors = new Float32Array(at.count * 3)
  const top = heights.reduce((most, h) => Math.max(most, h), 0.001)
  const low = new Color(0x8a9a78)
  const high = new Color(0xe8e2d0)
  const mixed = new Color()
  for (let k = 0; k < at.count; k++) {
    at.setY(k, heights[k])
    mixed.lerpColors(low, high, heights[k] / top).toArray(colors, k * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true }))
  const lines = new LineSegments(
    new WireframeGeometry(geometry),
    new LineBasicMaterial({ color: 0x6f7a62, transparent: true, opacity: 0.35 }),
  )
  stage.view.add(mesh, lines)
  return () => {
    stage.view.remove(mesh, lines)
    geometry.dispose()
  }
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  let world: World | undefined
  let ground: Ground | undefined
  let hand: Hand | undefined

  /**
   * The scene: a ground with hills, four walls at its rim, and a block of particles let go over
   * its middle. The ground is the world's from when it is made: a new one is a new world.
   */
  const build = async () => {
    // the hand leaves the old world with everything else, and can join the new one
    world?.clear()
    world?.destroy()
    ground = new Ground({
      heights: hills(settings.height),
      rows: POINTS,
      columns: POINTS,
      size: [SIZE, SIZE],
    })
    world = new World({
      device,
      ground,
      particles: { radius: RADIUS, friction: settings.friction },
    })
    const half = SIZE / 2
    world.add(
      new Wall({ normal: [1, 0, 0], constant: half }),
      new Wall({ normal: [-1, 0, 0], constant: half }),
      new Wall({ normal: [0, 0, 1], constant: half }),
      new Wall({ normal: [0, 0, -1], constant: half }),
    )
    world.add(new Particles({ positions: block(settings.particles, settings.height + 1.5) }))
    // Crates, balls and capsules in a ring over the hill in the middle: they roll and slide down
    // its sides.
    const random = seeded(2)
    for (let k = 0; k < settings.bodies; k++) {
      const turn = (k / settings.bodies) * Math.PI * 2
      const far = 1.5 + random() * 2.5
      const position: [number, number, number] = [
        Math.cos(turn) * far,
        settings.height + 3 + random() * 3,
        Math.sin(turn) * far,
      ]
      const turned: [number, number, number, number] = [
        random() - 0.5,
        random() - 0.5,
        random() - 0.5,
        1,
      ]
      const shape: BodyShape =
        k % 3 === 0
          ? { capsule: [0.18 + random() * 0.1, 0.4 + random() * 0.6] }
          : k % 3 === 1
            ? { ball: 0.2 + random() * 0.2 }
            : { box: [0.4 + random() * 0.4, 0.3 + random() * 0.3, 0.4 + random() * 0.4] }
      world.add(new Body({ shape, position, turn: turned, density: DENSITY }))
    }
    hand?.join(world)
    await world.init()
  }
  await build()
  if (world && (await checked(world))) return

  const stage = await makeStage(device, { particles: true })
  // the ball under the pointer keeps its center on the ground, wherever the ground is
  const ball = makeHand(stage, 1.5, undefined, { on: (x, z) => ground?.heightAt(x, z) })
  hand = ball
  stage.look([0, 1.5, 0], [15, 12, 20])
  let redraw: ReturnType<typeof drawParticles> | undefined
  let clearGround: (() => void) | undefined
  let bodies: ReturnType<typeof bodiesView> | undefined
  /** A new scene, and what draws it. */
  const again = oneAtATime(async () => {
    redraw?.(null)
    await build()
    clearGround?.()
    if (!world || !ground) return
    clearGround = drawGround(stage, ground)
    redraw = drawParticles(stage, world, RADIUS)
    // the bodies of the new world, in the place of those of the old
    if (bodies) stage.view.remove(bodies.group)
    bodies = bodiesView(stage.renderer, world, { hand: false })
    stage.view.add(bodies.group)
  }, showError)
  await again()

  const pane = new Pane({ title: 'Sand on hills', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 1000, max: 200000, step: 1000 })
    .on('change', (event) => {
      if (event.last) again()
    })
  pane
    .addBinding(settings, 'bodies', { label: 'rigid bodies', min: 0, max: 300, step: 10 })
    .on('change', (event) => {
      if (event.last) again()
    })
  pane
    .addBinding(settings, 'height', { label: 'hills (m)', min: 0, max: 6, step: 0.5 })
    .on('change', (event) => {
      if (event.last) again()
    })
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world?.particles?.set({ friction: settings.friction }))
  pane.addButton({ title: 'restart' }).on('click', again)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    ball.move(seconds)
    world?.update(seconds)
    bodies?.draw()
  })
}

start().catch(showError)
