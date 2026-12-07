// A cloth over a pile: rigid crates, capsules and balls fall in a pile, and a cloth, let go higher
// up, falls on it once they have landed and covers it. The cloth has a thickness (decision 094):
// the bodies meet it as a surface, pushed along its normal, and not as a net of spheres a corner
// could pass between. The pointer takes hold of the cloth and drags it (decision 093).
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, adds the bodies and a `Cloth` (decision 082), starts it and calls `update`
// at every frame. What is not physics (the three.js scene, the test with no screen) is in ../kit.

import { Body, type BodyShape, Cloth, Ground, requestGPUDevice, World } from 'force-gpu'
import { Color } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { type ClothLook, ClothView } from '../debug/cloth.js'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { makeBox } from '../kit/box.js'
import { checked } from '../kit/check.js'
import { grabWith } from '../kit/grab.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.025 // meters, of a particle of the cloth: they are 5 cm apart
const THICKNESS = 2 * RADIUS // meters: as thick as its particles, so no corner passes between two
const DENSITY = 400 // kg/m³, about a light wood
const CLOTH_UP = 9 // meters: how high the cloth starts, flat
const settings = {
  bodies: 60,
  side: 6, // meters: the cloth is a square this wide
  mass: 0.05, // kg, of each particle of the cloth: 20 kg a square meter, a heavy canvas
  bendGive: 5, // how much a link against folding gives, in mm per newton: more drapes softer
  friction: 0.4, // between the cloth and the bodies
  reach: 0.5, // meters: how much of the cloth around the pointer the hand holds
  // how the cloth is drawn: a slab as thick as its particles, so that no corner of a crate, resting
  // between two of them, shows through a surface drawn through their centers
  look: 'slab' as 'particles' | ClothLook,
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(),
    // balls and capsules that resist rolling more than by default, so that the pile stays a pile
    rolling: 0.1,
    particles: { radius: RADIUS, friction: settings.friction },
  })
  // the air slows the cloth a little, so that it comes down once the pile has landed
  world.particles?.set({ drag: 0.5 })
  let cloth: Cloth | undefined

  /** The pile, in layers of sixteen over a small floor, and the cloth high above it, flat. */
  const build = async () => {
    world.clear()
    const random = seeded(5) // the same scene at every start
    for (let i = 0; i < settings.bodies; i++) {
      const turn = [0, 1, 2, 3].map(() => random() * 2 - 1) as [number, number, number, number]
      // a crate, a capsule or a ball, by chance, from 30 to 80 cm across
      const kind = Math.floor(random() * 3)
      const shape: BodyShape =
        kind === 0
          ? { box: [0, 1, 2].map(() => 0.3 + random() * 0.5) as [number, number, number] }
          : kind === 1
            ? { capsule: [0.12 + random() * 0.13, 0.3 + random() * 0.5] }
            : { ball: 0.15 + random() * 0.25 }
      world.add(
        new Body({
          shape,
          position: [
            ((i % 4) - 1.5) * 0.75 + (random() - 0.5) * 0.2,
            0.6 + Math.floor(i / 16) * 0.85,
            ((Math.floor(i / 4) % 4) - 1.5) * 0.75 + (random() - 0.5) * 0.2,
          ],
          turn,
          density: DENSITY,
        }),
      )
    }
    // Made upright, as a PlaneGeometry, then laid flat by a quarter turn around X.
    const across = Math.round(settings.side / (2 * RADIUS))
    cloth = world.add(
      new Cloth({
        columns: across,
        rows: across,
        position: [0, CLOTH_UP, 0],
        turn: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2],
        bendGive: settings.bendGive,
        mass: settings.mass,
        thickness: THICKNESS,
      }),
    )
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  stage.view.add(makeBox(8, 0, { walls: false }).lines) // the floor, 16 m wide, with no walls
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  const color = new Color('#4ea3ff')
  const drawn = drawParticles(stage, world, RADIUS)
  // Drawn as its particles, or as a surface through them. A surface finds where each of its
  // vertices is by the name of its particle, in the world's register, since the world keeps its
  // particles in another order (decision 082).
  let surface: ClothView | undefined
  const redraw = () => {
    if (surface) {
      stage.view.remove(surface.mesh)
      surface.dispose()
      surface = undefined
    }
    const particles = world.particles
    if (settings.look === 'particles' || !cloth || !particles?.buffer || !particles.registerBuffer)
      return drawn({ massRange: [1, 1], massColors: [color, color] })
    drawn(null)
    surface = new ClothView(
      stage.renderer,
      {
        particleCount: particles.count,
        positionBuffer: particles.buffer,
        registerBuffer: particles.registerBuffer,
        columns: cloth.columns,
        rows: cloth.rows,
        first: cloth.first,
      },
      color,
      settings.look,
    )
    surface.thickness.value = THICKNESS
    stage.view.add(surface.mesh)
  }
  stage.look([0, 0.8, 0], [6, 5, 8])
  // press on the cloth to take hold of it, and drag; elsewhere the camera turns
  const hand = { reach: settings.reach }
  grabWith(stage, world, hand)
  const restart = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)
  await restart() // again, now that it is drawn

  const pane = new Pane({ title: 'A cloth over a pile', expanded: window.innerWidth >= 600 })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) restart()
  }
  pane
    .addBinding(settings, 'bodies', { label: 'bodies', min: 1, max: 120, step: 1 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'side', { label: 'cloth (m)', min: 2, max: 8, step: 0.5 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'mass', {
      label: 'cloth kg / particle',
      min: 0.01,
      max: 0.25,
      step: 0.01,
    })
    .on('change', onLast)
  pane
    .addBinding(settings, 'bendGive', { label: 'fold give (mm/N)', min: 0.5, max: 20, step: 0.5 })
    .on('change', onLast)
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.friction }))
  pane
    .addBinding(settings, 'reach', { label: 'hand (m)', min: 0.1, max: 2, step: 0.1 })
    .on('change', () => {
      hand.reach = settings.reach
    })
  pane
    .addBinding(settings, 'look', {
      label: 'cloth drawn as',
      options: { particles: 'particles', 'a surface': 'surface', 'a slab': 'slab' },
    })
    .on('change', redraw)
  pane.addButton({ title: 'restart' }).on('click', restart)

  // The world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
