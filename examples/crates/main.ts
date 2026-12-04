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
import {
  cameraViewMatrix,
  cross,
  instanceIndex,
  normalGeometry,
  normalView,
  positionGeometry,
  storage,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {
  BoxGeometry,
  Color,
  GridHelper,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  SphereGeometry,
  StorageInstancedBufferAttribute,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { shade, useExternalBuffer } from '../debug/particles.js'
import { showError } from '../debug/viewer.js'
import code from './crates.wgsl?raw'

const STEP = 1 / 60 // seconds
const GRAVITY = 9.81 // m/s²
const DENSITY = 400 // kg/m³, about a light wood
const CRATE_FLOATS = 20 // five sets of four numbers: see the struct Crate in crates.wgsl
const START_FLOATS = 16 // the struct Start
const CONTACT_FLOATS = 16 // the struct Contact
const LINKS = 20 // neighbours a crate can have
const SLOTS = LINKS + 1 // sets of contacts of a crate: one for each neighbour, and the floor
const SET_WORDS = 8 // the struct Set: a normal, how many contacts, where the first is
// Places in the list of contacts for each crate, on average: ?pool=16. A crate in a pile uses
// about ten, one alone on the floor four.
const POOL = Number(new URLSearchParams(location.search).get('pool') ?? 16)
// How many colors there are: ?colors=10. A crate that finds none free shares the last.
const COLORS = Math.max(2, Number(new URLSearchParams(location.search).get('colors') ?? 10))
const NONE = 0xffffffff
// Rounds of coloring in a substep: an even number, so the colors end in the buffer they began in.
const COLOR_ROUNDS = 2
const PLACES = 63 // crates a cell of the grid can hold: as in crates.wgsl
const SPACING = 1.8 // meters between two crates of the grid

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
const SPREADS = 7 // times a step the count of calm steps passes from neighbour to neighbour: odd
const sceneName = query.get('scene') ?? 'rain'
// How a step is cut: ?substeps=3 small steps, each solving every crate ?iterations=3 times.
const SUBSTEPS = Math.max(1, Number(query.get('substeps') ?? 3))
const ITERATIONS = Math.max(1, Number(query.get('iterations') ?? 3))

/** The same numbers at every start: a small generator with a seed (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The crates at the start, as the buffer wants them: see the struct Crate in crates.wgsl. */
function scene(): Float32Array<ArrayBuffer> {
  const random = seeded(Number(query.get('seed') ?? 7))
  const data = new Float32Array(count * CRATE_FLOATS)
  const side = Math.ceil(Math.sqrt(count))
  for (let i = 0; i < count; i++) {
    const at = i * CRATE_FLOATS
    let half = [0, 1, 2].map(() => 0.15 + random() * 0.3)
    let position: number[]
    let turn = [0, 1, 2, 3].map(() => random() * 2 - 1) // any turn
    let spin = [0, 1, 2].map(() => (random() * 2 - 1) * 2) // up to 2 radians a second each way
    if (sceneName === 'stack') {
      // A tower: equal crates, straight, one over the other, ?gap=0.01 meters apart.
      half = [0.25, 0.25, 0.25]
      position = [0, 0.25 + gap + i * (0.5 + gap), 0]
      turn = [0, 0, 0, 1]
      spin = [0, 0, 0]
    } else if (sceneName === 'pair') {
      // One crate at rest on the floor, the others dropped on it one after the other.
      if (i === 0) {
        half = [0.4, 0.3, 0.4]
        turn = [0, 0, 0, 1]
        spin = [0, 0, 0]
      }
      position = i === 0 ? [0, 0.3, 0] : [(random() - 0.5) * 0.6, 1 + i * 3, (random() - 0.5) * 0.6]
    } else if (sceneName === 'grid') {
      // Far apart, 1 to 5 m up: they never meet.
      position = [
        ((i % side) - (side - 1) / 2) * SPACING,
        1 + random() * 4,
        (Math.floor(i / side) - (side - 1) / 2) * SPACING,
      ]
    } else {
      // Rain: over a floor a third as wide, one above the other, so they land on each other.
      const wide = Math.ceil(side / 3)
      const layer = Math.floor(i / (wide * wide))
      position = [
        ((i % wide) - (wide - 1) / 2) * 1.2 + (random() - 0.5) * 0.3,
        1.5 + layer * 1.4,
        ((Math.floor(i / wide) % wide) - (wide - 1) / 2) * 1.2 + (random() - 0.5) * 0.3,
      ]
    }
    const length = Math.hypot(...turn)
    data.set(position, at)
    data[at + 3] = DENSITY * 8 * half[0] * half[1] * half[2] // its mass
    data.set(
      turn.map((v) => v / length),
      at + 4,
    )
    data[at + 8] = push // its velocity: only that push along x
    data.set(spin, at + 12)
    data.set(half, at + 16)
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
  const crates = device.createBuffer({
    size: count * CRATE_FLOATS * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  })
  const storage = (floats: number) =>
    device.createBuffer({
      size: floats * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    })
  const starts = storage(count * START_FLOATS)
  const links = storage(count * LINKS * 2) // the neighbours, then the sets of contacts with them
  // The sets and the list of contacts, twice: at each step one pair is written anew and the
  // other, last step's, is read for what each contact remembered.
  const places = count * POOL
  if (places * CONTACT_FLOATS * 4 > device.limits.maxStorageBufferBindingSize) {
    throw new Error(
      `${count} crates with ${POOL} contacts each do not fit in a buffer of this device: try fewer, or a smaller ?pool`,
    )
  }
  const sets = [storage(count * SLOTS * SET_WORDS), storage(count * SLOTS * SET_WORDS)]
  const contacts = [storage(places * CONTACT_FLOATS), storage(places * CONTACT_FLOATS)]
  const used = storage(4) // how many places of the list are taken
  const anchors = storage(count * 8) // where each crate was when its contacts were last found
  // For how many steps each crate has been calm: twice, as the colors.
  const rest = [storage(count), storage(count)]
  let latest = 0 // which pair holds the contacts of the last step
  // The colors, twice: a round of coloring reads one and writes the other.
  const colors = [storage(count), storage(count)]
  // The grid: a table of at least twice as many cells as crates, a power of 2.
  const tableCells = 2 ** Math.ceil(Math.log2(Math.max(128, count * 2)))
  const cells = storage(tableCells * (PLACES + 1))
  const params = device.createBuffer({
    size: 48,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const values = new ArrayBuffer(48)
  new Float32Array(values, 0, 2).set([STEP / SUBSTEPS, GRAVITY])
  new Uint32Array(values, 8, 2).set([count, tableCells])
  new Float32Array(values, 16, 2).set([friction, STEP])
  new Uint32Array(values, 24, 2).set([COLORS, sleepAfter])
  device.queue.writeBuffer(params, 0, values)

  const restart = () => {
    device.queue.writeBuffer(crates, 0, scene())
    device.queue.writeBuffer(links, 0, new Uint32Array(count * LINKS * 2).fill(NONE))
    for (const buffer of sets) {
      device.queue.writeBuffer(buffer, 0, new Float32Array(count * SLOTS * SET_WORDS))
    }
    for (const buffer of colors) device.queue.writeBuffer(buffer, 0, new Uint32Array(count))
    device.queue.writeBuffer(anchors, 0, new Float32Array(count * 8))
    for (const buffer of rest) device.queue.writeBuffer(buffer, 0, new Uint32Array(count))
  }
  restart()

  const module = device.createShaderModule({ code })
  // A shader that does not compile says why here; the pipeline's own error does not.
  const { messages } = await module.getCompilationInfo()
  const errors = messages.filter((message) => message.type === 'error')
  if (errors.length > 0) {
    throw new Error(
      errors.map((e) => `crates.wgsl:${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),
    )
  }

  // One layout for every pass, written by hand: with 'auto' each pass would get its own, holding
  // only the buffers it reads. Group 0: the crates and their contacts. Group 1: the colors, to
  // read and to write. Group 2: the color a launch solves.
  const entry = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({
    binding,
    visibility: GPUShaderStage.COMPUTE,
    buffer: { type },
  })
  const layouts = [
    device.createBindGroupLayout({
      entries: [entry(0, 'uniform'), ...[1, 2, 3, 4, 5].map((b) => entry(b, 'storage'))],
    }),
    device.createBindGroupLayout({
      entries: [entry(0, 'read-only-storage'), entry(1, 'storage')],
    }),
    device.createBindGroupLayout({ entries: [entry(0, 'uniform')] }),
  ]
  const layout = device.createPipelineLayout({ bindGroupLayouts: layouts })
  // The passes of the grid have a layout of their own: the grid in the place of the colors, so
  // that no pass asks for more storage buffers than it needs (decision 052).
  const gridLayout = device.createBindGroupLayout({
    entries: [entry(0, 'storage'), entry(1, 'storage')],
  })
  const withGrid = device.createPipelineLayout({ bindGroupLayouts: [layouts[0], gridLayout] })
  const gridPasses = ['clear', 'fill', 'link']
  // And so has the pass that finds the contacts: the crates, their links and the new sets and
  // contacts, then how much of the list is taken and last step's sets and contacts, to read.
  const findLayouts = [
    device.createBindGroupLayout({
      entries: [entry(0, 'uniform'), ...[1, 3, 4, 5].map((b) => entry(b, 'storage'))],
    }),
    device.createBindGroupLayout({
      entries: [entry(1, 'storage'), entry(2, 'read-only-storage'), entry(3, 'read-only-storage')],
    }),
  ]
  const toFind = device.createPipelineLayout({ bindGroupLayouts: findLayouts })
  // And the pass that marks what has moved: where each crate was, in the place of the colors.
  const markLayout = device.createBindGroupLayout({ entries: [entry(0, 'storage')] })
  const toMark = device.createPipelineLayout({ bindGroupLayouts: [layouts[0], markLayout] })
  const kinds: Record<string, GPUPipelineLayout> = { find: toFind, mark: toMark }
  for (const name of gridPasses) kinds[name] = withGrid
  const names = [
    'mark',
    'tire',
    'spread',
    'doze',
    'clear',
    'fill',
    'link',
    'color',
    'find',
    'gather',
    'begin',
    'prepare',
    'solve',
    'learn',
    'finish',
  ] as const
  const made = await Promise.all(
    names.map((entryPoint) =>
      device.createComputePipelineAsync({
        layout: kinds[entryPoint] ?? layout,
        compute: { module, entryPoint },
      }),
    ),
  )
  const pipelines = Object.fromEntries(names.map((name, k) => [name, made[k]])) as Record<
    (typeof names)[number],
    GPUComputePipeline
  >
  const group = (at: number, buffers: GPUBuffer[]) =>
    device.createBindGroup({
      layout: layouts[at],
      entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
    })
  const bind = (layout: GPUBindGroupLayout, buffers: Record<number, GPUBuffer>) =>
    device.createBindGroup({
      layout,
      entries: Object.entries(buffers).map(([binding, buffer]) => ({
        binding: Number(binding),
        resource: { buffer },
      })),
    })
  // One of each for either pair of sets and contacts.
  const worlds = [0, 1].map((k) => group(0, [params, crates, starts, links, sets[k], contacts[k]]))
  const finding = [0, 1].map((k) =>
    bind(findLayouts[0], { 0: params, 1: crates, 3: links, 4: sets[k], 5: contacts[k] }),
  )
  const remembered = [0, 1].map((k) =>
    bind(findLayouts[1], { 1: used, 2: sets[k], 3: contacts[k] }),
  )
  const grid = bind(gridLayout, { 0: cells, 1: used })
  const marking = bind(markLayout, { 0: anchors })
  const resting = [group(1, [rest[0], rest[1]]), group(1, [rest[1], rest[0]])]
  // A round of coloring reads one buffer and writes the other; two rounds end where they began.
  const coloring = [group(1, [colors[0], colors[1]]), group(1, [colors[1], colors[0]])]
  const picks = Array.from({ length: COLORS }, (_, color) => {
    const buffer = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    device.queue.writeBuffer(buffer, 0, new Uint32Array([color]))
    return group(2, [buffer])
  })

  /**
   * Runs whole steps, each the passes listed in crates.wgsl. With `timed`, every launch is a
   * compute pass of its own, and the GPU writes when it begins and ends: `timed.names` gets the
   * name of each launch, in order. Slower than a step really is, but it shows where the time goes.
   */
  const run = (steps: number, timed?: { clocks: GPUQuerySet; names: string[] }) => {
    const encoder = device.createCommandEncoder()
    let pass = encoder.beginComputePass()
    // What is bound, to bind it again when a launch opens a pass of its own.
    const bound: GPUBindGroup[] = []
    const set = (index: number, group: GPUBindGroup) => {
      bound[index] = group
      pass.setBindGroup(index, group)
    }
    const launch = (pipeline: GPUComputePipeline, threads = count) => {
      if (timed) {
        pass.end()
        const at = timed.names.length * 2
        timed.names.push(names[made.indexOf(pipeline)])
        pass = encoder.beginComputePass({
          timestampWrites: {
            querySet: timed.clocks,
            beginningOfPassWriteIndex: at,
            endOfPassWriteIndex: at + 1,
          },
        })
        bound.forEach((group, index) => {
          pass.setBindGroup(index, group)
        })
      }
      pass.setPipeline(pipeline)
      pass.dispatchWorkgroups(Math.ceil(threads / 64))
    }
    set(2, picks[0])
    for (let step = 0; step < steps; step++) {
      // Once a step: who is near whom, the colors, the points of contact. The contacts are
      // written in the pair of buffers that is not last step's, and from here on that is the one.
      const before = latest
      latest = 1 - latest
      set(0, worlds[before])
      set(1, marking)
      launch(pipelines.mark)
      // The steps of calm: counted from the first buffer into the second, then passed around an
      // odd number of times, so that they end in the first.
      set(1, resting[0])
      launch(pipelines.tire)
      for (let round = 0; round < SPREADS; round++) {
        set(1, resting[(round + 1) % 2])
        launch(pipelines.spread)
      }
      set(1, resting[0])
      launch(pipelines.doze)
      set(1, grid)
      launch(pipelines.clear, tableCells)
      launch(pipelines.fill)
      launch(pipelines.link)
      for (let round = 0; round < COLOR_ROUNDS; round++) {
        set(1, coloring[round % 2])
        launch(pipelines.color)
      }
      set(0, finding[latest])
      set(1, remembered[before])
      launch(pipelines.find)
      set(0, worlds[latest])
      set(1, coloring[0])
      launch(pipelines.gather)
      for (let substep = 0; substep < SUBSTEPS; substep++) {
        launch(pipelines.begin)
        launch(pipelines.prepare)
        for (let round = 0; round < ITERATIONS; round++) {
          for (const pick of picks) {
            set(2, pick)
            launch(pipelines.solve)
          }
          launch(pipelines.learn)
        }
        launch(pipelines.finish)
      }
    }
    pass.end()
    device.queue.submit([encoder.finish()])
  }

  /** Tells the simulation where the ball under the pointer is: a radius of 0 is no ball. */
  const setBall = (x: number, y: number, z: number, radius: number) => {
    device.queue.writeBuffer(params, 32, new Float32Array([x, y, z, radius]))
  }

  // Before a scene starts, its contacts learn the forces they must hold: a few steps run, and
  // after each the crates are put back where they began, at rest, while the contacts keep what
  // they learned. Without it a tower built with its crates touching sinks for a moment, since no
  // contact yet holds the weight above it. ?rehearse=0 turns it off.
  const rehearse = () => {
    for (let k = 0; k < rehearsals; k++) {
      run(1)
      device.queue.writeBuffer(crates, 0, scene())
    }
  }
  rehearse()

  // For a test with no screen: &ball=x,z,radius,step puts a ball there after that many steps.
  if (check > 0 && query.has('ball')) {
    const [x, z, radius, after] = (query.get('ball') ?? '').split(',').map(Number)
    for (let done = 0; done < after; done += 60) run(Math.min(60, after - done))
    setBall(x, 0, z, radius)
  }
  if (check > 0) {
    await printCrates(device, crates, run, names.length, () => ({
      links,
      sets: sets[latest],
      contacts: contacts[latest],
      used,
    }))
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
  view.add(crateMesh(renderer, crates))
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
  button.addEventListener('click', () => {
    restart()
    rehearse()
  })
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

/**
 * The crates as one mesh drawn `count` times: a box of side 2, which the vertex shader scales by
 * the crate's half sizes, turns by its quaternion and moves to its center, all read from the
 * buffer the simulation writes.
 */
function crateMesh(renderer: WebGPURenderer, crates: GPUBuffer): InstancedMesh {
  const attribute = new StorageInstancedBufferAttribute(count * 5, 4)
  useExternalBuffer(renderer, attribute, crates)
  const data = storage(attribute, 'vec4', count * 5).toReadOnly()
  const row = instanceIndex.mul(5)
  const center = data.element(row).xyz
  const turn = data.element(row.add(1))
  const half = data.element(row.add(4)).xyz
  /** v turned by the quaternion `turn`, as in crates.wgsl. */
  const rotate = (v: Node<'vec3'>) =>
    v.add(cross(turn.xyz, cross(turn.xyz, v).add(v.mul(turn.w))).mul(2))

  const material = new MeshBasicNodeMaterial()
  material.positionNode = rotate(positionGeometry.mul(half)).add(center)
  const normal = varying(cameraViewMatrix.mul(vec4(rotate(normalGeometry), 0)).xyz)
  const light = shade(normal.normalize())
  // A color for each crate, from its number: shades of wood.
  const tint = instanceIndex.toFloat().mul(0.618).fract().mul(0.35).add(0.65)
  material.colorNode = vec3(0.8, 0.56, 0.3)
    .mul(tint)
    .mul(light.diffuse)
    .add(light.specular.mul(0.3))

  const mesh = new InstancedMesh(new BoxGeometry(2, 2, 2), material, count)
  mesh.frustumCulled = false // three.js does not know where the shader puts the crates
  return mesh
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
