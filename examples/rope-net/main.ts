// A net of ropes hung as a sack: ropes along two directions that share a particle where they cross,
// a knot, held by its four corners, closer together than the net is wide. Wooden balls, larger than
// its holes, fall in. A ball under the pointer pushes the net and the balls.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page works out the shape of the net, gives its particles and springs to a `SoftBody` (decision
// 089), adds the balls as rigid bodies, starts the world and calls `update` at every frame. A world
// keeps the radius of its particles: for particles of another size, the page makes another world.
// What is not physics (the three.js scene, the ball under the pointer, the test with no screen) is
// in ../kit.

import { Body, Ground, requestGPUDevice, SoftBody, World } from 'force-gpu'
import { Color } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { type RopeLook, RopeView } from '../debug/rope.js'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const HOLE = 0.4 // meters from a knot to the next
const KNOTS = 16 // knots along each side: a net of 6 m
const TOP = 6 // meters: the height the corners are held at
const DENSITY = 200 // kg/m³, a light wood
const HALF = 5 // meters from the middle of the box to each wall
const settings = {
  radius: 0.025, // meters, of a particle of rope: 0.4 m from a knot to the next is a whole number
  balls: 12,
  size: 0.5, // meters, the radius of a ball: more than half a hole
  corners: 3, // meters between two corners side by side: the net is 6 m wide
  give: 0, // how much a rope gives, in mm per newton: 0 is a rod
  damping: 0.5, // how fast a rope's own swing dies: 0 never, 1 with no bounce
  springRounds: 10, // passes over the springs in a substep: more, a stiffer net
  drag: 0.5, // how fast the air slows a particle, in 1 / s
  friction: 0.3,
  look: 'cylinder' as 'particles' | RopeLook, // how the ropes are drawn: as thick as their particles
}

/**
 * Where the knots of the net hang when its corners are `corners` meters apart, KNOTS × KNOTS of
 * them, row after row: three numbers each. Worked out before the world starts, by moving the knots
 * a little down and then putting every two neighbours back at HOLE from each other, many times
 * over: a net of ropes that do not stretch, hanging. The last rounds only put the lengths back.
 */
function hang(corners: number): Float32Array {
  const knot = (column: number, row: number) => column + row * KNOTS
  const at = new Float32Array(KNOTS * KNOTS * 3)
  for (let row = 0; row < KNOTS; row++)
    for (let column = 0; column < KNOTS; column++) {
      const u = (2 * column) / (KNOTS - 1) - 1
      const v = (2 * row) / (KNOTS - 1) - 1
      // a first guess: shrunk to the corners, and already sagging in the middle
      at.set(
        [(u * corners) / 2, TOP - 3 * (1 - u * u) * (1 - v * v), (v * corners) / 2],
        knot(column, row) * 3,
      )
    }
  const last = KNOTS - 1
  const held = new Set([knot(0, 0), knot(last, 0), knot(0, last), knot(last, last)])
  const pairs: [number, number][] = []
  for (let row = 0; row < KNOTS; row++)
    for (let column = 0; column < KNOTS; column++) {
      if (column < last) pairs.push([knot(column, row), knot(column + 1, row)])
      if (row < last) pairs.push([knot(column, row), knot(column, row + 1)])
    }
  for (let round = 0; round < 3000; round++) {
    if (round < 2000)
      for (let k = 0; k < KNOTS * KNOTS; k++) if (!held.has(k)) at[k * 3 + 1] -= 0.002
    for (const [a, b] of pairs) {
      const fixedA = held.has(a)
      const fixedB = held.has(b)
      if (fixedA && fixedB) continue
      const d = [0, 1, 2].map((axis) => at[b * 3 + axis] - at[a * 3 + axis])
      const far = Math.hypot(d[0], d[1], d[2]) || 1e-9
      const move = (far - HOLE) / far
      const shareA = fixedA ? 0 : fixedB ? 1 : 0.5
      for (let axis = 0; axis < 3; axis++) {
        at[a * 3 + axis] += d[axis] * move * shareA
        at[b * 3 + axis] -= d[axis] * move * (1 - shareA)
      }
    }
  }
  return at
}

/**
 * The net as a soft body, for particles of `radius`: the knots first, then the particles between
 * two knots, one diameter apart along the line that joins them. And the lines of the net, as the
 * names along each, for drawing: the rows, then the columns, each from one side to the other.
 */
function net(corners: number, radius: number) {
  const knots = hang(corners)
  const each = Math.round(HOLE / (2 * radius)) // diameters from a knot to the next
  const between = each - 1 // particles between two knots
  const count = KNOTS * KNOTS + 2 * KNOTS * (KNOTS - 1) * between
  const positions = new Float32Array(count * 4)
  for (let k = 0; k < KNOTS * KNOTS; k++) {
    positions.set([knots[k * 3], knots[k * 3 + 1], knots[k * 3 + 2], 1], k * 4)
  }
  const springs: number[] = []
  const lines: number[] = []
  let next = KNOTS * KNOTS
  // a line of the net, from one side to the other: `knotAt(k)` is its k-th knot
  const line = (knotAt: (k: number) => number) => {
    for (let k = 0; k + 1 < KNOTS; k++) {
      const [a, b] = [knotAt(k), knotAt(k + 1)]
      let before = a
      lines.push(a)
      for (let j = 1; j <= between; j++) {
        const t = j / each
        for (let axis = 0; axis < 3; axis++) {
          positions[next * 4 + axis] = knots[a * 3 + axis] * (1 - t) + knots[b * 3 + axis] * t
        }
        positions[next * 4 + 3] = 1 // 1 / its mass: 1 kg
        springs.push(before, next)
        lines.push(next)
        before = next++
      }
      springs.push(before, b)
    }
    lines.push(knotAt(KNOTS - 1))
  }
  for (let row = 0; row < KNOTS; row++) line((k) => k + row * KNOTS)
  for (let column = 0; column < KNOTS; column++) line((k) => column + k * KNOTS)
  const body = new SoftBody({ positions, springs, give: settings.give, damping: settings.damping })
  // held by the four corners
  body.pin(0, KNOTS - 1, KNOTS * (KNOTS - 1), KNOTS * KNOTS - 1)
  return { body, lines, length: (KNOTS - 1) * each + 1 }
}

/** A world for rope particles of `radius`: what the panel sets in it is set again in each. */
function makeWorld(device: GPUDevice, radius: number): World {
  const world = new World({
    device,
    ground: new Ground(),
    particles: { radius, friction: settings.friction },
    // Three substeps, and ten passes over the springs in each: with fewer, the net stretches
    // under its own weight and the balls until they go through its holes.
    substeps: 3,
  })
  world.particles?.set({ drag: settings.drag, springRounds: settings.springRounds })
  return world
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  let world = makeWorld(device, settings.radius)
  const box = makeBox(HALF, 9)
  let hand: Hand | undefined
  let lines: number[] = []
  let length = 0 // names along each line of the net

  /** The net, hanging as a sack, and the balls inside its mouth, ready to fall in. */
  const build = async () => {
    world.clear()
    world.add(...box.walls(false)) // the floor is the world's ground
    const made = net(settings.corners, settings.radius)
    lines = made.lines
    length = made.length
    world.add(made.body)
    // The balls, in a column two by two that starts a meter inside the mouth of the sack.
    const random = seeded(3)
    const apart = 2 * settings.size + 0.02
    for (let i = 0; i < settings.balls; i++) {
      const jitter = () => (random() - 0.5) * 0.1
      world.add(
        new Body({
          shape: { ball: settings.size },
          position: [
            ((i % 2) - 0.5) * apart + jitter(),
            TOP - 1 + Math.floor(i / 4) * apart,
            ((Math.floor(i / 2) % 2) - 0.5) * apart + jitter(),
          ],
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(box.lines)
  // The balls and the net, drawn from the buffers of the world: made again with a new world.
  const color = new Color('#2f6f62')
  let balls = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(balls.group)
  let radius = settings.radius // the radius of the world there is
  let drawn = drawParticles(stage, world, radius)
  let solid: RopeView | undefined
  // Drawn as cylinders along the lines of the net, or as its particles. A cylinder finds where
  // each of its rings is by the name of its particle, in the world's register, since the world
  // keeps its particles in another order (decision 082). A knot is in two lines.
  /** Takes the net out of the scene, drawn either way. */
  const undraw = () => {
    if (solid) {
      stage.view.remove(solid.mesh)
      solid.dispose()
      solid = undefined
    }
    drawn(null)
  }
  const redraw = () => {
    undraw()
    const particles = world.particles
    if (settings.look === 'particles' || !particles?.buffer || !particles.registerBuffer)
      return drawn({ massRange: [1, 1], massColors: [color, color] })
    drawn(null)
    solid = new RopeView(
      stage.renderer,
      {
        particleCount: particles.count,
        positionBuffer: particles.buffer,
        registerBuffer: particles.registerBuffer,
        length,
        names: lines,
      },
      color,
      settings.look,
    )
    solid.thickness.value = 2 * radius
    stage.view.add(solid.mesh)
  }
  // a ball of one's own, moving on a level 2 m up, where the bottom of the sack hangs
  const ball = makeHand(stage, 0.8, undefined, { height: 2 })
  hand = ball
  stage.look([0, 3, 0], [8, 7, 10])
  const restart = oneAtATime(async () => {
    if (settings.radius === radius) {
      await build()
      return redraw()
    }
    // Another size of particles: another world. What draws the old one leaves the scene before
    // the old world goes, since three.js would still read its buffers; what draws the new one
    // comes once it has started.
    undraw()
    stage.view.remove(balls.group)
    world.destroy()
    world = makeWorld(device, settings.radius)
    radius = settings.radius
    await build()
    balls = bodiesView(stage.renderer, world, { hand: false })
    stage.view.add(balls.group)
    drawn = drawParticles(stage, world, radius)
    redraw()
  }, showError)
  await restart() // again, with the hand

  const pane = new Pane({ title: 'A net of ropes', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  pane
    .addBinding(settings, 'radius', {
      label: 'rope particles',
      options: { '2 cm': 0.02, '2.5 cm': 0.025, '4 cm': 0.04, '5 cm': 0.05, '10 cm': 0.1 },
    })
    .on('change', () => restart())
  pane
    .addBinding(settings, 'balls', { label: 'balls', min: 1, max: 24, step: 1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'size', { label: 'ball size (m)', min: 0.25, max: 0.8, step: 0.05 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'corners', { label: 'corners apart (m)', min: 1, max: 6, step: 0.25 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'give', { label: 'give (mm/N)', min: 0, max: 0.01, step: 0.001 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'damping', { label: 'damping', min: 0, max: 1, step: 0.05 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'springRounds', { label: 'spring rounds', min: 1, max: 20, step: 1 })
    .on('change', () => world.particles?.set({ springRounds: settings.springRounds }))
  pane
    .addBinding(settings, 'drag', { label: 'drag (1/s)', min: 0, max: 5, step: 0.1 })
    .on('change', () => world.particles?.set({ drag: settings.drag }))
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'look', {
      label: 'drawn as',
      options: { cylinders: 'cylinder', boxes: 'box', ribbons: 'plane', particles: 'particles' },
    })
    .on('change', redraw)
  pane.addBinding(ball, 'radius', { label: 'your ball (m)', min: 0.3, max: 2, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', restart)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    ball.move(seconds)
    world.update(seconds)
    balls.draw()
  })
}

start().catch(showError)
