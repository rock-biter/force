// The pointer on the mannequin: dragging it moves it or turns it, dragging beside it turns the
// camera. Where the pointer wants the mannequin is a target; the mannequin follows it a little
// late, and smoothly, as a hand would move it: a mouse goes by jumps, and flesh feels every one.

import {
  type BufferGeometry,
  Mesh,
  Plane,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
} from 'three/webgpu'
import type { Stage } from '../kit/stage.js'

const LATE = 1 / 30 // seconds, twice: how far behind the pointer the mannequin is
const TURN = 0.008 // radians a pixel
// Flesh goes one of its cells a substep at most: 1.8 cm, 120 times a second, so 2.16 m/s.
const FASTEST = 2.1 // meters a second
const FASTEST_TURN = 13 // radians a second: as fast as that 16 cm from the middle

export interface Hold {
  /** Where the mannequin is, and how it is turned: read after `follow`. */
  readonly position: Vector3
  readonly turn: Quaternion
  /** What the left button or a finger does; the right button, or Shift, does the other. */
  turns: boolean
  /** Moves it on by some seconds, towards where the pointer wants it. */
  follow(seconds: number): void
  /** Back to where it started, as if the pointer took it there. */
  home(): void
  /** There at once. */
  stand(): void
}

/** A pose that another one follows. */
const pose = () => ({ position: new Vector3(), turn: new Quaternion() })

/** `shape`: the mannequin as it is drawn, for the pointer to meet. */
export function holdWith(shape: () => BufferGeometry): Hold & { on(stage: Stage): void } {
  const wanted = pose()
  const between = pose()
  const now = pose()
  const before = new Vector3()

  const follow = (seconds: number) => {
    const part = 1 - Math.exp(-seconds / LATE)
    between.position.lerp(wanted.position, part)
    between.turn.slerp(wanted.turn, part)
    before.copy(now.position)
    now.position.lerp(between.position, part)
    const step = now.position.distanceTo(before)
    const most = FASTEST * seconds
    if (step > most) now.position.lerpVectors(before, now.position, most / step)
    const angle = now.turn.angleTo(between.turn)
    now.turn.slerp(between.turn, Math.min(part, (FASTEST_TURN * seconds) / Math.max(angle, 1e-6)))
  }

  const hold = {
    position: now.position,
    turn: now.turn,
    turns: false,
    follow,
    home: () => {
      wanted.position.set(0, 0, 0)
      wanted.turn.identity()
    },
    stand: () => {
      for (const { position, turn } of [wanted, between, now]) {
        position.set(0, 0, 0)
        turn.identity()
      }
    },
    on: (stage: Stage) => listen(stage, shape, hold, wanted, now),
  }
  return hold
}

function listen(
  { renderer, camera, orbit }: Stage,
  shape: () => BufferGeometry,
  hold: Hold,
  wanted: { position: Vector3; turn: Quaternion },
  now: { position: Vector3; turn: Quaternion },
): void {
  const canvas = renderer.domElement
  const raycaster = new Raycaster()
  const screen = new Vector2()
  const plane = new Plane()
  const at = new Vector3()
  const from = new Vector3() // from the point that was taken to the middle of the mannequin
  const quarter = new Quaternion()
  const UP = new Vector3(0, 1, 0)
  let holding: number | undefined // the pointer that pressed, by its pointerId
  let turning = false

  const aimAt = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect()
    screen.set(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      -((event.clientY - box.top) / box.height) * 2 + 1,
    )
    raycaster.setFromCamera(screen, camera)
    return raycaster.ray
  }
  const solid = new Mesh(shape()) // never drawn
  /** Where the pointer's ray meets the mannequin; its flesh is taken as it is at rest. */
  const meets = (event: PointerEvent): Vector3 | undefined => {
    aimAt(event)
    solid.geometry = shape()
    solid.position.copy(now.position)
    solid.quaternion.copy(now.turn)
    solid.updateMatrixWorld()
    return raycaster.intersectObject(solid)[0]?.point
  }

  // Before the camera's own listener, which looks at `enabled` first.
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (holding !== undefined) return
      const point = meets(event)
      if (!point) return
      holding = event.pointerId
      orbit.enabled = false
      turning = hold.turns !== (event.button === 2 || event.shiftKey)
      canvas.setPointerCapture(event.pointerId)
      plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(at), point)
      from.copy(now.position).sub(point)
      canvas.style.cursor = 'grabbing'
    },
    { capture: true },
  )
  canvas.addEventListener('pointermove', (event) => {
    if (holding === undefined) {
      // a mouse sees what it can take
      if (event.pointerType === 'mouse') canvas.style.cursor = meets(event) ? 'grab' : ''
      return
    }
    if (event.pointerId !== holding) return
    if (turning) {
      const right = at.setFromMatrixColumn(camera.matrixWorld, 0)
      wanted.turn.premultiply(quarter.setFromAxisAngle(right, event.movementY * TURN))
      wanted.turn.premultiply(quarter.setFromAxisAngle(UP, event.movementX * TURN)).normalize()
    } else if (aimAt(event).intersectPlane(plane, at)) {
      wanted.position.copy(at).add(from)
    }
  })
  const letGo = (event: PointerEvent) => {
    if (event.pointerId !== holding) return
    holding = undefined
    orbit.enabled = true
    canvas.style.cursor = ''
  }
  canvas.addEventListener('pointerup', letGo)
  canvas.addEventListener('pointercancel', letGo)
  canvas.addEventListener('contextmenu', (event) => event.preventDefault())
}
