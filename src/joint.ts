// Joints: what holds two rigid bodies together, or one to the world (decision 136). Made with `new`
// and given to a world with `world.add`, as everything else (decision 081). Where a joint is, is
// said once, in the world, as its bodies stand when it enters; the GPU works out what that is on
// each of them (`prepareJoints` in shaders/bodies-joints.wgsl), since only it knows where they are.

import type { Body, Vec3 } from './bodies.js'

/** What turns or moves a joint by itself: a wheel that runs, a door that closes. */
export interface Motor {
  /** How fast, in radians a second for a hinge, in meters a second for the others. */
  speed: number
  /**
   * Where to go, and stay: an angle in radians, or meters, counted as `limits` are. Without it
   * the motor goes on and on, and a speed below 0 goes the other way.
   */
  to?: number
  /** The most it pushes, in newtons; for a hinge the most it turns with, in newton meters. Default: no limit. */
  maxForce?: number
}

/** A spring in a joint: it pulls back to a place, and swings there until its damping stops it. */
export interface JointSpring {
  /** How many times a second it swings with what the joint holds: 1 is soft, 10 is stiff. */
  frequency: number
  /**
   * How fast the swing dies: 1 with no bounce, 0 as slowly as it can. Default: 0.5. The steps take
   * something too: at 0 a swing a second loses a tenth of its width in a second, ten a second all.
   */
  damping?: number
  /** Where it rests, counted as `limits` are. Default: where it is when the spring is given. */
  to?: number
}

/** What every joint has. */
interface JointBase {
  /** The body `b` is joined to. Without it, `b` is joined to the world. */
  a?: Body
  b: Body
  /**
   * Whether the two bodies can still touch each other. Default: no, since most joints hold two
   * things one inside the other; yes for a `distance`.
   */
  touch?: boolean
  /** The joint breaks if it must hold more than this, in newtons. Default: it never does. */
  breakForce?: number
  /** And if it must hold a turn of more than this, in newton meters. Default: it never does. */
  breakTorque?: number
}

/** What drives a joint with one way left free: one of the three, or none. */
interface Driven {
  motor?: Motor | false
  spring?: JointSpring | false
  /** How much what is free resists moving: newtons, or newton meters for a hinge. */
  friction?: number
}

/** Two points that stay together, while the bodies turn as they like: a link of a chain, a shoulder. */
export interface BallJointOptions extends JointBase {
  type: 'ball'
  /** Where, in the world. */
  at: Vec3
  /** The direction `cone` and `twist` are about: along the arm, for a shoulder. Default: up. */
  axis?: Vec3
  /** How far the axis can lean from where it starts, in radians. Default: as far as it likes. */
  cone?: number
  /** How far `b` can turn about the axis, from where it starts, in radians: `[-0.5, 0.5]`. */
  twist?: readonly [number, number]
  /** How much it resists turning, in newton meters. Default: 0. */
  friction?: number
}

/** Two points a length apart: a rod, a rope with no weight, a spring. */
export interface DistanceJointOptions extends JointBase, Driven {
  type: 'distance'
  /**
   * The point on `a`, or in the world, and the point on `b`, both as they are in the world.
   * Default: the centers of the two; with no `a`, `from` must be there.
   */
  from?: Vec3
  to?: Vec3
  /**
   * The shortest and the longest it can be, in meters: `[0, 2]` is a rope of 2 m. Default: as
   * long as it is when it enters, a rod; with a spring or a motor, any length.
   */
  limits?: readonly [number, number]
}

/** A turn about one axis: a door, a wheel. */
export interface HingeJointOptions extends JointBase, Driven {
  type: 'hinge'
  at: Vec3
  axis: Vec3
  /** How far `b` can turn from where it starts, in radians, thumb of the right hand along the axis. */
  limits?: readonly [number, number]
}

/** A move along one axis: a drawer, a lift. */
export interface SliderJointOptions extends JointBase, Driven {
  type: 'slider'
  /** Where the two are held, in the world. Default: the center of `b`. */
  at?: Vec3
  axis: Vec3
  /** How far `b` can go from where it starts, in meters. */
  limits?: readonly [number, number]
}

/** Two bodies held as they are, as if welded: for what must break, or be held for a while. */
export interface FixedJointOptions extends JointBase {
  type: 'fixed'
  /** Where the two are held, in the world. Default: the center of `b`. */
  at?: Vec3
}

export type JointOptions =
  | BallJointOptions
  | DistanceJointOptions
  | HingeJointOptions
  | SliderJointOptions
  | FixedJointOptions

/** How a joint is: what `Joint.read` gives. */
export interface JointReading {
  /**
   * What is free: the angle of a hinge, or the twist of a ball, from where it started, in
   * radians, past a whole turn if it made one; how far a slider went, how long a distance is, in
   * meters.
   */
  value: number
  /** How hard it holds the two together, in newtons, motor and spring among it. */
  force: number
  /** How hard it holds them from turning, in newton meters: for a ball, without its friction. */
  torque: number
}

/** What `Joint.set` changes while the world runs. */
export interface JointSettings extends Driven {
  limits?: readonly [number, number]
  cone?: number
  twist?: readonly [number, number]
  breakForce?: number
  breakTorque?: number
}

/** The parts of a joint that `set` can change by themselves, and where each is in its row. */
export type JointPart = 'limits' | 'cone' | 'drive' | 'breaks'
export const JOINT_PARTS: Record<JointPart, readonly [first: number, count: number]> = {
  limits: [20, 2],
  cone: [22, 1],
  drive: [23, 6],
  breaks: [29, 2],
}
/** The number that holds the flags of a joint. */
export const JOINT_FLAGS = 11
const ALL_PARTS: ReadonlySet<JointPart> = new Set(Object.keys(JOINT_PARTS) as JointPart[])

// Where the GPU keeps what a page can ask for, in a row.
const READ_FORCE = 32
const READ_VALUE = 35
const READ_TORQUE = 44
const READ_DRIVEN = 56

/** The kinds, as the shader numbers them. */
const KINDS = { ball: 0, distance: 1, hinge: 2, slider: 3, fixed: 4 } as const
export type JointType = keyof typeof KINDS

const NO_DRIVE = 0
const MOTOR = 1
const SPRING = 2
// The flags, as in the shader: those from AS_LONG on ask the GPU for something as it is then.
const TOUCHES = 1
const GOES_TO = 2
const AS_LONG = 4
const RESTS_HERE = 8
const FROM_CENTER = 16
const TO_CENTER = 32
/** In the table, no body and no joint. */
export const NO_JOINT = 0xffffffff
/** Farther than anything goes: for an end that is not there. */
const NEVER = 1e9

const positive = (name: string, value: number | undefined): void => {
  if (value !== undefined && !(value > 0)) {
    throw new RangeError(`${name} of a joint must be more than 0, got ${value}`)
  }
}
const notNegative = (name: string, value: number | undefined): void => {
  if (value !== undefined && !(value >= 0)) {
    throw new RangeError(`${name} of a joint must be 0 or more, got ${value}`)
  }
}

/** The quaternion that takes the X axis to `way`, of any length but 0. */
function frameAlong(way: Vec3): [number, number, number, number] {
  const length = Math.hypot(...way)
  if (!(length > 0 && Number.isFinite(length))) {
    throw new RangeError('an axis of length 0 says no direction')
  }
  const [x, y, z] = way.map((v) => v / length)
  // half way between X and the axis; straight back, a half turn about Z
  if (x < -0.999999) return [0, 0, 1, 0]
  const w = 1 + x
  const size = Math.hypot(w, y, z)
  return [0, -z / size, y / size, w / size]
}

/** What holds two bodies together. */
export class Joint {
  readonly type: JointType
  /** Its two bodies: `a` is not there for a joint to the world. */
  readonly a: Body | undefined
  readonly b: Body
  private options: JointOptions & JointSettings
  private slot = -1
  private told: ((parts: JointPart[]) => void) | undefined
  private ask: (() => Promise<Float32Array | undefined>) | undefined
  private isBroken = false

  /** @throws {RangeError} If a number cannot be, or it is given two of a motor, a spring and a friction. */
  constructor(options: JointOptions) {
    if (!(options.type in KINDS)) {
      throw new TypeError(
        `a joint is of type ${Object.keys(KINDS).join(', ')}: got ${options.type}`,
      )
    }
    if (!options.b) throw new TypeError('a joint needs the body it holds: b')
    if (options.a === options.b) throw new Error('a joint holds two bodies, not one to itself')
    this.type = options.type
    this.a = options.a
    this.b = options.b
    this.options = { ...options }
    if (this.type === 'ball' || this.type === 'hinge') {
      if (!(options as HingeJointOptions).at) {
        throw new TypeError(`a joint of type ${this.type} needs a place: at`)
      }
    }
    if (this.type === 'distance' && !this.a && !(options as DistanceJointOptions).from) {
      throw new TypeError('a distance to the world needs a place in it: from')
    }
    if ((this.type === 'hinge' || this.type === 'slider') && !(options as HingeJointOptions).axis) {
      throw new TypeError(`a joint of type ${this.type} needs an axis`)
    }
    this.check()
    this.write(new Float32Array(64)) // refuses at once what cannot be
  }

  /** Its row in the table of the world it is in, -1 while it is in none. */
  get index(): number {
    return this.slot
  }

  /**
   * Whether it broke, under `breakForce` or `breakTorque`. The world asks the GPU as it runs, so
   * it is known a few frames after. A broken joint holds nothing: take it out with `world.remove`,
   * and this is false again.
   */
  get broken(): boolean {
    return this.isBroken
  }

  /**
   * How it is now, read back from the GPU: a few milliseconds. Nothing if the joint is in no
   * world that runs, or left it meanwhile.
   */
  async read(): Promise<JointReading | undefined> {
    const row = await this.ask?.()
    if (!row) return undefined
    const at = (first: number) => Math.hypot(row[first], row[first + 1], row[first + 2])
    // what the motor, the friction or the spring holds, along what is free
    const driven = row[READ_DRIVEN]
    if (this.type === 'distance' || this.type === 'slider') row[READ_FORCE] += driven
    if (this.type === 'hinge') row[READ_TORQUE] += driven
    return { value: row[READ_VALUE], force: at(READ_FORCE), torque: at(READ_TORQUE) }
  }

  /**
   * Changes how it holds while the world runs, from the next step on: only what is given. `false`
   * takes away a motor or a spring, and `limits: undefined` the two ends. A `distance` with no
   * limits, no motor and no spring is a rod, as long as it is then. Its bodies wake.
   *
   * @throws {RangeError} If a number cannot be: then it stays as it was.
   */
  set(settings: JointSettings): void {
    const before = this.options
    const next = { ...before, ...settings }
    // one drive in place of another
    if (settings.motor) {
      if (!settings.spring) next.spring = undefined
      if (!settings.friction) next.friction = undefined
    }
    if (settings.spring) {
      if (!settings.motor) next.motor = undefined
      if (!settings.friction) next.friction = undefined
    }
    if (settings.friction) {
      if (!settings.motor) next.motor = undefined
      if (!settings.spring) next.spring = undefined
    }
    this.options = next
    try {
      this.check()
    } catch (error) {
      this.options = before
      throw error
    }
    const parts: JointPart[] = []
    const drives = 'motor' in settings || 'spring' in settings
    // a distance with no ends is a rod, but for one with a motor or a spring
    const rod = this.type === 'distance' && !(next as Driven & JointSettings).limits
    if ('limits' in settings || 'twist' in settings || (rod && drives)) parts.push('limits')
    if ('cone' in settings) parts.push('cone')
    if ('motor' in settings || 'spring' in settings || 'friction' in settings) parts.push('drive')
    if ('breakForce' in settings || 'breakTorque' in settings) parts.push('breaks')
    if (parts.length > 0) this.told?.(parts)
  }

  private check(): void {
    const { options } = this
    const { motor, spring, friction, limits, twist, cone, breakForce, breakTorque } = options as {
      motor?: Motor | false
      spring?: JointSpring | false
      friction?: number
    } & JointSettings
    if ([motor, spring, friction].filter(Boolean).length > 1) {
      throw new RangeError('a joint has a motor, a spring or a friction: one of the three')
    }
    if (this.type === 'fixed' && (motor || spring || friction || limits)) {
      throw new RangeError('a fixed joint leaves nothing free to drive or to limit')
    }
    if (this.type === 'ball' && (motor || spring || limits)) {
      throw new RangeError('a ball has a cone, a twist and a friction: no motor, spring or limits')
    }
    if (this.type !== 'ball' && (cone !== undefined || twist !== undefined)) {
      throw new RangeError(`a cone and a twist are of a ball, not of a ${this.type}`)
    }
    for (const ends of [limits, twist]) {
      if (ends && !(ends[0] <= ends[1])) {
        throw new RangeError(`the ends of a joint go from the lower to the higher, got ${ends}`)
      }
    }
    if (this.type === 'distance' && limits && !(limits[0] >= 0)) {
      throw new RangeError(`a length is 0 or more, got ${limits[0]}`)
    }
    notNegative('the friction', friction)
    notNegative('the cone', cone)
    positive('breakForce', breakForce)
    positive('breakTorque', breakTorque)
    if (motor) {
      if (!Number.isFinite(motor.speed)) {
        throw new RangeError(`the speed of a motor must be a number, got ${motor.speed}`)
      }
      if (motor.to !== undefined && !Number.isFinite(motor.to)) {
        throw new RangeError(`where a motor goes must be a number, got ${motor.to}`)
      }
      notNegative('the maxForce of a motor', motor.maxForce)
    }
    if (spring) {
      positive('the frequency of a spring', spring.frequency)
      notNegative('the damping of a spring', spring.damping)
    }
  }

  /**
   * Gives the joint its row in the table of a world, and how to say that its settings changed.
   *
   * @internal
   */
  enter(
    row: number,
    told: (parts: JointPart[]) => void,
    ask: () => Promise<Float32Array | undefined>,
  ): void {
    this.slot = row
    this.told = told
    this.ask = ask
    this.isBroken = false
  }

  /** @internal */
  leave(): void {
    this.slot = -1
    this.isBroken = false
    this.told = undefined
    this.ask = undefined
  }

  /** Says that the GPU found it broken. For `World`. @internal */
  broke(): void {
    this.isBroken = true
  }

  /** Whether it can break: the world then asks the GPU. @internal */
  get breaks(): boolean {
    return this.options.breakForce !== undefined || this.options.breakTorque !== undefined
  }

  /**
   * Writes the joint in `row`, as it is told: the struct Joint of shaders/bodies-joints.wgsl, but
   * for its first four numbers, which are the table's. What the GPU keeps starts at 0, and the
   * joint is FRESH.
   *
   * @internal
   */
  write(row: Float32Array, changed: ReadonlySet<JointPart> = ALL_PARTS): void {
    const options = this.options as JointOptions & {
      at?: Vec3
      axis?: Vec3
      from?: Vec3
      to?: Vec3
    } & JointSettings
    const words = new Uint32Array(row.buffer, row.byteOffset, row.length)
    words.fill(NO_JOINT, 0, 4)
    const distance = this.type === 'distance'
    // a place that is not said is the center of a body, where the GPU finds it then
    const from = distance ? options.from : options.at
    const to = distance ? options.to : options.at
    row.set(from ?? [0, 0, 0], 4)
    words[7] = KINDS[this.type]
    row.set(to ?? [0, 0, 0], 8)
    const { friction } = options
    const motor = options.motor || undefined
    const spring = options.spring || undefined
    const touches = options.touch ?? distance
    words[11] =
      (touches ? TOUCHES : 0) |
      (motor && motor.to !== undefined ? GOES_TO : 0) |
      // a rod is as long as it is when it enters
      (changed.has('limits') && distance && !options.limits && !motor && !spring ? AS_LONG : 0) |
      (changed.has('drive') && spring && spring.to === undefined ? RESTS_HERE : 0) |
      (from === undefined ? FROM_CENTER : 0) |
      (to === undefined ? TO_CENTER : 0)
    const frame = frameAlong(options.axis ?? [0, 1, 0])
    row.set(frame, 12)
    row.set(frame, 16)
    const ends = this.type === 'ball' ? options.twist : options.limits
    row[20] = Math.max(ends?.[0] ?? (distance ? 0 : -NEVER), -NEVER)
    row[21] = Math.min(ends?.[1] ?? NEVER, NEVER)
    row[22] = options.cone ?? NEVER
    words[23] = spring ? SPRING : motor || friction ? MOTOR : NO_DRIVE
    row[24] = motor ? motor.speed : 0
    row[25] = motor?.to ?? spring?.to ?? 0
    row[26] = Math.min(motor ? (motor.maxForce ?? NEVER) : (friction ?? NEVER), NEVER)
    row[27] = spring ? (spring.damping ?? 0.5) : 0
    row[28] = spring?.frequency ?? 0
    row[29] = Math.min(options.breakForce ?? NEVER, NEVER)
    row[30] = Math.min(options.breakTorque ?? NEVER, NEVER)
    words[31] = 0 // FRESH
  }
}
