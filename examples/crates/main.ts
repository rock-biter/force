// Rigid crates that fall on a floor and on each other, each solved as one block on the GPU by
// AVBD (decision 053). The physics is the engine's `World`, used as someone who installs force-gpu
// would (decision 077): the page adds bodies, commands them and calls `update`. Drawn by three.js
// on the same device, straight from the buffer of the bodies.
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
// &from. &ball=x,z,radius,step puts the ball of the pointer there after that many steps.
//
// A mouse that hovers moves a ball over the floor, which pushes the crates and wakes those
// asleep (?sleep=45 steps of calm, 0 for never); dragging turns the camera.
//
// ?scene=wall is a wall of ?count bricks in ?rows=10 rows, ?walls=1 such walls one behind the
// other, and balls to shoot at them: a click or a tap sends one from the camera to the point under
// the pointer. The balls are up to SHOTS more bodies, added when shot, and the oldest is shot
// again when all are out: ?speed=60 m/s, ?size=0.7 m of radius, ?weight=50 kg. With ?check, &shoot=60 shoots
// it at the middle of the wall after that many steps (&volley=3: three, half a second apart).
//
// The demos made of crates alone are this page under other addresses: their <body> says which
// scene (data-scene), how many crates at the start and at most (data-count, data-max-count),
// the friction (data-friction) and, for a tower, how far apart its crates start (data-gap). The
// address wins over them. A small panel changes the same few things.

import { BODY_FLOATS, Body, type BodyOptions, Ground, requestGPUDevice, World } from 'force-gpu'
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
import { crateMesh } from '../kit/bodies-view.js'
import { BRICK, GRAVITY, ROLLING, SPACING, STEP, sceneBodies, WALL_GAP } from './simulation.js'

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
/** How many bodies the scene has: with walls, the bricks of each. */
const bodies = () => (WALL ? settings.count * settings.walls : settings.count)
// How a step is cut: ?substeps=3 small steps, each solving every crate ?iterations=3 times.
const SUBSTEPS = Math.max(1, Number(query.get('substeps') ?? 3))
const ITERATIONS = Math.max(1, Number(query.get('iterations') ?? 3))

/** The bodies at the start: the scene the address asks for. */
const whole = () =>
  sceneBodies(bodies(), {
    sceneName,
    rows: settings.rows,
    walls: settings.walls,
    shots: 0,
    gap: settings.gap,
    push,
    seed: Number(query.get('seed') ?? 7),
    balls: settings.balls,
  })
// Crates dropped one by one (?scene=drop) all begin at the same place: each is added to the world
// when its turn comes.
const ONE_BY_ONE = sceneName === 'drop' && check === 0
/** Where the hand waits until it is wanted, as small as nothing. */
const AWAY = [0, 5000, 0] as const

/** A world with its scene in it, and what the page keeps about it. */
interface Sim {
  world: World
  /** The bodies of the scene, as they are said to the world. */
  drops: BodyOptions[]
  /** The ball under the pointer: a kinematic body (decision 069), and whether it is in sight. */
  hand: Body
  shown: boolean
  /** One by one: the bodies of the scene, prepared, that enter when their turn comes. */
  waiting: Body[]
  /** The balls for a wall, prepared; how many are out, and which is shot again next. */
  shots: Body[]
  fired: number
  shot: number
  /** One by one: how many crates were let go, and the seconds since the last. */
  released: number
  sinceLast: number
}

/**
 * Empties the world and gives it the scene again, starts it, then lets the contacts rehearse. The
 * hand is added after the bodies of the scene: a contact is kept by the body with the lower row
 * of the two, which has room for 20 neighbours. One by one, the bodies are prepared and come
 * later, already falling at 1 m/s so that they do not count as at rest, and the hand is first.
 */
async function fill(world: World): Promise<Sim> {
  world.clear()
  const drops = whole()
  const hand = new Body({ type: 'kinematic', shape: { ball: 0.001 }, position: AWAY })
  let waiting: Body[] = []
  if (ONE_BY_ONE) {
    world.add(hand)
    waiting = drops.map((body) => new Body({ ...body, velocity: [0, -1, 0], spin: undefined }))
    world.prepare(...waiting)
  } else {
    for (const body of drops) world.add(new Body(body))
    world.add(hand)
  }
  const shots = WALL
    ? Array.from({ length: SHOTS }, () => new Body({ shape: { ball: settings.size }, mass: 1 }))
    : []
  world.prepare(...shots)
  // ?room=4000: room for more bodies than the scene has, to measure what empty room costs
  const extra = Number(query.get('room') ?? 0) - (drops.length + 1 + shots.length)
  for (let k = 0; k < extra; k++) world.prepare(new Body({ shape: { ball: 1 } }))
  await world.init()
  world.rehearse(rehearsals)
  return {
    world,
    drops,
    hand,
    shown: false,
    waiting,
    shots,
    fired: 0,
    shot: 0,
    released: 0,
    sinceLast: Number.POSITIVE_INFINITY,
  }
}

/**
 * Says where the hand must be after the steps run next: a radius of 0 is no hand. Coming from
 * nowhere it does not travel: it is put where it must be.
 */
function moveHand(sim: Sim, x: number, y: number, z: number, radius: number): void {
  if (radius > 0) {
    sim.hand.reshape({ ball: radius })
    if (sim.shown) sim.hand.moveTo([x, y, z])
    else sim.hand.place([x, y, z])
  } else if (sim.shown) {
    sim.hand.reshape({ ball: 0.001 })
    sim.hand.place(AWAY)
  }
  sim.shown = radius > 0
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  /** A world with the scene, the hand and the balls shot at a wall in it. */
  const make = async () =>
    fill(
      new World({
        device,
        ground: new Ground(),
        friction: settings.friction,
        rolling: settings.rolling,
        sleepAfter,
        contactsPerBody: POOL,
        colors: COLORS,
        substeps: SUBSTEPS,
        iterations: ITERATIONS,
      }),
    )
  let sim = await make()
  const run = (steps: number) => sim.world.run(steps)

  // For a test with no screen: &ball=x,z,radius,step puts a ball there after that many steps.
  if (check > 0 && query.has('ball')) {
    const [x, z, radius, after] = (query.get('ball') ?? '').split(',').map(Number)
    for (let done = 0; done < after; done += 60) run(Math.min(60, after - done))
    moveHand(sim, x, 0, z, radius)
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
      moveHand(sim, x, 0, z, radius)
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
    const ball: BodyOptions = {
      shape: { ball: settings.size },
      mass: settings.weight,
      position: [from.x, from.y, from.z],
      velocity: [velocity.x, velocity.y, velocity.z],
    }
    // A ball that enters until all are out; then the one shot longest ago, made again.
    if (sim.fired < sim.shots.length) {
      sim.shots[sim.fired].reset(ball)
      sim.world.add(sim.shots[sim.fired])
      sim.fired++
    } else {
      sim.shots[sim.shot].reset(ball)
      sim.shot = (sim.shot + 1) % SHOTS
    }
  }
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
    await printCrates(sim.world)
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
    moveHand(sim, ball.x, 0, ball.z, ball.radius)
    ballMesh.visible = ball.radius > 0
    ballMesh.scale.setScalar(Math.max(ball.radius, 0.001))
    ballMesh.position.set(ball.x, 0, ball.z)
  }

  const view = new Scene()
  view.background = new Color(0xd8d8d8)
  view.add(new GridHelper(40, 40, 0x888888, 0xb0b0b0)) // cells of 1 m
  // The hand is drawn by the page, as the upper half of a yellow ball: not with the bodies.
  let mesh = crateMesh(renderer, sim.world.bodyBuffer, sim.world.bodyRoom, { hand: false })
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
  let made = bodies() // and how many bodies the scene was made for
  const remake = async () => {
    if (making) return
    making = true
    try {
      const rowsNext = settings.rows
      const madeNext = bodies()
      const next = await make()
      rowsNow = rowsNext
      made = madeNext
      const old = sim
      view.remove(mesh)
      for (const part of mesh.children as InstancedMesh[]) part.geometry.dispose()
      sim = next
      mesh = crateMesh(renderer, sim.world.bodyBuffer, sim.world.bodyRoom, { hand: false })
      view.add(mesh)
      frame()
      await device.queue.onSubmittedWorkDone()
      old.world.destroy()
    } finally {
      making = false
    }
    if (made !== bodies() || rowsNow !== settings.rows) await remake() // the slider moved again meanwhile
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
    .on('change', () => sim.world.set({ friction: settings.friction }))
  if (sceneName !== 'stack' && !WALL)
    pane
      .addBinding(settings, 'rolling', { label: 'rolling', min: 0, max: 0.2, step: 0.005 })
      .on('change', () => sim.world.set({ rolling: settings.rolling }))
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
        if (!event.last || making) return
        making = true
        fill(sim.world)
          .then((next) => {
            sim = next
          })
          .catch(showError)
          .finally(() => {
            making = false
          })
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
  pane.addButton({ title: 'restart' }).on('click', async () => {
    if (making) return
    making = true
    try {
      sim = await fill(sim.world)
      sim.sinceLast = 0
    } finally {
      making = false
    }
  })
  // One by one: when its turn comes a crate is added where it is dropped from, already falling
  // at 1 m/s, so that it does not count as a crate at rest.
  const letGo = (seconds: number) => {
    if (!ONE_BY_ONE) return
    sim.sinceLast += seconds
    if (sim.released >= sim.waiting.length || sim.sinceLast < settings.every) return
    sim.world.add(sim.waiting[sim.released])
    sim.released++
    sim.sinceLast = 0
  }

  // The hand is told where to be and the crates are let go, then the world spends the time of the
  // frame in whole steps: what it was told is written on the GPU before them.
  let last: number | undefined
  renderer.setAnimationLoop((now) => {
    const seconds = last === undefined ? 0 : Math.min((now - last) / 1000, 4 * STEP)
    last = now
    if (seconds > 0 && !making) {
      moveBall(Math.max(1, Math.round(seconds / STEP)))
      letGo(seconds)
      sim.world.update(seconds)
    }
    orbit.update()
    renderer.render(view, camera)
  })
}

/** Runs `check` steps and prints what the crates are after them, for a test with no screen. */
async function printCrates(world: World): Promise<void> {
  const { device, bodyBuffer: crates } = world
  const run = (steps: number) => world.run(steps)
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
    const at = i * BODY_FLOATS
    const speed2 = now[at + 8] ** 2 + now[at + 9] ** 2 + now[at + 10] ** 2
    return now[at + 1] + speed2 / (2 * GRAVITY)
  }
  // where the crates start, as the GPU holds them after the rehearsal
  await read()
  let before: Float32Array = new Float32Array(copy.getMappedRange()).slice()
  copy.unmap()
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
        Math.round(now[(count - 1) * BODY_FLOATS + 1] * 1000) / 1000,
      ])
      before = now.slice()
      copy.unmap()
    }
  }
  await read()
  const data = new Float32Array(copy.getMappedRange())
  const rows = []
  for (let i = 0; i < count; i++) {
    const c = Array.from(data.subarray(i * BODY_FLOATS, (i + 1) * BODY_FLOATS))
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
  output.textContent = JSON.stringify({
    steps: check,
    ms: performance.now() - started,
    trace,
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
