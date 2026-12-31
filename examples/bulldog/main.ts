// A bulldog with soft lips: a character of which a part is a soft body, as in a video of tissue on
// a character that a user of the engine asked about. What it takes, with the engine's `World` alone:
//
//   bones     the head and the chest are kinematic bodies: the page says where they are and how
//             they are turned, at every frame, as an animation would
//   flesh     each lip is a `SoftBody` with the closed surface of the lip as its shape, held by the
//             head with `pin(…, head)`, where it is inside it
//   weight    the model is drawn with its lips already hanging: ./lips.ts finds the shape they have
//             with no weight, which hangs as the drawing
//   skin      one mesh, drawn on the bones where it is hard and on the lips where it is soft
//             (./drawing.ts)
//
// What happens to the dog is in ./moves.ts. The model is in model/.

import { Body, Compound, Hull, requestGPUDevice, type SoftBody, World } from 'force-gpu'
import { BoxGeometry, CapsuleGeometry, Quaternion, Vector3 } from 'three'
import { Group, MeshStandardNodeMaterial } from 'three/webgpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { checked } from '../kit/check.js'
import { grabWith } from '../kit/grab.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage } from '../kit/stage.js'
import { buffersOf, glass, light, loadDog, type OnLip, onBody, skinMesh } from './drawing.js'
import { inHead, lipBody, mirrored, nodesOf, type Rest, restOf } from './lips.js'
import { MOVES, type Pose, still } from './moves.js'

const settings = {
  // which of the moves is played again and again, also as ?move=2 in the address; -1: one after the other
  move: Number(new URLSearchParams(location.search).get('move') ?? -1),
  stiffness: 10, // of the lips, in kilopascals: at 8 they swing far, at 60 they only tremble; at 6 one got stuck
  damping: 0.3, // how fast their wobble dies, 0 to 1
  speed: 1, // of the time of the scene: 0.25 is slow motion
  hanging: true, // the drawn lips hang already; false: taken as they are with no weight, they hang twice
  fur: false, // the colors of a dog in place of the checks
}

// Places of the model, in meters: x to the dog's left, y up, z where it looks.
const MIDDLE = new Vector3(0, -0.3, -0.05) // what the whole dog turns about
const NECK = new Vector3(0, -0.35, -0.15) // what the head turns about
const HEAD = new Vector3(0, 0.1, 0) // the middle of the ball that is the bone of the head
const CHEST = new Vector3(0, -0.75, -0.2)
const PLATE = [1.1, 1.1, 0.04] as const
const SETTLE = 90 // steps: 1.5 s
const ARM = { radius: 0.085, length: 0.9 }

/** Points of an ellipsoid, for a hull around them: the engine keeps 32 of a hull. */
function egg(center: readonly number[], half: readonly number[]): number[] {
  const points: number[] = []
  for (let ring = -1; ring <= 1; ring++) {
    for (let k = 0; k < 9; k++) {
      const [a, b] = [((k + ring / 2) * 2 * Math.PI) / 9, ring * 0.7]
      const unit = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)]
      points.push(...unit.map((v, i) => center[i] + half[i] * v))
    }
  }
  return points
}

/** What the lips fall on: the jaw, which goes with the head, and the neck, with the chest. */
const JAW = new Hull(egg([0, -0.31, 0.29], [0.18, 0.085, 0.18]))
const THROAT = new Compound([
  { shape: { capsule: [0.35, 0.35] }, position: [0, -0.6, -0.2] },
  { shape: { ball: 0.33 }, position: [0, -0.95, 0.02] },
])

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  const dog = await loadDog()
  const world = new World({ device })

  // The bones, and what the lips meet. Kinematic: nothing pushes them.
  const bone = (at: Vector3) =>
    new Body({ type: 'kinematic', shape: { ball: 0.12 }, position: at.toArray() })
  const head = { body: bone(HEAD), at: HEAD }
  const chest = { body: bone(CHEST), at: CHEST }
  const jaw = new Body({ type: 'kinematic', shape: { hull: JAW } })
  const throat = new Body({ type: 'kinematic', shape: { compound: THROAT } })
  const plate = new Body({ type: 'kinematic', shape: { box: [...PLATE] } })
  const arms = [0, 1].map(
    () => new Body({ type: 'kinematic', shape: { capsule: [ARM.radius, ARM.length] } }),
  )

  // The points of the skin that go with the left lip, and with the right one.
  const positions = dog.skin.getAttribute('position')
  const softness = dog.skin.getAttribute('dog')
  const sides = [1, -1].map((side) =>
    [...Array(positions.count).keys()].filter(
      (i) => softness.getX(i) > 0 && positions.getX(i) * side > 0,
    ),
  )
  const lipSurface = Float32Array.from(dog.lip.getAttribute('position').array)
  const lipIndices = dog.lip.index?.array ?? []
  // both sides are looked for as the left one: the model is the same in a mirror
  const drawn = sides.map((side, s) =>
    Float32Array.from(
      side.flatMap((i) => [
        positions.getX(i) * (s === 0 ? 1 : -1),
        positions.getY(i),
        positions.getZ(i),
      ]),
    ),
  )

  let onLips: OnLip
  let rest: Rest | undefined
  let restFor = -1 // the stiffness it was found for

  const at = new Vector3()
  const turn = new Quaternion()
  const wholeTurn = new Quaternion()
  const tell = (body: Body, pose: Pose) => {
    body.moveTo(pose.position.toArray())
    body.turnTo(pose.turn.toArray())
  }
  /** A place of the model, with the chest where the scene has it, and with the head turned. */
  const place = (body: Body, from: Vector3, own: Quaternion, withHead: boolean) => {
    at.copy(from)
    turn.copy(own)
    if (withHead) {
      at.sub(NECK).applyQuaternion(scene.head).add(NECK)
      turn.premultiply(scene.head)
    }
    at.sub(MIDDLE).applyQuaternion(wholeTurn).add(MIDDLE).add(scene.chest.position)
    turn.premultiply(wholeTurn)
    body.moveTo(at.toArray())
    body.turnTo(turn.toArray())
  }
  const NOT_TURNED = new Quaternion()
  // a hull and a compound are where their center of mass is, along axes of their own
  const frame = (shape: Hull | Compound) => ({
    at: new Vector3(...shape.center),
    turn: new Quaternion(...shape.turn),
  })
  const [inJaw, inThroat] = [frame(JAW), frame(THROAT)]

  // The moves, one after the other.
  let scene = still()
  let time = 0
  let playing = Math.max(settings.move, 0)
  const play = (seconds: number) => {
    time += seconds
    if (time > MOVES[playing].lasts) {
      time = 0
      playing = settings.move >= 0 ? settings.move : (playing + 1) % MOVES.length
    }
    pose()
  }
  const pose = () => {
    scene = still()
    MOVES[playing].at(time, scene)
    wholeTurn.copy(scene.chest.turn)
    place(head.body, HEAD, NOT_TURNED, true)
    place(jaw, inJaw.at, inJaw.turn, true)
    place(chest.body, CHEST, NOT_TURNED, false)
    place(throat, inThroat.at, inThroat.turn, false)
    tell(plate, scene.plate)
    for (const [k, arm] of arms.entries()) tell(arm, scene.arms[k])
  }

  const build = async () => {
    const wanted = settings.hanging ? settings.stiffness : 0
    if (!rest || restFor !== wanted) {
      const points = new Float32Array(drawn[0].length + drawn[1].length)
      points.set(drawn[0])
      points.set(drawn[1], drawn[0].length)
      rest = settings.hanging
        ? await restOf(device, lipSurface, lipIndices, points, settings)
        : { surface: lipSurface, indices: lipIndices, points, off: [] }
      restFor = wanted
    }
    world.clear()
    time = 0
    pose()
    for (const body of [head.body, chest.body, jaw, throat, plate, ...arms]) world.add(body)
    const lips = [rest, mirrored(rest)].map((side) =>
      world.add(lipBody(side, settings).pin(inHead, head.body)),
    )
    await world.init()
    world.run(SETTLE) // they start with no weight in them, and hang as they are drawn
    onLips = await skinOn(lips, rest)
  }

  /** Ties the points of the skin to the two lips, which hang now as they are drawn. */
  const skinOn = async (lips: SoftBody[], { points }: Rest): Promise<OnLip> => {
    const nodes = await nodesOf(world)
    const normals = dog.skin.getAttribute('normal')
    const on: OnLip = {
      nodes: new Float32Array(positions.count * 4),
      weights: new Float32Array(positions.count * 4),
      normals: Float32Array.from(normals.array),
    }
    for (const [s, side] of sides.entries()) {
      const mine = points.slice(
        s === 0 ? 0 : drawn[0].length,
        s === 0 ? drawn[0].length : undefined,
      )
      if (s === 1) for (let i = 0; i < mine.length; i += 3) mine[i] *= -1
      const skin = lips[s].skin(mine)
      for (const [k, i] of side.entries()) {
        on.nodes.set(skin.nodes.subarray(k * 4, k * 4 + 4), i * 4)
        on.weights.set(skin.weights.subarray(k * 4, k * 4 + 4), i * 4)
        // The normal is known where the lip hangs: undone by how the lip is bent there, it is the
        // one with no weight. A node has where it is, then the three columns of that bend.
        if (!settings.hanging) continue // the drawing is the shape with no weight
        const drawnNormal = [normals.getX(i), normals.getY(i), normals.getZ(i)]
        const normal = [0, 0, 0]
        for (let c = k * 4; c < k * 4 + 4; c++) {
          for (let column = 0; column < 3; column++) {
            for (let axis = 0; axis < 3; axis++) {
              const bend = nodes[skin.nodes[c] * 16 + 4 + column * 4 + axis]
              normal[column] += skin.weights[c] * bend * drawnNormal[axis]
            }
          }
        }
        const long = Math.hypot(...normal) || 1
        on.normals.set(
          normal.map((v) => v / long),
          i * 3,
        )
      }
    }
    return on
  }

  await build()
  if (await checked(world, play)) return

  const stage = await makeStage(device, { particles: true })
  light(stage.view, stage.renderer)
  stage.look([0, -0.3, 0], [0.9, -0.05, 2.9])
  const black = new MeshStandardNodeMaterial({ color: 0x0b0806, roughness: 0.08 })
  const ivory = new MeshStandardNodeMaterial({ color: 0xd8cdb4, roughness: 0.35 })
  let shown = new Group()
  /** The dog and the glass, on the buffers the world has now: `init` makes them anew. */
  const draw = () => {
    stage.view.remove(shown)
    shown = new Group()
    const buffers = buffersOf(stage.renderer, world)
    const { mesh, plain } = skinMesh(buffers, dog.skin, head, chest, onLips)
    plain.value = settings.fur ? 1 : 0
    fur = plain
    shown.add(mesh)
    shown.add(onBody(buffers, head.body, dog.eyes, black, HEAD))
    shown.add(onBody(buffers, head.body, dog.teeth, ivory, HEAD))
    shown.add(onBody(buffers, plate, new BoxGeometry(...PLATE), glass()))
    const arm = new CapsuleGeometry(ARM.radius, ARM.length, 12, 32)
    for (const body of arms) shown.add(onBody(buffers, body, arm, glass()))
    stage.view.add(shown)
  }
  let fur = { value: 0 }
  draw()
  document.body.dataset.ready = 'yes'
  grabWith(stage, world) // the pointer pulls a lip

  const note = document.querySelector<HTMLElement>('#note')
  const again = oneAtATime(async () => {
    if (note) note.hidden = false // looking for the lips with no weight takes a second or two
    await build()
    draw()
    if (note) note.hidden = true
  }, showError)
  if (note) note.hidden = true

  const pane = new Pane({ title: 'A bulldog', expanded: window.innerWidth >= 600 })
  const options = Object.fromEntries([['all of them', -1], ...MOVES.map((m, i) => [m.name, i])])
  pane.addBinding(settings, 'move', { options }).on('change', ({ value }) => {
    playing = Math.max(value, 0)
    time = 0
  })
  pane.addBinding(settings, 'speed', { min: 0, max: 1, step: 0.05 })
  pane.addBinding(settings, 'fur').on('change', ({ value }) => {
    fur.value = value ? 1 : 0
  })
  const onLast = (event: { last?: boolean }) => {
    if (event.last) again()
  }
  pane
    .addBinding(settings, 'stiffness', { label: 'stiffness (kPa)', min: 8, max: 60, step: 1 })
    .on('change', onLast)
  pane.addBinding(settings, 'damping', { min: 0, max: 0.9, step: 0.05 }).on('change', onLast)
  pane.addBinding(settings, 'hanging', { label: 'drawn hanging' }).on('change', onLast)

  stage.start((seconds) => {
    if (!world.isStarted) return
    play(seconds * settings.speed)
    world.update(seconds * settings.speed)
  })
}

start().catch(showError)
