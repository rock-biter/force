// A mannequin with a soft chest: the flesh of a character in a game, to be tried by hand. Nothing
// moves by itself: the pointer moves the mannequin and turns it, and its breasts, two soft bodies,
// follow. What it takes, with the engine's `World` alone:
//
//   bone      the chest is a kinematic body: the page says where it is and how it is turned
//   flesh     each breast is a `SoftBody` with a closed surface as its shape, held by the chest
//             with `pin(…, chest)` where it is inside it
//   weight    the model is drawn as it stands, with gravity in it: ../kit/flesh.ts finds the shape
//             with no weight, which hangs as the drawing
//   skin      one mesh, drawn on the chest where it is hard and on the flesh where it is soft
//
// The pointer is in ./hold.ts, the drawing in ./drawing.ts, the model in model/.

import { Body, Hull, requestGPUDevice, type SoftBody, World } from 'force-gpu'
import {
  BoxGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  Quaternion,
  Vector3,
} from 'three'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { checked } from '../kit/check.js'
import { mirrored, type OnFlesh, type Rest, restOf, tieSkin } from '../kit/flesh.js'
import { buffersOf, hullWires, softWires } from '../kit/flesh-view.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'
import { type Chest, loadChest, type Size } from './chest.js'
import { skinContact } from './contact.js'
import { glass, light, loadMannequin, skinMesh } from './drawing.js'
import { fleshBody, inChest } from './flesh.js'
import { holdWith } from './hold.js'

const settings = {
  size: 'medium' as Size,
  drag: 'turns', // what dragging the mannequin does; the right button, or Shift, does the other
  stiffness: 2, // of the flesh, in kilopascals: fat has 1 to 5, a jelly 30
  damping: 0.7, // how fast its wobble dies, 0 to 1
  checks: true, // on the skin, to see how it stretches
  glass: false,
  colliders: false, // as lines: what touches in place of what is seen
}

const SETTLE = 60 // steps: 1 s
const [KINEMATIC, SOFT] = [0x35c9ff, 0xffa62b] // the lines of the colliders

/** The rib cage, which the flesh is held by and falls back on: points on the hard chest. */
function ribs(chest: Chest): Hull {
  const points: number[] = []
  for (const y of [-0.13, -0.08, -0.03, 0.02, 0.07, 0.11]) {
    for (let k = 0; k < 10; k++) {
      const angle = (k / 10) * 2 * Math.PI
      const way = [Math.sin(angle), Math.cos(angle)]
      let far = 0 // from the middle outwards, to where the hard chest ends
      while (far < 0.145 && chest(way[0] * far, y, way[1] * far) < -0.002) far += 0.001
      points.push(way[0] * far, y, way[1] * far)
    }
  }
  return new Hull(points)
}

async function mannequin(size: Size) {
  const [{ skin, flesh }, chest] = await Promise.all([loadMannequin(size), loadChest(size)])
  const held = inChest(chest, size === 'large')

  // A hull is where its center of mass is, along axes of its own.
  const cage = ribs(chest)
  const bone = {
    body: new Body({ type: 'kinematic', shape: { hull: cage } }),
    at: new Vector3(...cage.center),
    turn: new Quaternion(...cage.turn),
  }

  // The points of the skin that go with the left breast, and with the right one.
  const positions = skin.getAttribute('position')
  const softness = skin.getAttribute('bust')
  const sides = [1, -1].map((side) =>
    [...Array(positions.count).keys()].filter(
      (i) => softness.getX(i) > 0 && positions.getX(i) * side > 0,
    ),
  )
  // both are looked for as the left one: the model is the same in a mirror
  const drawn = sides.map((side, s) =>
    side.flatMap((i) => [
      positions.getX(i) * (s === 0 ? 1 : -1),
      positions.getY(i),
      positions.getZ(i),
    ]),
  )
  const model = {
    surface: Float32Array.from(flesh.getAttribute('position').array),
    indices: flesh.index?.array ?? [],
    points: Float32Array.from(drawn.flat()),
  }

  // Maximum travel into the upright silhouette, in meters.
  const travel = { small: 0.021, medium: 0.04, large: 0.044 }[size]
  let tip = 0
  for (let i = 2; i < model.surface.length; i += 3) tip = Math.max(tip, model.surface[i])
  return { size, skin, model, positions, softness, sides, drawn, cage, bone, held, travel, tip }
}

const loading = document.querySelector<HTMLProgressElement>('#loading')
let hideTimer: number | undefined
function progress(value: number) {
  if (!loading) return
  window.clearTimeout(hideTimer)
  loading.hidden = false
  loading.value = value
  if (value === 100) {
    hideTimer = window.setTimeout(() => {
      loading.hidden = true
    }, 200)
  }
}

function failed(error: unknown) {
  if (loading) loading.hidden = true
  showError(error)
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const world = new World({ device })
  progress(10)
  let current = await mannequin(settings.size)
  // Keep only the last stiffness tried for each size. Damping changes do not
  // affect the unloaded shape.
  const models = new Map([[current.size, current]])
  const unloaded = new Map<Size, { stiffness: number; shape: Rest }>()
  const hold = holdWith(() => current.skin)
  hold.turns = settings.drag === 'turns'
  const at = new Vector3()
  const turn = new Quaternion()
  const control = document.querySelector<HTMLLabelElement>('#glass-control')
  const distance = document.querySelector<HTMLInputElement>('#distance')
  if (!control || !distance) throw new Error('Missing glass controls')
  const plateSize = [0.46, 0.48, 0.006] as const
  // Keep the contact face flush. Extra depth away from the mannequin keeps points
  // under pressure from being pushed out through the far face of a thin box.
  const depth = 0.024
  const plate = new Body({ type: 'kinematic', shape: { box: [plateSize[0], plateSize[1], depth] } })
  const paneMesh = new Mesh(new BoxGeometry(...plateSize), glass())
  const edges = new LineSegments(
    new EdgesGeometry(new BoxGeometry(plateSize[0], plateSize[1], depth)),
    new LineBasicMaterial({ color: KINEMATIC }),
  )
  edges.position.z = (depth - plateSize[2]) / 2
  paneMesh.add(edges)
  paneMesh.visible = false
  const axis = new Vector3()
  let front = 0

  // Two kinematic bodies cannot push one another. Let the glass give way to the hard
  // parts as the mannequin turns and limit compression on either side.
  const followGlass = (seconds: number) => {
    if (paneMesh.visible !== settings.glass) {
      paneMesh.visible = settings.glass
      world.set({ softSteps: settings.glass ? 4 : 3 })
      if (!settings.glass) {
        world.remove(plate)
        return
      }
      front = Math.max(0.3, hold.position.z + 0.2)
      plate.place([0, 0, front + depth / 2])
      world.add(plate)
    }
    if (!settings.glass) return
    edges.visible = settings.colliders
    axis.set(0, 0, 1).applyQuaternion(turn.copy(hold.turn).invert())
    const { positions, softness, model } = current
    let hard = 0
    for (let i = 0; i < positions.count; i++) {
      if (softness.getX(i) > 0) continue
      hard = Math.max(
        hard,
        axis.x * positions.getX(i) + axis.y * positions.getY(i) + axis.z * positions.getZ(i),
      )
    }
    // Project both undeformed surfaces onto the glass normal. They mirror each
    // other in x, so the larger projection uses the absolute x contribution.
    // Leave a little more room for oblique contact than straight on.
    const { surface } = model
    let soft = 0
    for (let i = 0; i < surface.length; i += 3) {
      soft = Math.max(
        soft,
        Math.abs(axis.x * surface[i]) + axis.y * surface[i + 1] + axis.z * surface[i + 2],
      )
    }
    const tilt = Math.min(1, 3 * Math.hypot(axis.x, axis.y))
    const oblique = current.size === 'small' ? 0.018 : 0.026
    const compression = current.travel + (oblique - current.travel) * tilt
    const limit = hold.position.z + Math.max(hard + 0.012, soft - compression)
    const target = Math.max(limit, distance.valueAsNumber / 100)
    // Ease into contact so a jump of the slider does not strike the soft surface.
    const step = Math.min(0.24, Math.abs(target - front) * 12) * seconds
    front = Math.max(limit, front + Math.max(-step, Math.min(step, target - front)))
    paneMesh.position.z = front + plateSize[2] / 2
    plate.moveTo([0, 0, front + depth / 2])
  }

  /** Tells the chest where the hand has it. */
  const pose = () => {
    const { bone } = current
    bone.body.moveTo(at.copy(bone.at).applyQuaternion(hold.turn).add(hold.position).toArray())
    bone.body.turnTo(turn.copy(hold.turn).multiply(bone.turn).toArray())
  }

  let on: OnFlesh
  let breasts: { body: SoftBody; rest: Rest }[] = []
  /** What is drawn: the skin, and the lines of the colliders. */
  let shown:
    | {
        contact: ReturnType<typeof skinContact>
        all: Group
        lines: Group
        plain: { value: number }
      }
    | undefined
  const build = async () => {
    const options = { ...settings }
    const next = models.get(options.size) ?? (await mannequin(options.size))
    models.set(options.size, next)
    progress(20)
    const { skin, model, held, bone, sides, drawn } = next
    const saved = unloaded.get(options.size)
    const rest =
      saved?.stiffness === options.stiffness
        ? saved.shape
        : await restOf(
            device,
            model,
            (shape) => fleshBody(shape, { ...options, damping: 0.9 }).pin(held),
            undefined,
            (fraction) => progress(20 + 55 * fraction),
          )
    progress(78)
    unloaded.set(options.size, { stiffness: options.stiffness, shape: rest })
    // until `draw` it reads buffers that `init` throws away
    if (shown) shown.all.visible = false
    world.clear()
    current = next
    distance.min = String(Math.round((current.tip - current.travel) * 1000) / 10)
    hold.stand() // as it is drawn: the flesh is held as it is now, and drops to where it is drawn
    pose()
    world.add(bone.body)
    world.prepare(plate)
    paneMesh.visible = false
    breasts = [rest, mirrored(rest)].map((side) => ({
      body: world.add(fleshBody(side, options).pin(held, bone.body)),
      rest: side,
    }))
    await world.init()
    progress(86)
    world.set({ softSteps: 3 })
    world.run(SETTLE)
    const [left, right] = [
      rest.points.slice(0, drawn[0].length),
      rest.points.slice(drawn[0].length).map((v, i) => (i % 3 === 0 ? -v : v)),
    ]
    on = await tieSkin(world, skin.getAttribute('normal').array, [
      { body: breasts[0].body, which: sides[0], points: left },
      { body: breasts[1].body, which: sides[1], points: right },
    ])
    progress(95)
  }

  await build()
  if (await checked(world)) return progress(100)

  const stage = await makeStage(device, { particles: true })
  light(stage.view, stage.renderer)
  stage.view.add(paneMesh)
  // near enough to fill the height; on a narrow screen, a phone held upright, as far as it takes to
  // see all of its width
  const far = Math.max(1, 0.85 / stage.camera.aspect)
  stage.look([0, -0.02, 0], [0.37 * far, 0.08 * far, 0.98 * far])
  hold.on(stage)
  /** The mannequin on the buffers the world has now: `init` makes them anew. */
  const draw = () => {
    if (shown) {
      shown.contact.dispose()
      stage.view.remove(shown.all)
      shown.all.traverse((part) => {
        if (part instanceof Mesh || part instanceof LineSegments) {
          part.geometry.dispose()
          part.material.dispose()
        }
      })
    }
    const { skin, bone, cage } = current
    const buffers = buffersOf(stage.renderer, world)
    const contact = skinContact(world, stage.renderer, skin, bone, on, current.sides)
    contact.update()
    const { mesh, plain } = skinMesh(buffers, skin, bone, on, contact.shift)
    const lines = new Group()
    lines.add(hullWires(buffers, bone.body, cage, KINEMATIC))
    for (const { body, rest } of breasts) lines.add(softWires(buffers, body, rest, SOFT))
    shown = { contact, all: new Group(), lines, plain }
    shown.all.add(mesh, lines)
    plain.value = settings.checks ? 0 : 1
    lines.visible = settings.colliders
    stage.view.add(shown.all)
    progress(100)
  }
  draw()
  document.body.dataset.ready = 'yes'

  const again = oneAtATime(async () => {
    progress(5)
    await build()
    draw()
  }, failed)
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }

  const pane = new Pane({ title: 'A mannequin', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'drag', { options: { 'turns it': 'turns', 'moves it': 'moves' } })
    .on('change', ({ value }) => {
      hold.turns = value === 'turns'
    })
  pane
    .addBinding(settings, 'size', { options: { small: 'small', medium: 'medium', large: 'large' } })
    .on('change', again)
  pane.addButton({ title: 'back to its place' }).on('click', () => hold.home())
  pane
    .addBinding(settings, 'stiffness', { label: 'stiffness (kPa)', min: 2, max: 30, step: 0.5 })
    .on('change', onLast)
  pane.addBinding(settings, 'damping', { min: 0, max: 0.9, step: 0.05 }).on('change', onLast)
  pane.addBinding(settings, 'checks').on('change', ({ value }) => {
    if (shown) shown.plain.value = value ? 0 : 1
  })
  pane.addBinding(settings, 'glass').on('change', ({ value }) => {
    if (value) hold.home()
    control.hidden = !value
  })
  pane.addBinding(settings, 'colliders').on('change', ({ value }) => {
    if (shown) shown.lines.visible = value
  })

  stage.start((seconds) => {
    if (!world.isStarted) return
    hold.follow(seconds)
    pose()
    followGlass(seconds)
    world.update(seconds)
    if (shown?.all.visible) shown.contact.update()
  })
}

start().catch(failed)
