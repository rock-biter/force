// A hand on the scene: a ball under the pointer, its center on the floor, that pushes what it
// meets. For the engine it is a kinematic body (decision 069): the page says where it goes, and
// nothing in the simulation stops it. Drawn as the upper half of a yellow ball.
//
// A mouse pushes while it hovers with no button down, since dragging turns the camera; a finger
// pushes while it is the only one on the screen, and two fingers turn the camera. The ball
// does not jump to the pointer: at each step it covers a part of the way, and it grows from
// nothing, so that it pushes things and does not throw them.

import { Body, type World } from 'force-gpu'
import { normalView, vec3 } from 'three/tsl'
import {
  Color,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicNodeMaterial,
  Plane,
  Raycaster,
  SphereGeometry,
  TOUCH,
  Vector2,
  Vector3,
} from 'three/webgpu'
import { shade } from '../debug/particles.js'
import type { Stage } from './stage.js'

const STEP = 1 / 60 // seconds
// As on the page of a gravity toward a point, which the user found right, and as fast as on the old
// pages of particles: 0.2 of the way and 8 m/s, from the old page of crates, left the ball behind
// the pointer.
const FOLLOW = 0.5 // the part of the way to the pointer the ball covers in a step, by default
const SPEED = 30 // m/s at most, by default
const GROWTH = 4 // m/s: how fast the ball grows from nothing, and shrinks back
/** Where the body waits until it is wanted, as small as nothing. */
const AWAY = [0, 5000, 0] as const

export interface Hand {
  /** How large the ball is when it is there, in meters: a panel may change it. */
  radius: number
  /**
   * Adds the hand to a world, as a kinematic body, before `init`: after the bodies of the scene,
   * and again after every `world.clear()`. A contact is kept by the body added first of the two,
   * which has room for 20 neighbours: the hand comes last so that it is never the one.
   */
  join(world: World): void
  /** Moves the hand toward the pointer for a frame of so many seconds: call it before `update`. */
  move(seconds: number): void
}

/**
 * `through`: a point, in meters, for a scene with no floor: the ball then follows the pointer on
 * the plane that faces the camera through that point, and is drawn whole. `follow` and `speed`:
 * the part of the way to the pointer the ball covers in a step, and how fast it goes at most, in
 * m/s, for a scene where the pointer covers more ground. `height`: the ball follows the pointer on
 * a level plane that high, to reach what hangs, and is drawn whole. `color`: its color. `on`:
 * for a ground with hills, how high it is at x and z, in meters, and nothing where it does not
 * reach: the ball then follows the pointer over the ground, its center always on it, and is
 * drawn whole.
 */
export function makeHand(
  stage: Stage,
  radius = 1,
  through?: readonly [number, number, number],
  {
    follow = FOLLOW,
    speed = SPEED,
    height = 0,
    color = 0xf2c200,
    on: heightAt,
  }: {
    follow?: number
    speed?: number
    height?: number
    color?: number
    on?: (x: number, z: number) => number | undefined
  } = {},
): Hand {
  const { renderer, camera, view } = stage
  const aim = new Vector2()
  let pointing = false
  let fingers = 0
  const canvas = renderer.domElement
  const point = (event: PointerEvent) => {
    aim.set(
      (event.clientX / window.innerWidth) * 2 - 1,
      -(event.clientY / window.innerHeight) * 2 + 1,
    )
  }
  // A finger pushes while it is the only one on the screen: two turn the camera.
  stage.orbit.touches = { ONE: null, TWO: TOUCH.DOLLY_ROTATE }
  canvas.addEventListener('pointerdown', (event) => {
    point(event)
    if (event.pointerType === 'mouse') pointing = false
    else pointing = ++fingers === 1
  })
  canvas.addEventListener('pointermove', (event) => {
    point(event)
    pointing = event.pointerType === 'mouse' ? event.buttons === 0 : fingers === 1
  })
  const lift = (event: PointerEvent) => {
    point(event)
    if (event.pointerType === 'mouse') pointing = event.type === 'pointerup'
    else {
      fingers = Math.max(fingers - 1, 0)
      pointing = false
    }
  }
  canvas.addEventListener('pointerup', lift)
  canvas.addEventListener('pointercancel', lift)
  canvas.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') pointing = false
  })
  const raycaster = new Raycaster()
  const floor = new Plane(new Vector3(0, 1, 0), -height)
  const center = through && new Vector3(...through)
  const facing = new Vector3()
  const hit = new Vector3()

  const look = new MeshBasicNodeMaterial()
  // the numbers of the hex as they are, as the yellow was written before: not turned to linear
  const tint = new Color().setHex(color, LinearSRGBColorSpace)
  look.colorNode = vec3(tint.r, tint.g, tint.b).mul(shade(normalView).diffuse)
  // its upper half, on a floor; the whole of it, in the air
  const mesh = new Mesh(
    through || height > 0 || heightAt
      ? new SphereGeometry(1, 48, 24)
      : new SphereGeometry(1, 48, 12, 0, 2 * Math.PI, 0, Math.PI / 2),
    look,
  )
  mesh.visible = false
  view.add(mesh)

  /**
   * Where the pointer's ray meets a ground with hills: it is walked a quarter of a meter at a
   * time until it is under the ground, then the last stretch is halved a few times. As a ray
   * marched over a height map in a fragment shader.
   */
  const meetGround = (heightOf: (x: number, z: number) => number | undefined): boolean => {
    const { origin, direction } = raycaster.ray
    const under = (t: number) => {
      const h = heightOf(origin.x + direction.x * t, origin.z + direction.z * t)
      return h !== undefined && origin.y + direction.y * t < h
    }
    const STRIDE = 0.25 // meters
    for (let t = STRIDE; t < 400; t += STRIDE) {
      if (!under(t)) continue
      let above = t - STRIDE
      let below = t
      for (let k = 0; k < 10; k++) {
        const middle = (above + below) / 2
        if (under(middle)) below = middle
        else above = middle
      }
      hit.copy(direction).multiplyScalar(below).add(origin)
      return true
    }
    return false
  }

  const ball = { x: 0, y: 0, z: 0, radius: 0 }
  let body: Body | undefined
  let shown = false // whether the body is where the ball is, or away

  return {
    radius,
    join(world) {
      body = world.add(new Body({ type: 'kinematic', shape: { ball: 0.001 }, position: AWAY }))
      shown = false
      ball.radius = 0
    },
    move(seconds) {
      raycaster.setFromCamera(aim, camera)
      // the plane the ball moves on: the floor, or the one that faces the camera through the point
      if (center) floor.setFromNormalAndCoplanarPoint(camera.getWorldDirection(facing), center)
      const on =
        pointing &&
        (heightAt ? meetGround(heightAt) : raycaster.ray.intersectPlane(floor, hit) !== null)
      if (on && ball.radius === 0) {
        ball.x = hit.x
        ball.y = hit.y
        ball.z = hit.z
      }
      // as many small moves as the steps the frame is worth
      for (let k = 0; k < Math.max(1, Math.round(seconds / STEP)); k++) {
        if (on) {
          const far = Math.hypot(hit.x - ball.x, hit.y - ball.y, hit.z - ball.z)
          const part = far > 0 ? Math.min(follow, (speed * STEP) / far) : 0
          ball.x += (hit.x - ball.x) * part
          ball.y += (hit.y - ball.y) * part
          ball.z += (hit.z - ball.z) * part
        }
        // over a ground with hills the center stays on it all the way, not on the straight line
        // to where the pointer is
        if (heightAt) ball.y = heightAt(ball.x, ball.z) ?? ball.y
        const change = (on ? this.radius : 0) - ball.radius
        ball.radius += Math.min(Math.max(change, -GROWTH * STEP), GROWTH * STEP)
      }
      mesh.visible = ball.radius > 0
      mesh.scale.setScalar(Math.max(ball.radius, 0.001))
      mesh.position.set(ball.x, ball.y, ball.z)
      if (!body) return
      // The body: where the ball is and as large, or away. Coming from nowhere it does not
      // travel there: it is put there.
      if (ball.radius > 0) {
        body.reshape({ ball: ball.radius })
        if (shown) body.moveTo([ball.x, ball.y, ball.z])
        else body.place([ball.x, ball.y, ball.z])
      } else if (shown) {
        body.reshape({ ball: 0.001 })
        body.place(AWAY)
      }
      shown = ball.radius > 0
    },
  }
}
