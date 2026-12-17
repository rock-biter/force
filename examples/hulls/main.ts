// Convex hulls: cylinders, cones, stones and solids of twelve faces fall with crates in a heap.
// A hull is the shape a film takes when stretched around a set of points (decision 115): it is
// made once, from the points of a three.js geometry or from any points, and given to as many
// bodies as one likes.
//
// A body is where its center of mass is, so a hull keeps its points as measured from there:
// `hull.positions` and `hull.indices` draw it as it collides, which is what ../kit does here.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, gives it bodies, starts it and calls `update` at every frame. What is not
// physics (the three.js scene, the ball under the pointer, the test with no screen) is in ../kit.

import { Body, type BodyShape, Ground, Hull, requestGPUDevice, World } from 'force-gpu'
import { type BufferGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry } from 'three'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const MOST = 240 // rigid bodies, at most
const DENSITY = 400 // kg/m³, about a light wood
const settings = {
  bodies: 60,
  hulls: 0.8, // how many of the bodies are hulls, from 0, none, to 1, all: the rest are crates
  friction: 0.5, // between two bodies, and between a body and the ground
  bounce: 0.1, // the share of the speed of a hit that comes back
}

/** The hull of a three.js geometry: the film around its vertices. */
const hullOf = (geometry: BufferGeometry) => new Hull(geometry.getAttribute('position').array)

/** A stone: the hull of points thrown at random in a ball, squashed a little each way. */
function stone(seed: number, size: number): Hull {
  const random = seeded(seed)
  const squash = [0.6 + random() * 0.4, 0.5 + random() * 0.5, 0.7 + random() * 0.3]
  const points: [number, number, number][] = []
  while (points.length < 40) {
    const p = [random() * 2 - 1, random() * 2 - 1, random() * 2 - 1]
    if (Math.hypot(...p) > 1) continue
    points.push([p[0] * squash[0] * size, p[1] * squash[1] * size, p[2] * squash[2] * size])
  }
  return new Hull(points)
}

// The hulls, each made once: every body of a kind has the same one.
const HULLS = [
  hullOf(new CylinderGeometry(0.3, 0.3, 0.9, 16)), // a log
  hullOf(new CylinderGeometry(0.45, 0.45, 0.25, 16)), // a wheel of cheese
  hullOf(new ConeGeometry(0.4, 1, 16)),
  hullOf(new DodecahedronGeometry(0.45)),
  hullOf(new CylinderGeometry(0.4, 0.4, 0.7, 6)), // a nut of six sides
  stone(3, 0.5),
  stone(8, 0.4),
]

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(),
    friction: settings.friction,
    restitution: settings.bounce,
  })
  let hand: Hand | undefined

  /** The scene: bodies in layers over the floor, that fall on it and on each other. */
  const build = async () => {
    world.clear()
    const random = seeded(7) // the same scene at every start
    const wide = Math.ceil(Math.ceil(Math.sqrt(settings.bodies)) / 2)
    for (let i = 0; i < settings.bodies; i++) {
      const turn = [0, 1, 2, 3].map(() => random() * 2 - 1) as [number, number, number, number]
      const spin = [0, 1, 2].map(() => (random() * 2 - 1) * 2) as [number, number, number]
      const shape: BodyShape =
        random() < settings.hulls
          ? { hull: HULLS[Math.floor(random() * HULLS.length)] }
          : { box: [0, 1, 2].map(() => 0.4 + random() * 0.4) as [number, number, number] }
      world.add(
        new Body({
          shape,
          position: [
            ((i % wide) - (wide - 1) / 2) * 1.3 + (random() - 0.5) * 0.3,
            1.5 + Math.floor(i / (wide * wide)) * 1.4,
            ((Math.floor(i / wide) % wide) - (wide - 1) / 2) * 1.3 + (random() - 0.5) * 0.3,
          ],
          turn,
          spin,
          density: DENSITY,
        }),
      )
    }
    hand?.join(world) // after the bodies: see ../kit/hand.ts
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device)
  stage.view.add(makeBox(12, 0, { walls: false }).lines) // the floor, 24 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, { hand: false, hulls: HULLS })
  stage.view.add(bodies.group)
  hand = makeHand(stage)
  stage.look([0, 0.5, 0], [5.5, 4.5, 7.5])
  const again = oneAtATime(async () => {
    await build()
    bodies.again() // a hull the world had not seen has a number only now
  }, showError)
  await again() // again, with the hand

  const pane = new Pane({ title: 'Convex hulls', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  pane
    .addBinding(settings, 'bodies', { label: 'bodies', min: 1, max: MOST, step: 1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'hulls', { label: 'hulls / crates', min: 0, max: 1, step: 0.1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'friction', { label: 'friction', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'bounce', { label: 'bounce', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ restitution: settings.bounce }))
  pane.addBinding(hand, 'radius', { label: 'ball (m)', min: 0.3, max: 2, step: 0.1 })
  pane.addButton({ title: 'restart' }).on('click', again)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    hand?.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
