// A trial: rigid crates that fall on a floor and on each other, each solved as one block on the
// GPU by AVBD (crates.wgsl), the first trial of decision 053. Drawn by three.js on the same device,
// straight from the buffer of the crates.
//
// ?scene=rain (crates dropped over a small floor, the default), stack (a tower: ?gap=0.01 is how
// far apart its crates start, in meters), pair (crates dropped one by one on a crate at rest) or
// grid (far apart, as in the first slice). ?count=200 sets how many crates, ?friction=0.5 the
// friction, ?push=3 a speed along x at the start, in m/s. ?substeps=3 and ?iterations=3 say how a
// step is cut, ?rehearse=20 how many steps the contacts rehearse before the start, ?pool=16 how
// many contacts are kept for each crate.
//
// ?check=180 runs that many steps at once and prints the crates as numbers, without drawing: how
// we test the page with no screen (&report=<address> also sends them there). With it, &trace=10
// follows the energy of the crates and the height of the last one every 10 steps, from step
// &from; &dump=<crate> adds the neighbours and the contacts of one crate, &links those of all;
// &profile times one more step on the GPU, launch by launch, and sums the time of each pass.
// &ball=x,z,radius,step puts the ball of the pointer there after that many steps.
//
// A mouse that hovers moves a ball over the floor, which pushes the crates and wakes those
// asleep (?sleep=45 steps of calm, 0 for never); dragging turns the camera.
//
// ?scene=wall is a wall of ?count bricks in ?rows=10 rows, ?walls=1 such walls one behind the
// other, and balls to shoot at them: a click or a tap sends one from the camera to the point under
// the pointer. The balls are SHOTS more bodies after the bricks, and the oldest is shot again
// when all are out: ?speed=60 m/s, ?size=0.7 m of radius, ?weight=50 kg. With ?check, &shoot=60 shoots
// it at the middle of the wall after that many steps (&volley=3: three, half a second apart).
//
// The demos made of crates alone are this page under other addresses: their <body> says which
// scene (data-scene), how many crates at the start and at most (data-count, data-max-count),
// the friction (data-friction) and, for a tower, how far apart its crates start (data-gap). The
// address wins over them. A small panel changes the same few things.

import { requestGPUDevice } from 'force-gpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { normalView, vec3 } from 'three/tsl'
import {
  Color,
  GridHelper,
  type InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { Pane } from 'tweakpane'
import { shade } from '../debug/particles.js'
import { showError } from '../debug/viewer.js'
import {
  BALL,
  BRICK,
  CONTACT_FLOATS,
  CRATE_FLOATS,
  cratesScene,
  GRAVITY,
  LINKS,
  makeCrates,
  NONE,
  ROLLING,
  SET_WORDS,
  SLOTS,
  SPACING,
  STEP,
  WALL_GAP,
} from './simulation.js'
import { crateMesh } from './view.js'

// Places in the list of contacts for each crate, on average: ?pool=16. A crate in a pile uses
// about ten, one alone on the floor four.
// A brick in a wall two bricks thick uses about eighteen: its page says so (data-pool).
const POOL = Number(
  new URLSearchParams(location.search).get('pool') ?? document.body.dataset.pool ?? 16,
)
// How many colors there are: ?colors=10. A crate that finds none free shares the last.
const COLORS = Math.max(2, Number(new URLSearchParams(location.search).get('colors') ?? 10))

const query = new URLSearchParams(location.search)
const page = document.body.dataset
// What the panel changes: how many crates, their friction, the gap of a tower, the ball's radius.
const settings = {
  count: Math.max(1, Number(query.get('count') ?? page.count ?? 100)),
  friction: Number(query.get('friction') ?? page.friction ?? 0.5),
  gap: Number(query.get('gap') ?? page.gap ?? 0.01),
  ball: 1, // meters
  every: 0.4, // seconds between two crates, where they are dropped one by one
  // how much a ball resists rolling: ?rolling=0.03, or data-rolling on the page
  rolling: Number(query.get('rolling') ?? page.rolling ?? ROLLING),
  // how many of the bodies are balls, from 0 to 1: ?balls=0.5, or data-balls on the page
  balls: Math.min(Math.max(Number(query.get('balls') ?? page.balls ?? 0) || 0, 0), 1),
  // of a wall: how many rows of bricks, and the ball shot at it
  rows: Math.max(1, Number(query.get('rows') ?? page.rows ?? 10)),
  walls: Math.max(1, Number(query.get('walls') ?? page.walls ?? 1)),
  speed: Number(query.get('speed') ?? 60), // m/s
  size: Number(query.get('size') ?? 0.7), // its radius, in meters
  weight: Number(query.get('weight') ?? 50), // kg: a brick is 97
}
const MOST = Math.max(settings.count, Number(page.maxCount) || 2000)
const check = Number(query.get('check') ?? 0)
const push = Number(query.get('push') ?? 0)
const rehearsals = Number(query.get('rehearse') ?? 20)
// Steps of calm after which a crate sleeps: ?sleep=45, or 0 for never.
const sleepAfter = Number(query.get('sleep') ?? 45)
const BALL_FOLLOW = 0.2 // the part of the way to the pointer the ball covers in a step
const BALL_SPEED = 8 // m/s, at most
const BALL_GROWTH = 4 // m/s: how fast the ball grows from nothing, and shrinks back
const sceneName = query.get('scene') ?? page.scene ?? 'rain'
const WALL = sceneName === 'wall'
const SHOTS = 24 // balls that can be in a scene of walls at once
/** How many bodies the simulation has: with walls, the bricks of each and the balls shot at them. */
const bodies = () => (WALL ? settings.count * settings.walls + SHOTS : settings.count)
// A trial: ?hand=body makes the ball under the pointer a body of the simulation, one that is
// kinematic, in place of a ball each pass knows about (see `moveKinematic` in simulation.ts).
const HAND_BODY = query.get('hand') === 'body'
// How a step is cut: ?substeps=3 small steps, each solving every crate ?iterations=3 times.
const SUBSTEPS = Math.max(1, Number(query.get('substeps') ?? 3))
const ITERATIONS = Math.max(1, Number(query.get('iterations') ?? 3))

/** The crates at the start: the scene the address asks for. */
const whole = () =>
  cratesScene(bodies(), {
    sceneName,
    rows: settings.rows,
    walls: settings.walls,
    shots: SHOTS,
    gap: settings.gap,
    push,
    seed: Number(query.get('seed') ?? 7),
    balls: settings.balls,
  })
// Crates dropped one by one (?scene=drop) all begin at the same place. Until its turn each waits
// out of sight, under the floor, as a crate that never moves (a mass of 0), 3 m from the next.
const ONE_BY_ONE = sceneName === 'drop' && check === 0
const scene = () => {
  const data = whole()
  if (!ONE_BY_ONE) return data
  for (let i = 0; i < settings.count; i++) {
    const at = i * CRATE_FLOATS
    data.set([(i % 32) * 3, -20, Math.floor(i / 32) * 3, 0], at)
    data.fill(0, at + 8, at + 16) // no speed and no spin
  }
  return data
}

async function start(): Promise<void> {
  // With ?profile the device must be able to time its passes: a feature to ask for by name.
  let device: GPUDevice
  if (query.has('profile')) {
    const adapter = await navigator.gpu.requestAdapter()
    if (!adapter?.features.has('timestamp-query'))
      throw new Error('this GPU cannot time its passes')
    device = await adapter.requestDevice({ requiredFeatures: ['timestamp-query'] })
  } else {
    device = await requestGPUDevice()
  }
  /** The crates, as many as the panel says now. */
  const make = () =>
    makeCrates(device, {
      count: bodies(),
      scene,
      friction: settings.friction,
      rolling: settings.rolling,
      sleepAfter,
      rehearsals,
      pool: POOL,
      colors: COLORS,
      substeps: SUBSTEPS,
      iterations: ITERATIONS,
      hand: HAND_BODY,
    })
  let sim = await make()
  const { crates, run, setBall, names } = sim

  // For a test with no screen: &ball=x,z,radius,step puts a ball there after that many steps.
  if (check > 0 && query.has('ball')) {
    const [x, z, radius, after] = (query.get('ball') ?? '').split(',').map(Number)
    for (let done = 0; done < after; done += 60) run(Math.min(60, after - done))
    setBall(x, 0, z, radius)
  }
  // And &sweep=x0,z0,x1,z1,radius,after,during moves the hand along a line, a step at a time: it
  // waits that many steps, then goes from the first point to the second during so many.
  if (check > 0 && query.has('sweep')) {
    const [x0, z0, x1, z1, radius, after, during] = (query.get('sweep') ?? '')
      .split(',')
      .map(Number)
    for (let done = 0; done < after; done += 60) run(Math.min(60, after - done))
    for (let k = 0; k <= during; k++) {
      const x = x0 + ((x1 - x0) * k) / during
      const z = z0 + ((z1 - z0) * k) / during
      if (HAND_BODY) sim.moveKinematic(x, 0, z, radius)
      else setBall(x, 0, z, radius)
      run(1)
    }
  }
  /**
   * Shoots a ball from a point toward another, the one shot longest ago: it leaves at the speed of the panel,
   * a little upward, by as much as it will fall on the way, so that it lands where it was aimed.
   */
  const shoot = (from: Vector3, toward: Vector3) => {
    const way = toward.clone().sub(from)
    const far = way.length()
    if (far < 1e-3) return
    const velocity = way.multiplyScalar(settings.speed / far)
    velocity.y += (GRAVITY * far) / settings.speed / 2
    const one = new Float32Array(CRATE_FLOATS)
    one.set([from.x, from.y, from.z, settings.weight, 0, 0, 0, 1], 0)
    one.set([velocity.x, velocity.y, velocity.z, velocity.y], 8)
    one.set([settings.size, settings.size, settings.size, 0, BALL], 16)
    device.queue.writeBuffer(sim.crates, (sim.count - SHOTS + shot) * CRATE_FLOATS * 4, one)
    shot = (shot + 1) % SHOTS
  }
  let shot = 0 // which ball is shot next
  /** The middle of the first wall: its bricks are `rows` rows, as many in each. */
  const middle = () => new Vector3(0, (settings.rows * BRICK[1]) / 2, 0)
  if (check > 0 && WALL && query.has('shoot')) {
    const after = Number(query.get('shoot'))
    for (let done = 0; done < after; done += 60) run(Math.min(60, after - done))
    // &volley=3 shoots that many, half a second apart, each a meter to the side of the last.
    const volley = Number(query.get('volley') ?? 1)
    for (let k = 0; k < volley; k++) {
      const aside = new Vector3(k - (volley - 1) / 2, 0, 0)
      shoot(new Vector3(0, middle().y, 10).add(aside), middle().add(aside))
      if (k < volley - 1) run(30)
    }
  }
  if (check > 0) {
    await printCrates(device, crates, run, names.length, sim.inside)
    return
  }

  const renderer = new WebGPURenderer({ device, antialias: true })
  await renderer.init()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  document.body.append(renderer.domElement)

  // A hand on the pile: a ball under the pointer, its center on the floor, that pushes the crates
  // it meets and wakes those asleep. A mouse pushes while it hovers with no button down, since
  // dragging turns the camera. The ball does not jump to the pointer: at each step it covers a
  // part of the way, and it grows from nothing, so that it pushes crates and does not throw them.
  const ball = { x: 0, z: 0, radius: 0 }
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
  renderer.domElement.addEventListener('pointerdown', () => {
    pointing = false
  })
  renderer.domElement.addEventListener('pointerleave', () => {
    pointing = false
  })
  const raycaster = new Raycaster()
  const floor = new Plane(new Vector3(0, 1, 0), 0)
  const hit = new Vector3()
  const ballLook = new MeshBasicNodeMaterial()
  ballLook.colorNode = vec3(0.95, 0.76, 0).mul(shade(normalView).diffuse)
  const ballMesh = new Mesh(
    new SphereGeometry(1, 48, 12, 0, 2 * Math.PI, 0, Math.PI / 2), // its upper half
    ballLook,
  )
  /** Moves the ball through the steps of a frame, and tells the simulation where it is. */
  const moveBall = (steps: number) => {
    raycaster.setFromCamera(aim, camera)
    const on = pointing && !WALL && raycaster.ray.intersectPlane(floor, hit) !== null
    if (on && ball.radius === 0) {
      ball.x = hit.x
      ball.z = hit.z
    }
    for (let k = 0; k < steps; k++) {
      if (on) {
        const far = Math.hypot(hit.x - ball.x, hit.z - ball.z)
        const move = far > 0 ? Math.min(BALL_FOLLOW, (BALL_SPEED * STEP) / far) : 0
        ball.x += (hit.x - ball.x) * move
        ball.z += (hit.z - ball.z) * move
      }
      const change = (on ? settings.ball : 0) - ball.radius
      ball.radius += Math.min(Math.max(change, -BALL_GROWTH * STEP), BALL_GROWTH * STEP)
    }
    if (HAND_BODY) sim.moveKinematic(ball.x, 0, ball.z, ball.radius)
    else sim.setBall(ball.x, 0, ball.z, ball.radius)
    ballMesh.visible = ball.radius > 0
    ballMesh.scale.setScalar(Math.max(ball.radius, 0.001))
    ballMesh.position.set(ball.x, 0, ball.z)
  }

  const view = new Scene()
  view.background = new Color(0xd8d8d8)
  view.add(new GridHelper(40, 40, 0x888888, 0xb0b0b0)) // cells of 1 m
  let mesh = crateMesh(renderer, crates, sim.count)
  view.add(mesh)
  view.add(ballMesh)

  const camera = new PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 400)
  const orbit = new OrbitControls(camera, renderer.domElement)
  orbit.enableDamping = true
  /** Puts the camera where the whole scene is in view: a tower is tall, a pile is wide. */
  const frame = () => {
    if (WALL) {
      const tall = settings.rows * BRICK[1]
      const wide = (Math.ceil(settings.count / settings.rows) * (BRICK[0] + BRICK[2])) / 3
      const deep = (settings.walls - 1) * WALL_GAP
      const far = Math.max(wide, tall * 1.5, deep)
      orbit.target.set(0, tall / 2, -deep / 2)
      camera.position.set(-far * 0.4 - deep * 0.2, tall * 1.3 + 2 + deep * 0.4, far * 0.75 + 4)
    } else if (sceneName === 'stack') {
      const tall = settings.count * (0.5 + settings.gap)
      orbit.target.set(0, tall / 2, 0)
      camera.position.set(tall * 0.5 + 3, tall * 0.6 + 1, tall * 0.9 + 4)
    } else if (sceneName === 'roll') {
      orbit.target.set(-1, 1.5, 0)
      camera.position.set(3, 6, 11)
    } else if (sceneName === 'drop' || sceneName === 'pair') {
      orbit.target.set(0, 1.5, 0)
      camera.position.set(5, 4.5, 8)
    } else {
      const wide = Math.ceil(Math.sqrt(settings.count)) * (sceneName === 'grid' ? SPACING : 0.7)
      orbit.target.set(0, 1, 0)
      camera.position.set(wide * 0.6, wide * 0.5 + 2, wide * 0.9 + 3)
    }
  }
  frame()
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  // A wall is shot at: a click or a tap, with no drag in between, sends the ball from just in
  // front of the camera to what is under the pointer, on the plane of the wall or on the floor.
  const muzzle = () => camera.getWorldDirection(new Vector3()).add(camera.position)
  if (WALL) {
    const wallPlane = new Plane(new Vector3(0, 0, 1), 0)
    const down = new Vector2()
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
  }

  // The panel: the few things worth changing by hand. More crates or fewer is a new simulation,
  // made when the slider is let go; the old one gives its buffers back once the new one is drawn.
  let making = false
  let rowsNow = settings.rows // the rows of the wall that is there now
  const remake = async () => {
    if (making) return
    making = true
    try {
      const rowsNext = settings.rows
      const next = await make()
      rowsNow = rowsNext
      const old = sim
      view.remove(mesh)
      for (const part of mesh.children as InstancedMesh[]) part.geometry.dispose()
      sim = next
      released = 0
      mesh = crateMesh(renderer, sim.crates, sim.count)
      view.add(mesh)
      frame()
      await device.queue.onSubmittedWorkDone()
      old.destroy()
    } finally {
      making = false
    }
    if (sim.count !== bodies() || rowsNow !== settings.rows) await remake() // the slider moved again meanwhile
  }
  const pane = new Pane({ title: 'Crates', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'count', {
      label: WALL ? 'bricks' : 'crates',
      min: 1,
      max: MOST,
      step: 1,
    })
    .on('change', (event) => {
      if (event.last) remake().catch(showError)
    })
  if (WALL)
    pane
      .addBinding(settings, 'rows', { label: 'rows', min: 1, max: 60, step: 1 })
      .on('change', (event) => {
        if (event.last) remake().catch(showError)
      })
  if (WALL)
    pane
      .addBinding(settings, 'walls', { label: 'walls', min: 1, max: 12, step: 1 })
      .on('change', (event) => {
        if (event.last) remake().catch(showError)
      })
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => sim.setFriction(settings.friction))
  if (sceneName !== 'stack' && !WALL)
    pane
      .addBinding(settings, 'rolling', { label: 'rolling', min: 0, max: 0.2, step: 0.005 })
      .on('change', () => sim.setRolling(settings.rolling))
  if (sceneName !== 'stack' && !WALL)
    pane
      .addBinding(settings, 'balls', { label: 'balls', min: 0, max: 1, step: 0.1 })
      .on('change', (event) => {
        if (event.last) remake().catch(showError)
      })
  if (sceneName === 'stack')
    pane
      .addBinding(settings, 'gap', { label: 'gap (m)', min: 0, max: 0.05, step: 0.005 })
      .on('change', (event) => {
        if (event.last) sim.restart()
      })
  if (ONE_BY_ONE)
    pane.addBinding(settings, 'every', { label: 'one every (s)', min: 0.1, max: 2, step: 0.1 })
  if (WALL) {
    // The ball to shoot: the next shot takes what the panel says then.
    pane.addBinding(settings, 'speed', { label: 'speed (m/s)', min: 5, max: 120, step: 1 })
    pane.addBinding(settings, 'size', { label: 'radius (m)', min: 0.15, max: 2, step: 0.05 })
    pane.addBinding(settings, 'weight', { label: 'weight (kg)', min: 1, max: 1000, step: 1 })
    pane.addButton({ title: 'shoot' }).on('click', () => shoot(muzzle(), middle()))
  } else {
    pane.addBinding(settings, 'ball', { label: 'ball (m)', min: 0.3, max: 2, step: 0.1 })
  }
  pane.addButton({ title: 'restart' }).on('click', () => {
    sim.restart()
    released = 0
    sinceLast = 0
  })
  // One by one: when its turn comes a crate is written where it is dropped from, with its mass,
  // already falling at 1 m/s, so that it does not count as a crate at rest.
  let released = 0
  let sinceLast = Number.POSITIVE_INFINITY // seconds since the last crate was let go
  let drops = whole()
  const letGo = (steps: number) => {
    if (!ONE_BY_ONE) return
    if (drops.length !== sim.count * CRATE_FLOATS) drops = whole()
    sinceLast += steps * STEP
    if (released >= sim.count || sinceLast < settings.every) return
    const one = drops.slice(released * CRATE_FLOATS, (released + 1) * CRATE_FLOATS)
    one[9] = -1
    device.queue.writeBuffer(sim.crates, released * CRATE_FLOATS * 4, one)
    released++
    sinceLast = 0
  }

  // The time of each frame is spent in whole steps; what is left waits for the next frame.
  let last: number | undefined
  let waiting = 0
  renderer.setAnimationLoop((now) => {
    waiting = Math.min(waiting + (last === undefined ? 0 : (now - last) / 1000), 4 * STEP)
    last = now
    const steps = Math.floor(waiting / STEP + 1e-9)
    waiting -= steps * STEP
    if (steps > 0 && !making) {
      moveBall(steps)
      letGo(steps)
      sim.run(steps)
    }
    orbit.update()
    renderer.render(view, camera)
  })
}

/** Runs `check` steps and prints what the crates are after them, for a test with no screen. */
async function printCrates(
  device: GPUDevice,
  crates: GPUBuffer,
  run: (steps: number, timed?: { clocks: GPUQuerySet; names: string[] }) => void,
  kinds: number,
  inside: () => Record<string, GPUBuffer>,
): Promise<void> {
  const count = bodies()
  // What was sent before, such as the rehearsal, is done before the clock starts.
  await device.queue.onSubmittedWorkDone()
  const started = performance.now()
  const copy = device.createBuffer({
    size: crates.size,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  const read = async () => {
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(crates, 0, copy, 0, crates.size)
    device.queue.submit([encoder.finish()])
    await copy.mapAsync(GPUMapMode.READ)
  }
  // With ?trace=10, every 10 steps: the crate that gained the most energy since the last time, as
  // a height: its own plus speed² / 2g. Friction and impacts only take energy away, so more than
  // a little above 0 is energy the solver made up (or a push from a crate that had it).
  const every = Number(query.get('trace') ?? 0)
  const trace: number[][] = []
  const reach = (now: Float32Array, i: number) => {
    const at = i * CRATE_FLOATS
    const speed2 = now[at + 8] ** 2 + now[at + 9] ** 2 + now[at + 10] ** 2
    return now[at + 1] + speed2 / (2 * GRAVITY)
  }
  let before = scene()
  for (let done = 0; done < check; ) {
    const steps = Math.min(every || 60, check - done)
    run(steps)
    done += steps
    if (every && done >= Number(query.get('from') ?? 0)) {
      await read()
      const now = new Float32Array(copy.getMappedRange())
      let most = -Infinity
      let who = 0
      for (let i = 0; i < count; i++) {
        const gained = reach(now, i) - reach(before, i)
        if (!(gained <= most)) {
          most = gained
          who = i
        }
      }
      // And how high the last crate is: the top of a tower.
      trace.push([
        done,
        who,
        Math.round(most * 100) / 100,
        Math.round(now[(count - 1) * CRATE_FLOATS + 1] * 1000) / 1000,
      ])
      before = now.slice()
      copy.unmap()
    }
  }
  await read()
  const data = new Float32Array(copy.getMappedRange())
  const rows = []
  for (let i = 0; i < count; i++) {
    const c = Array.from(data.subarray(i * CRATE_FLOATS, (i + 1) * CRATE_FLOATS))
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
  // The buffers of the contacts, as they are now.
  const fetched: Record<string, ArrayBuffer> = {}
  for (const [name, buffer] of Object.entries(inside())) {
    if (name !== 'used' && !query.has('dump')) continue
    const mirror = device.createBuffer({
      size: buffer.size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(buffer, 0, mirror, 0, buffer.size)
    device.queue.submit([encoder.finish()])
    await mirror.mapAsync(GPUMapMode.READ)
    fetched[name] = mirror.getMappedRange().slice(0)
  }
  // How many places of the list of contacts the last step took, of how many there are.
  const taken = [new Uint32Array(fetched.used)[0], count * POOL]
  // With ?dump=<crate>: its neighbours and every contact it is part of, as the buffers hold them.
  const dump: Record<string, unknown> = {}
  if (query.has('dump')) {
    const who = Number(query.get('dump'))
    const links = new Uint32Array(fetched.links)
    const setFloats = new Float32Array(fetched.sets)
    const setWords = new Uint32Array(fetched.sets)
    const contacts = new Float32Array(fetched.contacts)
    const keys = new Uint32Array(fetched.contacts)
    const found = []
    for (let i = 0; i < count; i++)
      for (let slot = 0; slot < SLOTS; slot++) {
        const other = slot === LINKS ? -1 : links[i * LINKS + slot]
        if (other === NONE || (slot < LINKS && other < i)) continue
        if (i !== who && other !== who) continue
        const set = (i * SLOTS + slot) * SET_WORDS
        const points = []
        for (let k = 0; k < setWords[set + 3]; k++) {
          const at = (setWords[set + 4] + k) * CONTACT_FLOATS
          const c = Array.from(contacts.subarray(at, at + CONTACT_FLOATS))
          points.push({
            k: keys[at + 3] & 0x7fffffff,
            stuck: keys[at + 3] >>> 31,
            localA: c.slice(0, 3),
            localB: c.slice(4, 7),
            stiffness: c.slice(8, 11),
            force: c.slice(12, 15),
            goal: [c[7], c[11], c[15]],
          })
        }
        found.push({ a: i, b: other, normal: Array.from(setFloats.subarray(set, set + 3)), points })
      }
    dump.links = Array.from(links.subarray(who * LINKS, who * LINKS + LINKS))
    dump.sets = found
    // How many crates have no room for one more neighbour: those may be missing some.
    let full = 0
    for (let i = 0; i < count; i++) {
      if (!links.subarray(i * LINKS, (i + 1) * LINKS).includes(NONE)) full++
    }
    dump.full = full
    if (query.has('links')) dump.allLinks = Array.from(links.subarray(0, count * LINKS))
    dump.crate = rows[who]
  }
  // With ?profile: one more step, each of its launches timed by the GPU, and the time of each
  // kind of pass summed, in milliseconds.
  const profile: Record<string, number> = {}
  if (query.has('profile')) {
    const most = 4096 // as many clocks as a set can hold: 2048 launches
    const clocks = device.createQuerySet({ type: 'timestamp', count: most })
    const timed = { clocks, names: [] as string[] }
    run(1, timed)
    const used = timed.names.length * 2
    if (used > most) throw new Error(`a step has ${used / 2} launches, too many to time`)
    const resolved = device.createBuffer({
      size: used * 8,
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
    })
    const mirror = device.createBuffer({
      size: used * 8,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = device.createCommandEncoder()
    encoder.resolveQuerySet(clocks, 0, used, resolved, 0)
    encoder.copyBufferToBuffer(resolved, 0, mirror, 0, used * 8)
    device.queue.submit([encoder.finish()])
    await mirror.mapAsync(GPUMapMode.READ)
    const times = new BigUint64Array(mirror.getMappedRange()) // nanoseconds
    timed.names.forEach((name, k) => {
      profile[name] = (profile[name] ?? 0) + Number(times[k * 2 + 1] - times[k * 2]) / 1e6
    })
    profile.launches = timed.names.length
    profile.kinds = kinds
  }
  const output = document.createElement('pre')
  output.id = 'check'
  output.textContent = JSON.stringify({
    steps: check,
    ms: performance.now() - started,
    trace,
    taken,
    profile,
    dump,
    rows,
  })
  document.body.append(output)
  // A browser with no screen cannot be read from outside: with ?report=<address> it sends the text.
  const report = query.get('report')
  if (report) await fetch(report, { method: 'POST', body: output.textContent })
}

start().catch((error) => {
  showError(error)
  const report = query.get('report')
  if (report) fetch(report, { method: 'POST', body: `FAILED: ${error}` })
})
