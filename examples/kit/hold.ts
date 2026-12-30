// The pointer holds a rigid body, with a joint: a spring between the place it was taken at and a body
// nobody sees, which follows the pointer on a plane that faces the camera. The engine says
// nothing of which body a ray meets, so it is found here: the bodies are read back once, when the
// pointer goes down, and the ray is tried against each. Pressing where there is none turns the
// camera, as before; on a phone one finger holds and two turn the camera.

import {
  BODY_FLOATS,
  Body,
  type BodyShape,
  Joint,
  type Quat,
  type Vec3,
  type World,
} from 'force-gpu'
import { Plane, Quaternion, Raycaster, Vector2, Vector3 } from 'three/webgpu'
import type { Stage } from './stage.js'

const MOVE = 0.35 // the part of the way to the pointer the place covers in a frame
const AWAY = [0, 5000, 0] as const

export interface Holding {
  /** Adds the body the pointer moves to a world: before every `init`. */
  join(world: World): void
  /** Moves it: call it before `update`. */
  move(): void
  /** What is held now, and nothing when nothing is. */
  readonly body: Body | undefined
}

/** `among`: the bodies that can be held. `frequency`: how stiff the spring is, in Hz. */
export function holdWith(
  stage: Stage,
  world: World,
  among: () => readonly Body[],
  { frequency = 5 } = {},
): Holding {
  const canvas = stage.renderer.domElement
  const raycaster = new Raycaster()
  const screen = new Vector2()
  const plane = new Plane()
  const aim = new Vector3()
  const at = new Vector3()
  let finger: Body | undefined
  let held: { body: Body; joint: Joint } | undefined
  let pressing: number | undefined // the pointer that pressed, by its pointerId

  const aimAt = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect()
    screen.set(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      -((event.clientY - box.top) / box.height) * 2 + 1,
    )
    raycaster.setFromCamera(screen, stage.camera)
  }
  const letGo = () => {
    // the joint is no more if its body left the world meanwhile, or the world was cleared
    if (held && held.joint.index >= 0 && world.isStarted) world.remove(held.joint)
    held = undefined
    pressing = undefined
    stage.orbit.enabled = true
    canvas.style.cursor = ''
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (pressing !== undefined || !world.isStarted || !finger) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    pressing = event.pointerId
    aimAt(event)
    const { origin, direction } = raycaster.ray.clone()
    // The camera starts turning meanwhile, as with any press: once the pointer holds, it stops.
    readBodies(world).then((rows) => {
      if (pressing !== event.pointerId || !rows || !finger) return
      let nearest = Number.POSITIVE_INFINITY
      let body: Body | undefined
      for (const each of among()) {
        if (each.index < 0) continue
        const row = rows.subarray(each.index * BODY_FLOATS, (each.index + 1) * BODY_FLOATS)
        const far = meets(each.shape, row, origin, direction)
        if (far < nearest) {
          nearest = far
          body = each
        }
      }
      if (!body) {
        pressing = undefined
        return
      }
      at.copy(direction).multiplyScalar(nearest).add(origin)
      aim.copy(at)
      plane.setFromNormalAndCoplanarPoint(stage.camera.getWorldDirection(new Vector3()), at)
      finger.place(at.toArray())
      const place = at.toArray() as Vec3
      const joint = new Joint({
        type: 'distance',
        a: finger,
        b: body,
        from: place,
        to: place,
        spring: { frequency, damping: 1, to: 0 },
      })
      world.add(joint)
      held = { body, joint }
      stage.orbit.enabled = false
      canvas.style.cursor = 'grabbing'
    })
  })
  canvas.addEventListener('pointermove', (event) => {
    if (!held || event.pointerId !== pressing) return
    aimAt(event)
    // a ray that misses the plane leaves the place where it is
    raycaster.ray.intersectPlane(plane, aim)
  })
  // The pointer may be let go anywhere, also outside the canvas.
  for (const type of ['pointerup', 'pointercancel'] as const) {
    window.addEventListener(type, (event) => {
      if (event.pointerId === pressing) letGo()
    })
  }

  return {
    join(into) {
      held = undefined
      finger = into.add(new Body({ type: 'kinematic', shape: { ball: 0.001 }, position: AWAY }))
    },
    move() {
      if (!held || !finger) return
      if (held.joint.index < 0) return letGo()
      at.lerp(aim, MOVE)
      finger.moveTo(at.toArray())
    },
    get body() {
      return held?.body
    },
  }
}

/** The rows of the bodies as the GPU has them now. */
async function readBodies(world: World): Promise<Float32Array | undefined> {
  const { device, bodyBuffer, bodyCount } = world
  if (bodyCount === 0) return undefined
  const size = bodyCount * BODY_FLOATS * 4
  const copy = device.createBuffer({
    size,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  const encoder = device.createCommandEncoder()
  encoder.copyBufferToBuffer(bodyBuffer, 0, copy, 0, size)
  device.queue.submit([encoder.finish()])
  await copy.mapAsync(GPUMapMode.READ)
  const rows = new Float32Array(copy.getMappedRange().slice(0))
  copy.destroy()
  return rows
}

/** How far along a ray it meets a body, in meters; no end if it does not. A hull counts as its box. */
function meets(shape: BodyShape, row: Float32Array, from: Vector3, way: Vector3): number {
  const turn = new Quaternion(...row.subarray(4, 8)).invert()
  // the ray as the body sees it
  const origin = from
    .clone()
    .sub(new Vector3(...row.subarray(0, 3)))
    .applyQuaternion(turn)
  const direction = way.clone().applyQuaternion(turn)
  if (!('compound' in shape)) {
    return meetsPart(shape, row.subarray(16, 19) as unknown as Vec3, origin, direction)
  }
  let nearest = Number.POSITIVE_INFINITY
  for (const part of shape.compound.parts) {
    const back = new Quaternion(...(part.turn as Quat)).invert()
    const start = origin
      .clone()
      .sub(new Vector3(...part.position))
      .applyQuaternion(back)
    const half: Vec3 = 'box' in part.shape ? (part.shape.box.map((v) => v / 2) as never) : [0, 0, 0]
    nearest = Math.min(
      nearest,
      meetsPart(part.shape, half, start, direction.clone().applyQuaternion(back)),
    )
  }
  return nearest
}

/** The same for one shape around the origin: `half` is half its sizes, for a box. */
function meetsPart(shape: BodyShape, half: Vec3, from: Vector3, way: Vector3): number {
  if ('ball' in shape || 'capsule' in shape) {
    const [radius, length] = 'ball' in shape ? [shape.ball, 0] : shape.capsule
    // walked: from where the ray is, as far as the shape surely is, a few times (sphere tracing)
    const p = from.clone()
    let far = 0
    for (let k = 0; k < 40; k++) {
      const y = Math.min(Math.max(p.y, -length / 2), length / 2)
      const gap = Math.hypot(p.x, p.y - y, p.z) - radius
      if (gap < 0.0005) return far
      far += gap
      if (far > 1000) break
      p.addScaledVector(way, gap)
    }
    return Number.POSITIVE_INFINITY
  }
  // a box: where the ray enters and leaves the slab between each pair of its faces
  let enters = 0
  let leaves = Number.POSITIVE_INFINITY
  for (const [o, d, h] of [
    [from.x, way.x, half[0]],
    [from.y, way.y, half[1]],
    [from.z, way.z, half[2]],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(o) > h) return Number.POSITIVE_INFINITY
      continue
    }
    const [one, other] = [(-h - o) / d, (h - o) / d]
    enters = Math.max(enters, Math.min(one, other))
    leaves = Math.min(leaves, Math.max(one, other))
  }
  return enters <= leaves ? enters : Number.POSITIVE_INFINITY
}
