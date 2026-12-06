// The first page made with the engine's own world of rigid bodies, `BodyWorld`: everything the
// physics needs comes from the package, as someone who installs force-gpu would write it. Bodies
// of the three kinds (decision 069): a slab that is fixed, crates and balls that are dynamic, and
// a ball under the pointer that is kinematic. Drawn by three.js on the same device, straight from
// the world's buffer (decision 012).
//
// For a test with no screen: ?check=300 runs that many steps and prints the bodies as numbers
// (&report=<address> also sends them there; &sweep moves the hand across the slab first).

import { BodyWorld, requestGPUDevice } from 'force-gpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  Color,
  GridHelper,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { crateMesh } from '../crates/view.js'
import { showError } from '../debug/viewer.js'

const query = new URLSearchParams(location.search)
const COUNT = Math.max(1, Number(query.get('count') ?? 200))
const HAND_RADIUS = 0.6 // meters
const HAND_SPEED = 8 // m/s, at most: a kinematic body gives way to nothing, so a fast one throws
const AWAY = [0, -50, 0] as const // where the hand waits until the pointer is over the floor

async function start() {
  const device = await requestGPUDevice()
  // Room for the slab, the crates and balls, and the hand.
  const world = await BodyWorld.create({ device, capacity: COUNT + 2 })

  // Crates and balls of a light wood, dropped over it in layers: one body in three is a ball.
  const side = 5
  for (let i = 0; i < COUNT; i++) {
    const size = 0.3 + ((i * 7) % 5) * 0.06
    world.bodies.add({
      shape: i % 3 === 0 ? { ball: size / 2 } : { box: [size, size * 0.8, size * 1.2] },
      position: [
        ((i % side) - (side - 1) / 2) * 0.8,
        2.5 + Math.floor(i / (side * side)) * 0.8,
        ((Math.floor(i / side) % side) - (side - 1) / 2) * 0.8,
      ],
      turn: [Math.sin(i), Math.cos(i * 2), Math.sin(i * 3), 1],
      density: 400,
    })
  }
  // A slab that never moves, 10° from level. Added after the crates, and not before, for a limit
  // of the engine today: a contact belongs to the body with the lower row of the two, which has
  // room for 20 neighbours. As row 0 the slab would hold 20 bodies, and the others fall through.
  const tilt = (10 * Math.PI) / 180 / 2
  world.bodies.add({
    type: 'fixed',
    shape: { box: [5, 0.2, 5] },
    position: [0, 1, 0],
    turn: [0, 0, Math.sin(tilt), Math.cos(tilt)],
  })
  // The hand: a ball that goes where the pointer says, and that nothing stops.
  const hand = world.bodies.add({
    type: 'kinematic',
    shape: { ball: HAND_RADIUS },
    position: AWAY,
  })

  const check = Number(query.get('check') ?? 0)
  if (check > 0) {
    // With &sweep the hand first crosses the slab, from one side to the other in two seconds.
    if (query.has('sweep')) {
      world.run(300)
      hand.place([-4, 1.6, 0])
      for (let k = 1; k <= 120; k++) {
        hand.moveTo([-4 + (8 * k) / 120, 1.6, 0])
        world.run(1)
      }
    }
    return printBodies(world, check)
  }

  const renderer = new WebGPURenderer({ device, antialias: true })
  await renderer.init()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  document.body.append(renderer.domElement)

  const view = new Scene()
  view.background = new Color(0xd8d8d8)
  view.add(new GridHelper(40, 40, 0x888888, 0xb0b0b0)) // cells of 1 m
  view.add(crateMesh(renderer, world.buffer, world.bodies.capacity))
  const camera = new PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 400)
  camera.position.set(7, 6, 9)
  const orbit = new OrbitControls(camera, renderer.domElement)
  orbit.target.set(0, 1, 0)
  orbit.enableDamping = true
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  // A mouse that hovers, with no button down, moves the hand over the floor: dragging turns the
  // camera.
  const aim = new Vector2()
  let pointing = false
  const point = (event: PointerEvent) => {
    aim.set(
      (event.clientX / window.innerWidth) * 2 - 1,
      -(event.clientY / window.innerHeight) * 2 + 1,
    )
    pointing = event.pointerType === 'mouse' && event.buttons === 0
  }
  renderer.domElement.addEventListener('pointermove', point)
  renderer.domElement.addEventListener('pointerup', point)
  for (const name of ['pointerdown', 'pointerleave']) {
    renderer.domElement.addEventListener(name, () => {
      pointing = false
    })
  }
  const raycaster = new Raycaster()
  const floor = new Plane(new Vector3(0, 1, 0), 0)
  const hit = new Vector3()
  let at: Vector3 | undefined // where the hand is, when it is over the floor
  /** Sends the hand toward the pointer, no faster than HAND_SPEED, for a frame of `seconds`. */
  const moveHand = (seconds: number) => {
    raycaster.setFromCamera(aim, camera)
    if (!pointing || raycaster.ray.intersectPlane(floor, hit) === null) {
      if (at) hand.place(AWAY)
      at = undefined
      return
    }
    hit.y = HAND_RADIUS / 2
    if (!at) {
      // Coming from nowhere it does not travel: it is put under the pointer.
      at = hit.clone()
      hand.place([at.x, at.y, at.z])
      return
    }
    const way = hit.clone().sub(at)
    at.add(way.clampLength(0, HAND_SPEED * seconds))
    hand.moveTo([at.x, at.y, at.z])
  }

  let last: number | undefined
  renderer.setAnimationLoop((now) => {
    const frame = last === undefined ? 0 : Math.min((now - last) / 1000, 0.1)
    last = now
    // The hand is told where to be, then the world spends the time of the frame in whole steps:
    // what it was told is written on the GPU before them.
    moveHand(frame)
    world.update(frame)
    orbit.update()
    renderer.render(view, camera)
  })
}

/** Runs `steps` steps and prints what the bodies are after them, for a test with no screen. */
async function printBodies(world: BodyWorld, steps: number): Promise<void> {
  for (let done = 0; done < steps; done += 60) world.run(Math.min(60, steps - done))
  const size = world.bodies.count * 96
  const copy = world.device.createBuffer({
    size,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  const encoder = world.device.createCommandEncoder()
  encoder.copyBufferToBuffer(world.buffer, 0, copy, 0, size)
  world.device.queue.submit([encoder.finish()])
  await copy.mapAsync(GPUMapMode.READ)
  const data = new Float32Array(copy.getMappedRange())
  const rows = []
  for (let i = 0; i < world.bodies.count; i++) {
    const c = Array.from(data.subarray(i * 24, (i + 1) * 24))
    rows.push({
      position: c.slice(0, 3),
      mass: c[3],
      turn: c.slice(4, 8),
      velocity: c.slice(8, 11),
      spin: c.slice(12, 15),
      half: c.slice(16, 19),
      asleep: c[19],
      shape: c[20],
    })
  }
  const output = document.createElement('pre')
  output.id = 'check'
  output.textContent = JSON.stringify({ steps, trace: [], taken: [0, 0], rows })
  document.body.append(output)
  const report = query.get('report')
  if (report) await fetch(report, { method: 'POST', body: output.textContent })
}

start().catch(showError)
