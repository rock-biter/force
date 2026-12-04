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

import { requestGPUDevice } from 'force-gpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { normalView, vec3 } from 'three/tsl'
import {
  Color,
  GridHelper,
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
import { shade } from '../debug/particles.js'
import { showError } from '../debug/viewer.js'
import {
  CONTACT_FLOATS,
  CRATE_FLOATS,
  cratesScene,
  GRAVITY,
  LINKS,
  makeCrates,
  NONE,
  SET_WORDS,
  SLOTS,
  SPACING,
  STEP,
} from './simulation.js'
import { crateMesh } from './view.js'

// Places in the list of contacts for each crate, on average: ?pool=16. A crate in a pile uses
// about ten, one alone on the floor four.
const POOL = Number(new URLSearchParams(location.search).get('pool') ?? 16)
// How many colors there are: ?colors=10. A crate that finds none free shares the last.
const COLORS = Math.max(2, Number(new URLSearchParams(location.search).get('colors') ?? 10))

const query = new URLSearchParams(location.search)
const count = Math.max(1, Number(query.get('count') ?? 100))
const check = Number(query.get('check') ?? 0)
const friction = Number(query.get('friction') ?? 0.5)
const push = Number(query.get('push') ?? 0)
const gap = Number(query.get('gap') ?? 0.01)
const rehearsals = Number(query.get('rehearse') ?? 20)
// Steps of calm after which a crate sleeps: ?sleep=45, or 0 for never.
const sleepAfter = Number(query.get('sleep') ?? 45)
const BALL_RADIUS = 1 // meters
const BALL_FOLLOW = 0.2 // the part of the way to the pointer the ball covers in a step
const BALL_SPEED = 8 // m/s, at most
const BALL_GROWTH = 4 // m/s: how fast the ball grows from nothing, and shrinks back
const sceneName = query.get('scene') ?? 'rain'
// How a step is cut: ?substeps=3 small steps, each solving every crate ?iterations=3 times.
const SUBSTEPS = Math.max(1, Number(query.get('substeps') ?? 3))
const ITERATIONS = Math.max(1, Number(query.get('iterations') ?? 3))

/** The crates at the start: the scene the address asks for. */
const scene = () =>
  cratesScene(count, { sceneName, gap, push, seed: Number(query.get('seed') ?? 7) })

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
  const sim = await makeCrates(device, {
    count,
    scene,
    friction,
    sleepAfter,
    rehearsals,
    pool: POOL,
    colors: COLORS,
    substeps: SUBSTEPS,
    iterations: ITERATIONS,
  })
  const { crates, run, setBall, names } = sim

  // For a test with no screen: &ball=x,z,radius,step puts a ball there after that many steps.
  if (check > 0 && query.has('ball')) {
    const [x, z, radius, after] = (query.get('ball') ?? '').split(',').map(Number)
    for (let done = 0; done < after; done += 60) run(Math.min(60, after - done))
    setBall(x, 0, z, radius)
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
    const on = pointing && raycaster.ray.intersectPlane(floor, hit) !== null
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
      const change = (on ? BALL_RADIUS : 0) - ball.radius
      ball.radius += Math.min(Math.max(change, -BALL_GROWTH * STEP), BALL_GROWTH * STEP)
    }
    setBall(ball.x, 0, ball.z, ball.radius)
    ballMesh.visible = ball.radius > 0
    ballMesh.scale.setScalar(Math.max(ball.radius, 0.001))
    ballMesh.position.set(ball.x, 0, ball.z)
  }

  const view = new Scene()
  view.background = new Color(0xd8d8d8)
  view.add(new GridHelper(40, 40, 0x888888, 0xb0b0b0)) // cells of 1 m
  view.add(crateMesh(renderer, crates, count))
  view.add(ballMesh)

  const camera = new PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200)
  const wide = Math.ceil(Math.sqrt(count)) * (sceneName === 'grid' ? SPACING : 0.7)
  camera.position.set(wide * 0.6, wide * 0.5 + 2, wide * 0.9 + 3)
  const orbit = new OrbitControls(camera, renderer.domElement)
  orbit.target.set(0, 1, 0)
  orbit.enableDamping = true
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  const button = document.createElement('button')
  button.textContent = 'restart'
  button.style.cssText = 'position:fixed;top:16px;right:16px'
  button.addEventListener('click', sim.restart)
  document.body.append(button)

  // The time of each frame is spent in whole steps; what is left waits for the next frame.
  let last: number | undefined
  let waiting = 0
  renderer.setAnimationLoop((now) => {
    waiting = Math.min(waiting + (last === undefined ? 0 : (now - last) / 1000), 4 * STEP)
    last = now
    const steps = Math.floor(waiting / STEP + 1e-9)
    waiting -= steps * STEP
    if (steps > 0) {
      moveBall(steps)
      run(steps)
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
