// The joints of a world as the GPU holds them (decision 136): for each body where its joints start
// and how many they are, and which bodies have some; then a row of 256 bytes for each joint, which
// says which one comes next for each of its two bodies. Pure arithmetic, no GPU: `changes` says
// which pieces to write before the next steps. The layout is that of the structs Joint and Joints in
// shaders/bodies-joints.wgsl.

import type { Body } from './bodies.js'
import { JOINT_FLAGS, JOINT_PARTS, type Joint, type JointPart, NO_JOINT } from './joint.js'

/** Numbers in a row of the table: 16 sets of four, 256 bytes. */
export const JOINT_FLOATS = 64
/** The number that says how the joint stands: FRESH, LIVE_JOINT or BROKEN. */
export const JOINT_STATE = 31
export const JOINT_BROKEN = 2

/** The byte where the rows start, in a table for so many bodies. */
export const jointRowsAt = (bodies: number): number => bodies * 16

/** A piece of the table to write on the GPU: the byte it starts at, and its numbers. */
export interface JointPiece {
  at: number
  data: Uint32Array<ArrayBuffer>
}

export class JointTable {
  /** The joint of each row, or nothing for a hole one left. */
  private readonly joints: (Joint | undefined)[] = []
  /** How many bodies have joints, since the last `changes`. */
  held = 0
  /** For each body, its first joint and how many it has; and the bodies that have some, in a row. */
  private heads: Uint32Array<ArrayBuffer>
  /** The first four numbers of each row: its two bodies, and the next joint of each. */
  private links: Uint32Array<ArrayBuffer>[] = []
  /** Rows to write whole, and rows of which only some settings changed: the rest is the GPU's. */
  private readonly whole = new Set<number>()
  private readonly settings = new Map<number, Set<JointPart>>()
  private linked = true
  private came = false

  /** `bodies`: how many bodies the world has room for. */
  constructor(private readonly bodies: number) {
    this.heads = new Uint32Array(bodies * 4)
  }

  /** How many rows are in use, holes among them. */
  get rows(): number {
    return this.joints.length
  }

  /** The joints there are. */
  get all(): Joint[] {
    return this.joints.filter((joint) => joint !== undefined)
  }

  /** Bodies to wake before the next steps: something changed in what holds them. */
  private readonly stirred = new Set<Body>()

  /** `read`: how a joint asks the GPU for its row. */
  add(joint: Joint, read: (row: number) => Promise<Float32Array | undefined>): void {
    const hole = this.joints.indexOf(undefined)
    const row = hole >= 0 ? hole : this.joints.length
    this.joints[row] = joint
    joint.enter(
      row,
      (parts) => {
        this.settings.set(row, new Set([...(this.settings.get(row) ?? []), ...parts]))
        this.stir(joint)
      },
      () => read(row),
    )
    this.stir(joint)
    this.whole.add(row)
    this.linked = false
    this.came = true
  }

  /** Whether joints came in since it was last asked. */
  takeCame(): boolean {
    const came = this.came
    this.came = false
    return came
  }

  remove(joint: Joint): void {
    const row = joint.index
    if (row < 0 || this.joints[row] !== joint) throw new Error('this joint is not in this world')
    joint.leave()
    this.stir(joint)
    this.joints[row] = undefined
    this.whole.add(row)
    this.linked = false
  }

  private stir({ a, b }: Joint): void {
    if (a) this.stirred.add(a)
    this.stirred.add(b)
  }

  /** The bodies to wake, once: those whose joints came, went or changed. */
  takeStirred(): Body[] {
    const bodies = [...this.stirred].filter((body) => body.index >= 0)
    this.stirred.clear()
    return bodies
  }

  /** The joints a body is in. */
  of(body: Body): Joint[] {
    return this.all.filter((joint) => joint.a === body || joint.b === body)
  }

  clear(): void {
    for (const joint of this.joints) joint?.leave()
    this.joints.length = 0
    this.links = []
    this.heads = new Uint32Array(this.bodies * 4)
    this.whole.clear()
    this.settings.clear()
    this.stirred.clear()
    this.held = 0
    this.linked = true
  }

  /** The lists made again: each body's joints, one after the other. */
  private relink(): { heads: boolean; rows: number[] } {
    const heads = new Uint32Array(this.bodies * 4)
    for (let i = 0; i < this.bodies; i++) heads.set([NO_JOINT, 0, NO_JOINT], i * 4)
    const links = this.joints.map((joint) => {
      const row = new Uint32Array(4).fill(NO_JOINT)
      if (joint) {
        row[0] = joint.a ? joint.a.index : NO_JOINT
        row[1] = joint.b.index
      }
      return row
    })
    // from the last to the first, so that each list goes up
    for (let k = links.length - 1; k >= 0; k--) {
      for (const side of [0, 1]) {
        const body = links[k][side]
        if (body === NO_JOINT) continue
        links[k][2 + side] = heads[body * 4]
        heads[body * 4] = k
        heads[body * 4 + 1]++
      }
    }
    // the bodies with joints, one after the other: what is solved with the code of the joints
    let held = 0
    for (let i = 0; i < this.bodies; i++) {
      if (heads[i * 4 + 1] > 0) heads[held++ * 4 + 2] = i
    }
    this.held = held
    const changed = heads.some((v, k) => v !== this.heads[k])
    const rows = links.flatMap((row, k) =>
      row.some((v, n) => v !== this.links[k]?.[n]) ? [k] : [],
    )
    this.heads = heads
    this.links = links
    return { heads: changed, rows }
  }

  /** What to write on the GPU before the next steps: nothing, where nothing changed. */
  changes(): JointPiece[] {
    const pieces: JointPiece[] = []
    const rowAt = (k: number) => jointRowsAt(this.bodies) + k * JOINT_FLOATS * 4
    if (!this.linked) {
      const { heads, rows } = this.relink()
      this.linked = true
      if (heads) pieces.push({ at: 0, data: this.heads })
      for (const k of rows)
        if (!this.whole.has(k)) pieces.push({ at: rowAt(k), data: this.links[k] })
    }
    for (const k of this.whole) {
      const row = new Float32Array(JOINT_FLOATS)
      this.joints[k]?.write(row)
      const data = new Uint32Array(row.buffer)
      data.set(this.links[k])
      pieces.push({ at: rowAt(k), data })
      this.settings.delete(k)
    }
    this.whole.clear()
    for (const [k, parts] of this.settings) {
      const joint = this.joints[k]
      if (!joint) continue
      const row = new Float32Array(JOINT_FLOATS)
      joint.write(row, parts)
      const words = new Uint32Array(row.buffer)
      for (const [first, count] of [
        [JOINT_FLAGS, 1] as const,
        ...[...parts].map((part) => JOINT_PARTS[part]),
      ]) {
        pieces.push({ at: rowAt(k) + first * 4, data: words.slice(first, first + count) })
      }
    }
    this.settings.clear()
    return pieces
  }

  /**
   * A color for each body to begin with, so that no two joined ones share one: those with more
   * joints first, each the least that none it is joined to has. `moves` says which bodies the
   * solver moves: the others need none.
   */
  colors(moves: (body: number) => boolean): Uint32Array<ArrayBuffer> {
    const around = new Map<number, number[]>()
    for (const joint of this.all) {
      if (!joint.a) continue
      const [a, b] = [joint.a.index, joint.b.index]
      if (!moves(a) || !moves(b)) continue
      around.set(a, [...(around.get(a) ?? []), b])
      around.set(b, [...(around.get(b) ?? []), a])
    }
    const colors = new Uint32Array(this.bodies)
    const done = new Set<number>()
    const order = [...around.keys()].sort(
      (a, b) => (around.get(b) as number[]).length - (around.get(a) as number[]).length || a - b,
    )
    for (const body of order) {
      const taken = new Set(
        (around.get(body) as number[]).filter((j) => done.has(j)).map((j) => colors[j]),
      )
      let color = 0
      while (taken.has(color)) color++
      colors[body] = color
      done.add(body)
    }
    return colors
  }
}
