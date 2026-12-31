// What happens to the dog, as time goes by: where its chest and its head are, and the glass that
// presses its lips. The tests of a video of soft tissue on a character: sway, lean, be pressed.
// Each move is a function of its own time, in seconds, and starts and ends with the dog at rest.

import { Euler, Quaternion, Vector3 } from 'three'

/** Where a thing is and how it is turned. */
export interface Pose {
  position: Vector3
  turn: Quaternion
}

/** Everything that moves by the page's hand. */
export interface Scene {
  /** How the whole dog is moved and turned, about its middle. */
  chest: Pose
  /** How the head is turned on the neck. */
  head: Quaternion
  plate: Pose
  arms: [Pose, Pose]
}

export interface Move {
  name: string
  lasts: number // seconds
  at(time: number, scene: Scene): void
}

/** Where the glass waits when it is not used, in meters from the dog: out of the picture. */
const AWAY = 2.6
const BELOW = 2.2 // the plate also this far down
const RIGHT = Math.PI / 2

/** 0 before `a`, 1 after `b`, smooth between: GLSL's smoothstep, with its speed smooth too. */
export const ease = (a: number, b: number, t: number): number => {
  const x = Math.min(Math.max((t - a) / (b - a), 0), 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}
/** Up from `a` to `b`, there, and down from `c` to `d`. */
const between = (a: number, b: number, c: number, d: number, t: number) =>
  ease(a, b, t) - ease(c, d, t)

const euler = new Euler()
const turned = (turn: Quaternion, x: number, y: number, z: number) =>
  turn.setFromEuler(euler.set(x, y, z))

/** The scene with the dog at rest and the glass away. */
export function still(): Scene {
  const pose = (x: number, y: number, z: number) => ({
    position: new Vector3(x, y, z),
    turn: new Quaternion(),
  })
  return {
    chest: pose(0, 0, 0),
    head: new Quaternion(),
    plate: pose(0, -BELOW, AWAY),
    arms: [pose(AWAY, -0.3, 0.45), pose(-AWAY, -0.3, 0.45)],
  }
}

const facing = new Vector3()
/**
 * The plate, square to the direction (yaw, pitch) in radians: at `near` 0 it waits, at 1 it is `far`
 * from the origin. It comes up first, then only forward: it must not drag the lips up as it lands.
 */
function plateAt(
  scene: Scene,
  yaw: number,
  pitch: number,
  near: number,
  far: number,
  slide = 0,
): void {
  turned(scene.plate.turn, 0, 0, 0)
  euler.set(-pitch, yaw, 0, 'YXZ')
  scene.plate.turn.setFromEuler(euler)
  euler.order = 'XYZ'
  facing.set(0, 0, 1).applyQuaternion(scene.plate.turn)
  scene.plate.position.copy(facing).multiplyScalar(AWAY + (far - AWAY) * near)
  scene.plate.position.y -= BELOW * (1 - ease(0, 0.8, near))
  // up and down along itself
  facing.set(0, 1, 0).applyQuaternion(scene.plate.turn)
  scene.plate.position.addScaledVector(facing, slide - 0.05)
}

export const MOVES: Move[] = [
  {
    name: 'shakes its head',
    lasts: 8,
    at(t, scene) {
      // as a wet dog does: a roll about the way it looks, faster and faster, then nothing
      const much = between(0.3, 1.3, 3.4, 4.1, t)
      const roll = 0.55 * much * Math.sin(2 * Math.PI * 1.9 * t)
      turned(scene.head, 0, 0.18 * much * Math.sin(2 * Math.PI * 1.9 * t - 0.8), roll)
    },
  },
  {
    name: 'looks down',
    lasts: 9.5,
    at(t, scene) {
      const down = between(0.3, 1.5, 6.6, 8, t)
      // turned to one side first, then down: the lips are seen as they hang
      euler.set(1.05 * down, -0.95 * down, 0, 'YXZ')
      scene.chest.turn.setFromEuler(euler)
      euler.order = 'XYZ'
      // and three hops while it is there
      scene.chest.position.y =
        0.1 * down + 0.12 * between(2.8, 3, 5.2, 5.4, t) * Math.sin(2 * Math.PI * 1.5 * t)
    },
  },
  {
    name: 'against a glass',
    lasts: 9,
    at(t, scene) {
      const near = between(0.2, 2, 6.4, 8.4, t)
      // up and down on the glass, which drags the lips along
      const slide = 0.13 * between(2.4, 2.8, 5.8, 6.2, t) * Math.sin(1.7 * Math.PI * (t - 2.4))
      plateAt(scene, 0, -0.17, near, 0.585, slide)
    },
  },
  {
    name: 'a glass from the side',
    lasts: 12,
    at(t, scene) {
      const first = between(0.2, 1.8, 3.6, 5.4, t)
      const second = between(6, 7.6, 9.4, 11.2, t)
      const side = t < 5.7 ? 1 : -1
      plateAt(scene, side * 0.72, -0.2, Math.max(first, second), 0.575)
    },
  },
  {
    name: 'two arms squeeze it',
    lasts: 11,
    at(t, scene) {
      const near = between(0.2, 1.8, 8, 9.8, t)
      const push = between(2, 3.2, 6.6, 7.4, t)
      const up = between(3.6, 4.6, 5.6, 6.4, t)
      for (const [arm, side] of [
        [scene.arms[0], 1],
        [scene.arms[1], -1],
      ] as const) {
        const x = AWAY + (0.5 - AWAY) * near - 0.24 * push
        arm.position.set(side * x, -0.3 + 0.16 * up, 0.47)
        turned(arm.turn, RIGHT * 0.75, 0, side * 0.25)
      }
    },
  },
  {
    name: 'upside down',
    lasts: 10,
    at(t, scene) {
      turned(scene.chest.turn, 0, 0, Math.PI * (ease(0.3, 2, t) + ease(6.6, 8.3, t)))
      turned(scene.head, 0, 0.35 * between(3, 3.5, 5.5, 6, t) * Math.sin(3 * Math.PI * t), 0)
    },
  },
]
