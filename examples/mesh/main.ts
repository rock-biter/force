// Sand on a mesh: particles and rigid balls, capsules and crates fall on a mesh of triangles that
// does not move, pile on it, roll down it and fall through its holes. A ball under the pointer
// pushes the particles.
//
// A mesh is `new Mesh({ positions, indices })`: the corners and the triangles of a three.js
// geometry, as they are. Here four geometries, a knot, a ramp, stairs and a rock, are each put
// where they stand and joined into one, and that one is both what is drawn and what the
// particles touch. A mesh is prepared once, when it is made, and never moves.
//
// Its triangles have one side, the one three.js draws: these shapes are closed, so their outside.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it. What is
// not physics (the three.js scene, the ball under the pointer, the test with no screen) is in
// ../kit.

import {
  Body,
  type BodyShape,
  Ground,
  Mesh,
  Particles,
  requestGPUDevice,
  Wall,
  World,
} from 'force-gpu'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  BoxGeometry,
  type BufferGeometry,
  HemisphereLight,
  IcosahedronGeometry,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Mesh as ThreeMesh,
  TorusKnotGeometry,
} from 'three/webgpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const HALF = 9 // meters: the walls are this far from the middle
const DENSITY = 400 // kg/m³, of the bodies: about a light wood
const settings = {
  particles: 20000,
  bodies: 60, // rigid balls, capsules and crates that fall with the sand
  detail: 120, // segments along the knot: with 12 around, 24 triangles each
  friction: 0.5,
}

/**
 * The level, as one three.js geometry: a knot standing in the middle, a ramp, stairs, and a rock
 * of few faces. Each is made around the origin, then put where it stands.
 */
function level(): BufferGeometry {
  const knot = new TorusKnotGeometry(2.2, 0.55, settings.detail, 12).rotateX(Math.PI / 2)
  knot.translate(0, 2.2, 0)
  // a slab 6 m long, tilted by about 23 degrees, its low end near the floor
  const ramp = new BoxGeometry(3, 0.3, 6).rotateX(0.4).translate(-5, 1.5, 0)
  const stairs = [0, 1, 2, 3].map((step) =>
    new BoxGeometry(3, 0.5, 1).translate(5, 0.25 + step * 0.5, -1.5 + step),
  )
  const rock = new IcosahedronGeometry(1.2, 1).scale(1.3, 0.8, 1).translate(0.5, 0.7, 5.5)
  // one list of triangles, each shape with indices: three.js gives the rock with none
  const parts = [knot, ramp, ...stairs, rock].map((part) => mergeVertices(part))
  return mergeGeometries(parts)
}

/** The particles at the start: a block of layers over the middle, its lowest layer `low` up. */
function block(count: number, low: number): Float32Array {
  const random = seeded(1)
  const side = Math.max(Math.ceil(Math.cbrt(count)), Math.ceil(Math.sqrt(count / 40)))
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

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  let hand: Hand | undefined
  const world = new World({
    device,
    ground: new Ground(),
    particles: { radius: RADIUS, friction: settings.friction },
  })
  /** What is drawn now: the same geometry the mesh was made from. */
  let drawn: BufferGeometry | undefined

  /** The scene: the level as one mesh, four walls around, and a block of particles over it. */
  const build = async () => {
    world.clear()
    drawn?.dispose()
    drawn = level()
    world.add(
      new Mesh({
        positions: drawn.attributes.position.array,
        indices: drawn.index?.array,
      }),
    )
    world.add(
      new Wall({ normal: [1, 0, 0], constant: HALF }),
      new Wall({ normal: [-1, 0, 0], constant: HALF }),
      new Wall({ normal: [0, 0, 1], constant: HALF }),
      new Wall({ normal: [0, 0, -1], constant: HALF }),
    )
    world.add(new Particles({ positions: block(settings.particles, 6) }))
    // Balls, capsules and crates in a ring over the knot: they meet the faces of the mesh, and a
    // crate its edges too, the rim of a stair under its bottom.
    const random = seeded(2)
    for (let k = 0; k < settings.bodies; k++) {
      const turn = (k / settings.bodies) * Math.PI * 2
      const far = 1 + random() * 5
      const shape: BodyShape =
        k % 3 === 0
          ? { capsule: [0.18 + random() * 0.1, 0.4 + random() * 0.5] }
          : k % 3 === 1
            ? { ball: 0.2 + random() * 0.2 }
            : { box: [0.4 + random() * 0.3, 0.3 + random() * 0.3, 0.4 + random() * 0.3] }
      world.add(
        new Body({
          shape,
          position: [Math.cos(turn) * far, 7 + random() * 4, Math.sin(turn) * far],
          turn: [random() - 0.5, random() - 0.5, random() - 0.5, 1],
          density: DENSITY,
        }),
      )
    }
    hand?.join(world)
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  const ball = makeHand(stage, 1.2)
  hand = ball
  stage.look([0, 2, 0], [12, 9, 14])
  stage.view.add(new HemisphereLight(0xffffff, 0x6f6a60, 3))
  const solid = new ThreeMesh(
    drawn,
    new MeshLambertMaterial({ color: 0xd8cdb8, flatShading: true }),
  )
  const lines = new ThreeMesh(
    drawn,
    new MeshBasicMaterial({ color: 0x6f6a60, wireframe: true, transparent: true, opacity: 0.3 }),
  )
  stage.view.add(solid, lines)
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  const redraw = drawParticles(stage, world, RADIUS)
  /** A new scene, and what draws it. */
  const again = oneAtATime(async () => {
    await build()
    if (drawn) {
      solid.geometry = drawn
      lines.geometry = drawn
    }
    redraw()
  }, showError)
  await again()

  const pane = new Pane({ title: 'Sand on a mesh', expanded: window.innerWidth >= 600 })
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
  // more segments, more triangles for the same knot: what the tree of the mesh is for
  pane
    .addBinding(settings, 'detail', { label: 'knot segments', min: 24, max: 4000, step: 24 })
    .on('change', (event) => {
      if (event.last) again()
    })
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.friction }))

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    ball.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
