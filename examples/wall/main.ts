// Walls of bricks, one behind the other, and balls to shoot at them: a click or a tap sends one
// from the camera to the point under the pointer.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, adds the bricks to it, prepares the balls, starts it and calls `update` at
// every frame. A ball is a prepared body that enters when it is shot. What is not physics (the
// three.js scene, the test with no screen) is in ../kit.
//
// For the test with no screen: with ?check, &shoot=60 shoots a ball at the middle of the first
// wall after that many steps.

import { Body, type BodyOptions, Ground, requestGPUDevice, World } from 'force-gpu'
import { Plane, Raycaster, Vector2, Vector3 } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'

const MOST = 1200 // bricks in a wall, at most
const MOST_WALLS = 12
const SHOTS = 24 // balls that can be in the scene at once: then the oldest is shot again
const GRAVITY = 9.81 // m/s²
/** A brick: how long, how tall and how deep, in meters. */
const BRICK = [0.6, 0.3, 0.3] as const
const DENSITY = 1800 // kg/m³: fired clay
const GAP = 5 // meters between a wall and the next
const settings = {
  count: 600, // bricks in each wall
  rows: 15,
  walls: 2,
  friction: 0.5,
  speed: 60, // of a ball, in m/s
  size: 0.7, // its radius, in meters
  weight: 50, // kg: a brick is 97
}

/**
 * A row of a wall two bricks thick, `groups` groups long: for each brick where it is along the
 * wall, where across it, and whether it lies across. A group is two bricks along the wall, side
 * by side, and one across, which ties the two sides together. The second row begins half a brick
 * later than the first and the third a whole brick later, and what would stick out at the end
 * goes to the beginning: so the ends of the wall are even, and no joint is over another for more
 * than two rows.
 */
function brickRow(groups: number, shift: number): [number, number, boolean][] {
  let pieces: string[] = Array.from({ length: groups }, () => ['pair', 'one']).flat()
  if (shift === 1) pieces = ['one', ...pieces.slice(0, -1)]
  if (shift === 2) pieces = ['pair', ...pieces.slice(0, -2), 'one']
  const row: [number, number, boolean][] = []
  const side = BRICK[2] / 2 + 0.002
  let at = (-groups * (BRICK[0] + BRICK[2])) / 2
  for (const piece of pieces) {
    const long = piece === 'pair' ? BRICK[0] : BRICK[2]
    const x = (at + long / 2) * 1.006 // a little room between a brick and the next
    if (piece === 'pair') row.push([x, side, false], [x, -side, false])
    else row.push([x, 0, true])
    at += long
  }
  return row
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({
    device,
    ground: new Ground(), // a flat floor at y = 0: a world has none unless it is given
    friction: settings.friction,
    contactsPerBody: 32,
  })
  let shots: Body[] = [] // the balls, prepared at the start, that enter when they are shot
  let fired = 0 // how many are out
  let next = 0 // which is shot again, once all are out

  /** The scene: the walls, laid as a mason does, each row half a brick aside from the one below. */
  const build = async () => {
    world.clear()
    fired = 0
    next = 0
    const perRow = Math.ceil(settings.count / settings.rows / 3) * 3 // whole groups of three
    for (let i = 0; i < settings.count * settings.walls; i++) {
      const k = i % settings.count
      const row = Math.floor(k / perRow)
      const [x, z, across] = brickRow(perRow / 3, row % 3)[k % perRow]
      world.add(
        new Body({
          shape: { box: BRICK },
          position: [x, BRICK[1] / 2 + row * BRICK[1], z - Math.floor(i / settings.count) * GAP],
          // a brick across the wall: a quarter of a turn around the vertical
          turn: across ? [0, Math.SQRT1_2, 0, Math.SQRT1_2] : [0, 0, 0, 1],
          density: DENSITY,
        }),
      )
    }
    shots = Array.from(
      { length: SHOTS },
      () => new Body({ shape: { ball: settings.size }, mass: settings.weight }),
    )
    world.prepare(...shots)
    await world.init()
    world.rehearse()
  }
  /**
   * Shoots a ball from a point toward another: it leaves at the speed of the panel, a little
   * upward, by as much as it will fall on the way, so that it lands where it was aimed.
   */
  const shoot = (from: Vector3, toward: Vector3) => {
    const way = toward.clone().sub(from)
    const far = way.length()
    if (far < 1e-3) return
    const velocity = way.multiplyScalar(settings.speed / far)
    velocity.y += (GRAVITY * far) / settings.speed / 2
    const ball: BodyOptions = {
      shape: { ball: settings.size },
      mass: settings.weight,
      position: [from.x, from.y, from.z],
      velocity: [velocity.x, velocity.y, velocity.z],
    }
    // A ball that enters until all are out; then the one shot longest ago, made again.
    if (fired < shots.length) {
      shots[fired].reset(ball)
      world.add(shots[fired])
      fired++
    } else {
      shots[next].reset(ball)
      next = (next + 1) % SHOTS
    }
  }
  /** The middle of the first wall. */
  const middle = () => new Vector3(0, (settings.rows * BRICK[1]) / 2, 0)

  await build()
  const shootAfter = Number(new URLSearchParams(location.search).get('shoot') ?? -1)
  let stepped = 0
  const checking = await checked(world, () => {
    if (stepped++ === shootAfter) shoot(new Vector3(0, middle().y, 10), middle())
  })
  if (checking) return

  const stage = await makeStage(device)
  const bodies = bodiesView(stage.renderer, world)
  stage.view.add(bodies.group)
  /** The camera where the walls are in view. */
  const frame = () => {
    const tall = settings.rows * BRICK[1]
    const wide = (Math.ceil(settings.count / settings.rows) * (BRICK[0] + BRICK[2])) / 3
    const deep = (settings.walls - 1) * GAP
    const far = Math.max(wide, tall * 1.5, deep)
    stage.look(
      [0, tall / 2, -deep / 2],
      [-far * 0.4 - deep * 0.2, tall * 1.3 + 2 + deep * 0.4, far * 0.75 + 4],
    )
  }
  frame()

  // A click or a tap, with no drag in between, sends a ball from just in front of the camera to
  // what is under the pointer, on the plane of the first wall or on the floor.
  const { camera, renderer } = stage
  const muzzle = () => camera.getWorldDirection(new Vector3()).add(camera.position)
  const raycaster = new Raycaster()
  const wallPlane = new Plane(new Vector3(0, 0, 1), 0)
  const floor = new Plane(new Vector3(0, 1, 0), 0)
  const down = new Vector2()
  const aim = new Vector2()
  const target = new Vector3()
  renderer.domElement.addEventListener('pointerdown', (event) => {
    down.set(event.clientX, event.clientY)
  })
  renderer.domElement.addEventListener('pointerup', (event) => {
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return // a drag
    aim.set(
      (event.clientX / window.innerWidth) * 2 - 1,
      -(event.clientY / window.innerHeight) * 2 + 1,
    )
    raycaster.setFromCamera(aim, camera)
    const onWall = raycaster.ray.intersectPlane(wallPlane, target)
    if (!onWall || target.y < 0) {
      if (!raycaster.ray.intersectPlane(floor, target)) raycaster.ray.at(20, target)
    }
    shoot(muzzle(), target)
  })

  const restart = oneAtATime(build, showError)
  const pane = new Pane({ title: 'Walls of bricks', expanded: window.innerWidth >= 600 })
  const again = (event: { last?: boolean }) => {
    if (!event.last) return
    restart()
    frame()
  }
  pane
    .addBinding(settings, 'count', { label: 'bricks', min: 1, max: MOST, step: 1 })
    .on('change', again)
  pane.addBinding(settings, 'rows', { label: 'rows', min: 1, max: 60, step: 1 }).on('change', again)
  pane
    .addBinding(settings, 'walls', { label: 'walls', min: 1, max: MOST_WALLS, step: 1 })
    .on('change', again)
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.set({ friction: settings.friction }))
  // The ball to shoot: the next shot takes what the panel says then.
  pane.addBinding(settings, 'speed', { label: 'speed (m/s)', min: 5, max: 120, step: 1 })
  pane.addBinding(settings, 'size', { label: 'radius (m)', min: 0.15, max: 2, step: 0.05 })
  pane.addBinding(settings, 'weight', { label: 'weight (kg)', min: 1, max: 1000, step: 1 })
  pane.addButton({ title: 'shoot' }).on('click', () => shoot(muzzle(), middle()))
  pane.addButton({ title: 'restart' }).on('click', restart)

  stage.start((seconds) => {
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
