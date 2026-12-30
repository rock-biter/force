// The soft bodies that hold their shape (decision 132) on the GPU: their buffers, and the launches
// of a substep. Each body is a cage (cage.ts), and nothing of it is among the particles: a world
// can have soft bodies and no particle.
//
// A substep of the world. First, what is near what (`look`): the nodes go where they would be at
// the end of it, the cubes are filed in a grid, and each point of a surface asks which soft
// bodies, rigid bodies and grounds are near it. Then a few small steps (`run`): the nodes go on by
// their speed, the material pulls the cubes back to their shape, a launch for each of 8 colors,
// and the contacts push. At the end of them the rigid bodies are given what they were pushed by,
// and the particles and the soft bodies push each other (`meet`). Last, what is at rest stays
// (`finish`).

import type { Quat, Vec3 } from './bodies.js'
import type { BodyPasses } from './body-passes.js'
import { type Cage, FIELD_TEXELS } from './cage.js'
import { type Gravity, gravityTable } from './gravity.js'
import type { GroundOnGpu } from './ground-textures.js'
import type { SoftPipelines } from './soft-pipelines.js'

/** What a soft body can be told while the world runs. */
export interface SoftValues {
  /** Young's modulus, in kilopascals. */
  stiffness: number
  volume: number
  firmness: number
  damping: number
}

/** A rigid body that holds a part of a soft one, as it is when the world starts. */
export interface Carrier {
  /** Its row in the table of the bodies. */
  index: number
  position: Vec3
  turn: Quat
  /** In kg, without what it holds; 0 for a body that nothing moves. */
  mass: number
  /** Half the sides of the box around it, in meters. */
  half: Vec3
  /** How far a point is from its surface, as the body sees it: below 0 inside. */
  far: (point: Vec3) => number
}

/** A cage in a world: where it starts, how heavy it is, and what holds it. */
export interface PlacedCage extends SoftValues {
  cage: Cage
  position: Vec3
  turn: Quat
  /** In kg, the whole body. */
  mass: number
  velocity: Vec3
  spin: Vec3
  /** The nodes that stay where they start. */
  held: ReadonlySet<number>
  /** The rigid bodies that hold a part of it, and the nodes each holds. */
  carried: readonly { by: Carrier; nodes: ReadonlySet<number> }[]
  /** The row of its material in the table of pairs. */
  row: number
}

/** The particles of the world, for the passes where they meet the soft bodies. */
export interface SoftGrains {
  /** Where they are after the rounds, in one buffer or the other. */
  ends: readonly GPUBuffer[]
  /** Where they were when the substep began. */
  began: GPUBuffer
  properties: GPUBuffer
  /** How many there is room for. */
  room: number
  /** Their radius, where they have one for all, or the largest. */
  radius: number
  /** Whether each has a radius and a material of its own, in its properties. */
  sized: boolean
}

export interface SoftPassesOptions {
  bodies: readonly PlacedCage[]
  crates: Pick<
    BodyPasses,
    'buffer' | 'starts' | 'cover' | 'pushes' | 'coverCells' | 'hullsTexture' | 'capacity'
  >
  /** The table of pairs of materials, as the bodies have it. */
  materials: GPUBuffer
  grains?: SoftGrains
  ground?: GroundOnGpu
  mesh?: {
    texture: GPUTexture
    bounds: readonly [readonly number[], readonly number[]]
    thickness: number
  }
  gravity: Gravity
  /** Seconds in a step. */
  step: number
}

/** Runs a shader over so many workgroups: how the passes write a launch, whoever encodes them. */
export type Dispatch = (
  name: string,
  pipeline: GPUComputePipeline,
  group: GPUBindGroup,
  workgroups: number,
  second?: GPUBindGroup,
) => void

/**
 * How stiff a material may be before it fails, as stiffness × cube × substep² / mass of a node.
 * Measured in a script (docs/topics/soft-body-material.mjs): up to 6.9 a block thrown flat came
 * back, from 8.7 it did not, whatever the passes. A stiffer one is solved as this stiff.
 */
export const STIFFEST = 2
/** The Poisson ratio of a body that keeps all the volume it can: 0.5 would keep it all. */
const POISSON = 0.47
/** How many cubes far a node can go in a substep, at most. */
const SPEED = 1
/** How deep in a rigid body a point is taken to be, at most, in cubes, in a whole substep. */
const PUSHED = 1
/** How far apart a point and a rigid body are still near, in cubes. */
const NEAR = 0.5
/** Small steps in a substep there is room for. */
const MOST_STEPS = 16
/** Room in the grid: so many times the places the cubes take at rest, on average. */
const FILED = 2.5
/** Rounds of pushes between the particles and the soft bodies, in a substep. */
const GRAIN_ROUNDS = 2
/** How wide a cell of the grid is, in cubes: narrower, a cube is in many; wider, a cell has many cubes. */
const WIDE = 1.8
const BLOCK = 512 // cells per block of the prefix sum, as in particles/book-blocks.wgsl

const PARAMS_BYTES = 560
const SOFT_BYTES = 112
const CUBE_BYTES = 80
const COLORED_BYTES = 48
const POINT_BYTES = 64
const CONTACT_BYTES = 32
const RIGID_BYTES = 80
const CARRIER_BYTES = 144
const HOLD_BYTES = 32
const DRIFT_BYTES = 48
const WHOLE_BYTES = 80
/**
 * What is in the body that holds it when the world starts, or this near to it, in cubes, does not
 * meet it: the material there stands where the body is, and the two would push for ever.
 */
const INSIDE = 1
const MATERIALS = 32 // as in meeting.wgsl
/**
 * How many times heavier than it is a node that a rigid body holds is taken to be, at most: the
 * heavier, the more the material feels a thing that hardly gives way; and the less far a pull
 * moves it, which is how the pull is read, and a number of 32 bits has only so many places.
 */
const HEFT = 8
/** Places on a rigid body that look for the soft ones, and what each keeps: soft-probes.wgsl. */
const PROBES = 8
const PROBE_BYTES = 80
/** The largest side of the texture of fields, as WebGPU promises it everywhere. */
const FIELDS_WIDE = 2048

/** A number as the 16 bits of a half float. */
export function halfOf(value: number): number {
  const sign = value < 0 || Object.is(value, -0) ? 0x8000 : 0
  const size = Math.abs(value)
  if (!(size > 0)) return sign
  if (size >= 65504) return sign | 0x7bff
  const power = Math.max(Math.floor(Math.log2(size)), -14)
  const part = Math.round((size / 2 ** power) * 1024)
  // below the smallest normal one the first bit is not there; a part of 2048 goes up a power
  return sign | (part < 1024 ? part : ((power + 15) << 10) + (part - 1024))
}

/** Where each field goes in the texture: in rows along x, rows along y, layers along z. */
export function packFields(sizes: readonly (readonly [number, number, number])[]): {
  at: [number, number, number][]
  size: [number, number, number]
} {
  // the most a row is as wide as: near a cube of all of them
  const room = sizes.reduce((sum, [x, y, z]) => sum + x * y * z, 0)
  const wide = Math.min(
    Math.max(Math.ceil(Math.cbrt(room) * 1.2), ...sizes.map((s) => Math.max(s[0], s[1])), 1),
    FIELDS_WIDE,
  )
  const order = sizes.map((_, k) => k).sort((a, b) => sizes[b][2] - sizes[a][2])
  const at = sizes.map(() => [0, 0, 0] as [number, number, number])
  const size: [number, number, number] = [1, 1, 1]
  let [x, y, z, high, deep] = [0, 0, 0, 0, 0]
  for (const k of order) {
    const [sx, sy, sz] = sizes[k]
    if (x + sx > wide) {
      x = 0
      y += high
      high = 0
    }
    if (y + sy > wide) {
      x = 0
      y = 0
      z += deep
      high = 0
      deep = 0
    }
    at[k] = [x, y, z]
    x += sx
    high = Math.max(high, sy)
    deep = Math.max(deep, sz)
    size[0] = Math.max(size[0], x)
    size[1] = Math.max(size[1], y + sy)
    size[2] = Math.max(size[2], z + sz)
  }
  return { at, size }
}

const turned = ([x, y, z, w]: Quat, v: readonly number[]): [number, number, number] => {
  const cx = y * v[2] - z * v[1] + w * v[0]
  const cy = z * v[0] - x * v[2] + w * v[1]
  const cz = x * v[1] - y * v[0] + w * v[2]
  return [v[0] + 2 * (y * cz - z * cy), v[1] + 2 * (z * cx - x * cz), v[2] + 2 * (x * cy - y * cx)]
}

/** A place as a body sees it, and the mass there: x, y, z in meters and kg. */
type Weight = readonly [number, number, number, number]

/**
 * How much farther than what it pulls a body goes, pulled back by all of it at once: 0 for a body
 * that nothing moves, 8 for one eight times lighter, more for one pulled far from its center, which
 * turns too. `held`: what goes with it; `loose`: what it pulls.
 */
export function yieldOf(
  { mass, half }: Pick<Carrier, 'mass' | 'half'>,
  held: readonly Weight[],
  loose: readonly Weight[],
): number {
  if (mass === 0) return 0
  const all = held.reduce((sum, [, , , kg]) => sum + kg, mass)
  const center = [0, 1, 2].map((c) => held.reduce((sum, at) => sum + at[c] * at[3], 0) / all)
  // How hard the two are to turn about the center of both, a matrix by its columns. The body alone
  // no harder than about its easiest axis: at least half as hard as the box around it, by shape.
  const [a, b] = [...half].sort((p, q) => p - q)
  const own = (mass * (a * a + b * b)) / 6
  const turns = [own, 0, 0, 0, own, 0, 0, 0, own]
  for (const [x, y, z, kg] of [...held, [0, 0, 0, mass] as const]) {
    const at = [x - center[0], y - center[1], z - center[2]]
    const far = at[0] ** 2 + at[1] ** 2 + at[2] ** 2
    for (let i = 0; i < 9; i++) {
      turns[i] += kg * ((i % 4 === 0 ? far : 0) - at[i % 3] * at[Math.floor(i / 3)])
    }
  }
  const [xx, xy, xz, , yy, yz, , , zz] = turns
  const minors = [yy * zz - yz * yz, xx * zz - xz * xz, xx * yy - xy * xy]
  const det = xx * minors[0] - xy * (xy * zz - yz * xz) + xz * (xy * yz - yy * xz)
  // half the trace of the inverse: exact for a body as hard to turn about each axis, and never less
  // than half of what it is for the easiest of them
  const eased = (minors[0] + minors[1] + minors[2]) / (2 * det)
  return loose.reduce((sum, [x, y, z, kg]) => {
    const far = (x - center[0]) ** 2 + (y - center[1]) ** 2 + (z - center[2]) ** 2
    return sum + kg * (1 / all + far * eased)
  }, 0)
}

export function makeSoftPasses(
  device: GPUDevice,
  kit: SoftPipelines,
  { bodies, crates, materials, grains, ground, mesh, gravity, step }: SoftPassesOptions,
) {
  const buffers: GPUBuffer[] = []
  const buffer = (size: number, usage: number, label: string) => {
    const made = device.createBuffer({ label: `force-gpu soft ${label}`, size, usage })
    buffers.push(made)
    return made
  }
  const storage = (size: number, label: string, extra = 0) =>
    buffer(
      Math.max(size, 16),
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | extra,
      label,
    )
  const uniform = (size: number, label: string) =>
    buffer(size, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label)

  // ---- the bodies, one after the other: their nodes, their cubes by color, their points
  const nodeCount = bodies.reduce((sum, { cage }) => sum + cage.shares.length, 0)
  const cubeCount = bodies.reduce((sum, { cage }) => sum + cage.cubes.length, 0)
  const pointCount = bodies.reduce((sum, { cage }) => sum + cage.points.rest.length / 3, 0)
  const startData = new Float32Array(nodeCount * 4)
  const speedData = new Float32Array(nodeCount * 4)
  const restData = new Float32Array(nodeCount * 4)
  const besideData = new Int32Array(nodeCount * 6)
  const pointData = new ArrayBuffer(pointCount * POINT_BYTES)
  const pointWords = new Uint32Array(pointData)
  const pointFloats = new Float32Array(pointData)
  const kindData = new Float32Array(pointCount * 4)
  const softData = new ArrayBuffer(bodies.length * SOFT_BYTES)
  const softWords = new Uint32Array(softData)
  const softFloats = new Float32Array(softData)
  const cubes: {
    corners: number[]
    place: number
    body: number
    fill: number
    outer: boolean
    /** The rigid body that holds one of its corners. */
    holder: number | undefined
    color: number
  }[] = []
  const places: { first: number; count: number }[] = []
  // what the rigid bodies hold: for each of them the nodes, and how heavy those are
  // `loose`: the nodes of the same soft bodies that nothing holds
  const carriers = new Map<
    number,
    { by: Carrier; mass: number; holds: number[][]; held: Weight[]; loose: Weight[] }
  >()
  const nothing = 0xffffffff
  // the fields, once for all the bodies of one shape
  const fieldCages = [...new Set(bodies.map(({ cage }) => cage))].filter(
    ({ field }) => field.kind === FIELD_TEXELS,
  )
  const packed = packFields(fieldCages.map(({ field }) => field.many as [number, number, number]))
  if (packed.size.some((side) => side > FIELDS_WIDE)) {
    throw new RangeError('the soft bodies of this world have too many shapes, or too fine a cell')
  }
  let first = 0
  let pointFirst = 0
  // the rigid body that holds each node, by its place among the nodes of all; and how heavy each is
  const holderOf = new Uint32Array(nodeCount).fill(nothing)
  bodies.reduce((from, { cage, mass, carried }) => {
    for (const { by, nodes: list } of carried) {
      const carrier = carriers.get(by.index) ?? { by, mass: 0, holds: [], held: [], loose: [] }
      carriers.set(by.index, carrier)
      for (const k of list) {
        holderOf[from + k] = by.index
        carrier.mass += mass * cage.shares[k]
      }
    }
    return from + cage.shares.length
  }, 0)
  /** How many nodes of a soft body are held, by the world or by rigid bodies. */
  const heldOf = ({ held, carried }: PlacedCage) =>
    carried.reduce((sum, { nodes: list }) => sum + list.size, held.size)
  const heftOf = ({ by, mass }: { by: Carrier; mass: number }) =>
    Math.min(HEFT, (by.mass + mass) / mass)
  /** Where a node is as a rigid body sees it. */
  const seenBy = ({ position, turn: [x, y, z, w] }: Carrier, at: number) =>
    turned(
      [-x, -y, -z, w],
      position.map((from, c) => startData[at + c] - from),
    )
  /**
   * The rigid body that a point or a cube of a soft one does not meet: the one that holds one of its
   * nodes, or holds others and has it inside, or nearer than `near`, when the world starts.
   */
  const holderNear = (
    nodes: readonly number[],
    weights: ArrayLike<number>,
    near: number,
    carried: PlacedCage['carried'],
  ) => {
    if (carried.length === 0) return undefined
    const holder = nodes.map((node) => holderOf[node]).find((each) => each !== nothing)
    if (holder !== undefined) return holder
    return carried.find(({ by }) => {
      const at: [number, number, number] = [0, 0, 0]
      nodes.forEach((node, k) => {
        seenBy(by, node * 4).forEach((v, c) => {
          at[c] += v * weights[k]
        })
      })
      return by.far(at) < near
    })?.by.index
  }
  bodies.forEach(({ cage, position, turn, mass, velocity, spin, held, carried, row }, body) => {
    const count = cage.shares.length
    places.push({ first, count })
    for (let k = 0; k < count; k++) {
      const rest = cage.nodes.subarray(k * 3, k * 3 + 3)
      const arm = turned(turn, [rest[0], rest[1], rest[2]])
      const at = (first + k) * 4
      startData.set([position[0] + arm[0], position[1] + arm[1], position[2] + arm[2]], at)
      // a node that is held: 1 / mass is 0, and it has no speed
      const holder = carriers.get(holderOf[first + k])
      const still = held.has(k) || holder?.by.mass === 0
      startData[at + 3] = still ? 0 : 1 / (mass * cage.shares[k] * (holder ? heftOf(holder) : 1))
      const kg = mass * cage.shares[k]
      for (const { by } of carried) {
        const carrier = carriers.get(by.index)
        if (carrier && !holder && !still) carrier.loose.push([...seenBy(by, at), kg])
      }
      if (holder) {
        const { by } = holder
        const seen = seenBy(by, at)
        holder.held.push([...seen, kg])
        // the first of the bodies that hold it says how fast the soft one goes as a whole, and the
        // only one takes it along when it is put elsewhere
        const leads = by !== carried[0].by ? 0 : carried.length > 1 || held.size > 0 ? 1 : 2
        holder.holds.push([...seen, first + k, body, leads, 1 / heldOf(bodies[body])])
      }
      speedData.set(
        still
          ? [0, 0, 0]
          : [
              velocity[0] + spin[1] * arm[2] - spin[2] * arm[1],
              velocity[1] + spin[2] * arm[0] - spin[0] * arm[2],
              velocity[2] + spin[0] * arm[1] - spin[1] * arm[0],
            ],
        at,
      )
      // and a half more than its number for a node that a rigid body holds
      restData.set([rest[0], rest[1], rest[2], body + (holder ? 0.5 : 0)], at)
      speedData[at + 3] = 1e9 // how fast it went in the substep before: not known yet
      for (let n = 0; n < 6; n++) {
        const other = cage.beside[k * 6 + n]
        besideData[(first + k) * 6 + n] = other < 0 ? -1 : first + other
      }
    }
    for (const cube of cage.cubes) {
      const [x, y, z] = cube.place
      const all = cube.corners.map((c) => first + c)
      cubes.push({
        corners: all,
        place: x | (y << 10) | (z << 20),
        body,
        fill: cube.fill,
        outer: cube.outer,
        holder: holderNear(
          all,
          all.map(() => 1 / 8),
          INSIDE * cage.side,
          carried,
        ),
        color: (x & 1) + 2 * (y & 1) + 4 * (z & 1),
      })
    }
    const own = cage.points.rest.length / 3
    for (let k = 0; k < own; k++) {
      const at = ((pointFirst + k) * POINT_BYTES) / 4
      for (let c = 0; c < 4; c++) pointWords[at + c] = first + cage.points.nodes[k * 4 + c]
      pointFloats.set(cage.points.weights.subarray(k * 4, k * 4 + 4), at + 4)
      pointFloats.set(cage.points.rest.subarray(k * 3, k * 3 + 3), at + 8)
      pointWords[at + 11] = body
      const holder = holderNear(
        [0, 1, 2, 3].map((c) => first + cage.points.nodes[k * 4 + c]),
        cage.points.weights.subarray(k * 4, k * 4 + 4),
        INSIDE * cage.side,
        carried,
      )
      pointFloats.set(cage.points.outward.subarray(k * 4, k * 4 + 4), at + 12)
      // as meeting.wgsl reads what a particle is: its radius first, its material last, and with
      // that the rigid body that holds it, which it does not meet
      const near = NEAR * cage.side
      const kind = holder === undefined ? row : row + MATERIALS * (holder + 1)
      kindData.set([cage.skin + near, PUSHED * cage.side, near, kind], (pointFirst + k) * 4)
    }
    const { field } = cage
    const at = (body * SOFT_BYTES) / 4
    const place = packed.at[fieldCages.indexOf(cage)] ?? [0, 0, 0]
    softFloats.set([...cage.low, cage.side, ...field.sizes, field.kind], at)
    softFloats.set([...field.low, field.texel, ...place, cage.skin], at + 8)
    softFloats.set([...field.many, row], at + 16)
    softWords.set([first, count, held.size + carried.length > 0 ? 1 : 0], at + 24)
    first += count
    pointFirst += own
  })
  const cubeData = new ArrayBuffer(cubeCount * CUBE_BYTES)
  const cubeWords = new Uint32Array(cubeData)
  const cubeFloats = new Float32Array(cubeData)
  cubes.forEach(({ corners, place, body, fill, outer, holder }, k) => {
    cubeWords.set([...corners, place, body], (k * CUBE_BYTES) / 4)
    cubeFloats[(k * CUBE_BYTES) / 4 + 10] = fill
    cubeWords[(k * CUBE_BYTES) / 4 + 11] = (outer ? 1 : 0) | (((holder ?? -1) + 1) << 1)
  })

  const start = storage(nodeCount * 16, 'nodes')
  const nodes = storage(nodeCount * 16, 'nodes of a small step')
  const origins = storage(nodeCount * 16, 'nodes before')
  const velocities = storage(nodeCount * 16, 'speeds')
  const rests = storage(nodeCount * 16, 'rests')
  const beside = storage(nodeCount * 24, 'beside')
  const drawn = storage(nodeCount * 64, 'bodies')
  const softs = storage(bodies.length * SOFT_BYTES, 'values')
  const cubeBuffer = storage(cubeCount * CUBE_BYTES, 'cubes')
  const totals = storage(cubeCount * 5 * 8, 'totals')
  const points = storage(pointCount * POINT_BYTES, 'points')
  const contacts = storage(pointCount * kit.places * CONTACT_BYTES, 'contacts')
  const sums = storage(nodeCount * 16, 'sums')
  const probeCount = crates.capacity * PROBES
  const probes = storage(probeCount * PROBE_BYTES, 'probes')
  const at = storage(pointCount * 16, 'points now')
  const began = storage(pointCount * 16, 'points before')
  const kinds = storage(pointCount * 16, 'kinds')
  const wholes = storage(bodies.length * WHOLE_BYTES, 'wholes')
  const busy = storage(pointCount * 4, 'busy')
  const rigids = storage(pointCount * 2 * RIGID_BYTES, 'rigids')
  device.queue.writeBuffer(start, 0, startData)
  device.queue.writeBuffer(velocities, 0, speedData)
  device.queue.writeBuffer(rests, 0, restData)
  device.queue.writeBuffer(beside, 0, besideData)
  device.queue.writeBuffer(cubeBuffer, 0, cubeData)
  device.queue.writeBuffer(points, 0, pointData)
  device.queue.writeBuffer(kinds, 0, kindData)
  const drifts = storage(bodies.length * DRIFT_BYTES, 'drifts')
  const carrying = [...carriers.values()]
  const yields = new Map(
    carrying.map((each) => [each.by.index, yieldOf(each.by, each.held, each.loose)]),
  )
  const holdCount = carrying.reduce((sum, { holds }) => sum + holds.length, 0)
  const carrierData = new ArrayBuffer(carrying.length * CARRIER_BYTES)
  const holdData = new ArrayBuffer(holdCount * HOLD_BYTES)
  let holdFirst = 0
  carrying.forEach((carrier, c) => {
    const { by, holds } = carrier
    const at = (c * CARRIER_BYTES) / 4
    new Uint32Array(carrierData).set([by.index, holdFirst, holds.length], at)
    new Float32Array(carrierData)[at + 3] = carrier.mass
    new Float32Array(carrierData)[at + 7] = heftOf(carrier)
    for (const [x, y, z, node, body, leads, share] of holds) {
      const at = (holdFirst * HOLD_BYTES) / 4
      new Float32Array(holdData).set([x, y, z], at)
      new Uint32Array(holdData).set([node, body, leads], at + 3)
      new Float32Array(holdData)[at + 6] = share
      holdFirst++
    }
  })
  const carrierBuffer = storage(carrying.length * CARRIER_BYTES, 'carriers')
  const holdBuffer = storage(holdCount * HOLD_BYTES, 'holds')
  if (carrying.length > 0) {
    device.queue.writeBuffer(carrierBuffer, 0, carrierData)
    device.queue.writeBuffer(holdBuffer, 0, holdData)
  }

  // ---- the fields: one texture of half floats, read with a sampler between the texels
  const fields = device.createTexture({
    label: 'force-gpu soft fields',
    size: packed.size,
    dimension: '3d',
    format: 'r16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  })
  fieldCages.forEach(({ field }, k) => {
    device.queue.writeTexture(
      { texture: fields, origin: packed.at[k] },
      Uint16Array.from(field.values, halfOf),
      { bytesPerRow: field.many[0] * 2, rowsPerImage: field.many[1] },
      [...field.many],
    )
  })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })

  // ---- the grid the cubes are filed in
  const sides = bodies.map(({ cage }) => cage.side)
  const mean = bodies.reduce((sum, { cage }) => sum + cage.side * cage.cubes.length, 0) / cubeCount
  // a cube is filed a little around itself, and as far as a particle reaches
  const reach = grains?.radius ?? 0
  const around = Math.max(0.15 * Math.max(...sides), reach)
  const width = Math.max(WIDE * mean, (1.3 * Math.max(...sides) + 2 * around) / 3)
  const slots = 2 ** Math.ceil(Math.log2(Math.max(cubeCount * 2, 1024)))
  const blockCount = Math.ceil((slots + 1) / BLOCK)
  const counts = storage((slots + 1) * 4, 'counts')
  const blocks = storage(blockCount * 4, 'blocks')
  // how many cells a cube is in, on average: along each side, its own width and twice the reach
  const filed = bodies.reduce(
    (sum, { cage }) =>
      sum + cage.cubes.length * Math.min((cage.side + 2 * around) / width + 1, 4) ** 3,
    0,
  )
  const grid = storage((slots + 1 + Math.ceil(filed * FILED)) * 4, 'grid')

  // ---- the values
  const params = uniform(PARAMS_BYTES, 'params')
  const paramData = new ArrayBuffer(PARAMS_BYTES)
  const paramWords = new Uint32Array(paramData)
  const paramFloats = new Float32Array(paramData)
  paramFloats.set([step, width, reach])
  paramWords.set([slots, nodeCount, cubeCount, pointCount, 0, 0], 3)
  paramFloats.set([SPEED, 0], 9)
  paramFloats[132] = grains && !grains.sized ? grains.radius : 0
  paramWords[135] = bodies.length
  let paramsStale = true
  // The same cubes for the material, one color after the other: two of one color share no node.
  const listed = Array.from({ length: 8 }, (): number[] => [])
  cubes.forEach(({ color }, k) => {
    listed[color].push(k)
  })
  const coloredData = new ArrayBuffer(cubeCount * COLORED_BYTES)
  const coloredWords = new Uint32Array(coloredData)
  const coloredFloats = new Float32Array(coloredData)
  listed.flat().forEach((k, n) => {
    const { corners, place, body, fill } = cubes[k]
    const odd = ((place & 1023) + ((place >> 10) & 1023) + (place >>> 20)) & 1
    coloredWords.set([...corners, odd, body], (n * COLORED_BYTES) / 4)
    coloredFloats[(n * COLORED_BYTES) / 4 + 10] = fill
  })
  const colored = storage(cubeCount * COLORED_BYTES, 'cubes by color')
  device.queue.writeBuffer(colored, 0, coloredData)
  let listedSoFar = 0
  const colors = listed
    .map(({ length: count }) => {
      const from = listedSoFar
      listedSoFar += count
      return { first: from, count }
    })
    .filter(({ count }) => count > 0)

  /** A group of what a shader names: its bindings are as in the shader, some left out. */
  const group = (
    pipeline: GPUComputePipeline,
    entries: Record<number, GPUBuffer | GPUBufferBinding | GPUTextureView | GPUSampler>,
  ) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: Object.entries(entries).map(([binding, resource]) => ({
        binding: Number(binding),
        resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
      })),
    })
  const starts = { buffer: grid, offset: 0, size: (slots + 1) * 4 }
  const fieldView = fields.createView()

  const goes = { 0: params, 1: start, 2: velocities, 3: nodes }
  const predictGroup = group(kit.predict, goes)
  const aheadGroup = group(kit.ahead, goes)
  const parts: { buffer: GPUBuffer; data: Uint32Array }[] = []
  const materialGroups = colors.map(({ first, count }) => {
    const part = uniform(16, 'part')
    parts.push({ buffer: part, data: new Uint32Array([first, count, 1, 0]) })
    const entries = { 0: part, 1: colored, 2: softs, 3: start, 4: nodes, 5: totals }
    return { group: group(kit.material, entries), workgroups: Math.ceil(count / 64) }
  })
  const wholeGroup = group(kit.wholes, { 0: params, 1: softs, 2: rests, 3: nodes, 4: wholes })
  const pullGroup = group(kit.pull, { 0: params, 1: softs, 2: rests, 3: nodes, 4: wholes })
  const countGroup = group(kit.count, {
    0: params,
    1: cubeBuffer,
    2: start,
    3: counts,
    5: nodes,
    6: softs,
  })
  const blocksGroup = group(kit.blocks, { 0: counts, 1: blocks })
  const scanGroup = group(kit.scan, { 0: blocks })
  const endsGroup = group(kit.ends, { 0: counts, 1: blocks, 2: starts })
  const fillGroup = group(kit.fill, { 0: params, 1: cubeBuffer, 4: grid, 6: softs })
  const findGroup = group(kit.find, {
    0: params,
    1: points,
    2: start,
    3: cubeBuffer,
    4: softs,
    5: grid,
    6: contacts,
    7: sums,
    8: fieldView,
    9: sampler,
    10: materials,
    11: nodes,
  })
  // how much of the substep is left after each of its small steps: a uniform for each of them
  const lefts = Array.from({ length: MOST_STEPS }, () => uniform(16, 'left'))
  const meetGroups = lefts.map((left) =>
    group(kit.meet, {
      0: params,
      1: points,
      2: nodes,
      3: start,
      4: cubeBuffer,
      5: busy,
      6: contacts,
      7: sums,
      8: rigids,
      9: left,
    }),
  )
  const applyGroup = group(kit.apply, { 0: params, 1: nodes, 2: sums })
  const clearGroup = group(kit.clear, { 0: params, 2: sums })
  const finishGroup = group(kit.finish, {
    0: params,
    1: nodes,
    2: start,
    3: velocities,
    4: rests,
    5: softs,
    8: drifts,
  })
  const lateGroup = group(kit.late, { 0: params, 2: start, 3: velocities, 7: sums })
  const lastGroup = group(kit.last, {
    0: params,
    2: start,
    3: velocities,
    4: rests,
    5: softs,
    6: origins,
  })
  const drawGroup = group(kit.draw, { 0: params, 1: start, 2: beside, 3: rests, 4: drawn })
  const placeGroup = group(kit.place, { 0: params, 1: points, 2: nodes, 3: start, 4: at, 5: began })
  const tallyGroup = group(kit.tally, {
    0: params,
    1: points,
    6: sums,
    7: rigids,
    9: contacts,
    10: busy,
  })
  const shoveGroup = group(kit.shove, { 0: params, 7: rigids, 8: crates.pushes })

  // where the points find the rigid bodies: the struct Grains of meeting.wgsl
  const touchValues = uniform(64, 'touch')
  {
    const values = new ArrayBuffer(64)
    new Uint32Array(values).set([crates.coverCells], 0)
    // no radius for all, and no box around: a height below 0 says there is no floor in it either
    new Float32Array(values).set([0, 1e6, -1e6], 1)
    new Uint32Array(values)[10] = pointCount
    new Int32Array(values)[11] = -1 // each point has its material
    device.queue.writeBuffer(touchValues, 0, values)
  }
  const touchEntries = {
    0: touchValues,
    1: at,
    2: crates.buffer,
    3: crates.cover,
    4: crates.pushes,
    5: began,
    7: kinds,
  }
  const touchGroup = group(kit.touch, touchEntries)
  const nearGroup = group(kit.near, { ...touchEntries, 8: materials, 9: rigids })
  const probesFindGroup = group(kit.probesFind, {
    0: params,
    1: crates.buffer,
    2: start,
    3: cubeBuffer,
    4: softs,
    5: grid,
    6: probes,
    7: sums,
    8: fieldView,
    9: sampler,
    10: materials,
    11: crates.pushes,
  })
  const probesWeighGroup = group(kit.probesWeigh, {
    1: crates.buffer,
    6: probes,
    11: crates.pushes,
  })
  const probesPushGroups = lefts.map((left) =>
    group(kit.probesPush, {
      0: params,
      2: nodes,
      3: cubeBuffer,
      6: probes,
      7: sums,
      12: start,
      13: left,
    }),
  )
  const probesShoveGroup = group(kit.probesShove, {
    1: crates.buffer,
    6: probes,
    11: crates.pushes,
  })
  // what the rigid bodies hold: a pass of `soft-carry.wgsl`, and what it reads
  const carryOf = (
    pipeline: GPUComputePipeline | undefined,
    bindings: number[],
    left?: GPUBuffer,
  ) => {
    if (!pipeline || carrying.length === 0) return undefined
    const { buffer, starts, pushes } = crates
    const all: Record<number, GPUBuffer> = {
      ...[params, buffer, starts, carrierBuffer, holdBuffer, nodes, start, pushes, drifts],
      10: wholes,
      11: softs,
      12: velocities,
    }
    const entries: Record<number, GPUBuffer> = {}
    for (const b of bindings) entries[b] = all[b]
    if (left) entries[9] = left
    return { pipeline, group: group(pipeline, entries) }
  }
  const carryLeap = carryOf(kit.carryLeap, [1, 2, 3, 4, 6, 11, 12])
  const carryBegin = carryOf(kit.carryBegin, [0, 1, 2, 3, 4, 5, 8])
  const carryPlaces = lefts.map((left) => carryOf(kit.carryPlace, [0, 1, 2, 3, 4, 5], left))
  const carryGather = carryOf(kit.carryGather, [0, 1, 3, 4, 5, 10])
  const carryGive = carryOf(kit.carryGive, [0, 1, 2, 3, 7])
  const carryFollow = carryOf(kit.carryFollow, [0, 1, 3, 4, 6])
  let hullsBound: GPUTexture | undefined
  let hullGroups:
    | {
        touch: GPUBindGroup
        near: GPUBindGroup
        probes: GPUBindGroup
        weigh: GPUBindGroup
        gather?: GPUBindGroup
        follow?: GPUBindGroup
      }
    | undefined
  const hullsNow = () => {
    const texture = crates.hullsTexture()
    if (texture !== hullsBound || !hullGroups) {
      hullsBound = texture
      const of = (pipeline: GPUComputePipeline) =>
        device.createBindGroup({
          layout: pipeline.getBindGroupLayout(1),
          entries: [{ binding: 0, resource: texture.createView() }],
        })
      hullGroups = {
        touch: of(kit.touch),
        near: of(kit.near),
        probes: of(kit.probesFind),
        weigh: of(kit.probesWeigh),
        gather: kit.carryGather && of(kit.carryGather),
        follow: kit.carryFollow && of(kit.carryFollow),
      }
    }
    return hullGroups
  }

  // ---- a ground with hills, and a mesh: as the particles have them (particle-passes.ts)
  let groundValues: GPUBuffer | undefined
  let groundNow = ground
  const writeGround = (given: GroundOnGpu) => {
    if (!groundValues) return
    const values = new ArrayBuffer(24)
    new Float32Array(values, 0, 4).set([...given.origin, ...given.cell])
    new Uint32Array(values, 16, 2).set([given.columns, given.rows])
    device.queue.writeBuffer(groundValues, 0, values)
  }
  if (ground) {
    groundValues = uniform(32, 'ground')
    writeGround(ground)
  }
  let meshValues: GPUBuffer | undefined
  if (mesh) {
    meshValues = uniform(48, 'mesh')
    device.queue.writeBuffer(meshValues, 0, new Float32Array(mesh.bounds[0]))
    device.queue.writeBuffer(meshValues, 16, new Float32Array(mesh.bounds[1]))
    device.queue.writeBuffer(meshValues, 32, new Float32Array([mesh.thickness]))
  }
  const underGroup = () => {
    const entries: GPUBindGroupEntry[] = []
    if (groundValues && groundNow) {
      entries.push(
        { binding: 0, resource: { buffer: groundValues } },
        { binding: 1, resource: groundNow.heights.createView() },
        { binding: 2, resource: groundNow.tops.createView() },
      )
    }
    if (meshValues && mesh) {
      entries.push(
        { binding: 3, resource: { buffer: meshValues } },
        { binding: 4, resource: mesh.texture.createView() },
      )
    }
    return entries.length > 0
      ? device.createBindGroup({ layout: kit.find.getBindGroupLayout(1), entries })
      : undefined
  }
  let under = underGroup()

  // ---- the particles
  const grainContacts = grains ? storage(grains.room * 2 * CONTACT_BYTES, 'grains') : undefined
  const grainGroups = grains?.ends.map((end) => ({
    find: group(kit.grainsFind, {
      0: params,
      1: end,
      2: start,
      3: cubeBuffer,
      4: softs,
      5: grid,
      6: grainContacts as GPUBuffer,
      7: sums,
      8: fieldView,
      9: sampler,
      10: materials,
      11: grains.properties,
    }),
    meet: group(kit.grainsMeet, {
      0: params,
      1: end,
      2: grains.began,
      3: start,
      4: origins,
      5: cubeBuffer,
      6: grainContacts as GPUBuffer,
      7: sums,
    }),
  }))
  let grainCount = 0

  // ---- the hand that holds one
  const grabbed = storage(nodeCount * 16, 'grabbed')
  const handle = uniform(16, 'handle')
  const grabGroup = group(kit.grab, {
    0: params,
    1: nodes,
    2: grabbed,
    3: handle,
    4: rests,
    5: softs,
  })
  let grabbing = false

  const over = (count: number) => Math.ceil(count / 64)
  const nodeGroups = over(nodeCount)
  const pointGroups = over(pointCount)
  let values: readonly SoftValues[] = bodies
  let substeps = 0
  let steps = 3
  let firm = false

  /** The values of the bodies, and what depends on how long a substep is. */
  const writeValues = () => {
    const whole = step / substeps
    const h = whole / steps
    paramFloats[0] = h
    paramFloats.set([whole, steps], 136)
    paramsStale = true
    firm = false
    values.forEach(({ stiffness, volume, firmness, damping }, body) => {
      const { cage, mass } = bodies[body]
      // The material, from its stiffness (Young's modulus) and how much it keeps its volume
      // (the Poisson ratio): µ, which resists a change of shape, and λ, one of volume. No
      // stiffer than the substep can solve: see STIFFEST. A node inside weighs as a full cube.
      const full = cage.cubes.reduce((sum, cube) => sum + cube.fill, 0)
      const most = (STIFFEST * (mass / full)) / (cage.side * h * h)
      const young = Math.min(stiffness * 1000, most)
      const poisson = POISSON * volume
      const mu = young / (2 * (1 + poisson))
      // the λ of the formulas of springs and beams, plus µ: this material counts it so (Smith, de
      // Goes and Kim, 2018), and with µ alone it still holds itself when it keeps no volume
      const lambda = (young * poisson) / ((1 + poisson) * (1 - 2 * poisson)) + mu
      // `firmness` and `damping` are shares taken in a whole step
      let share = 1 - (1 - firmness) ** (1 / (substeps * steps))
      // A light body that holds a heavy one goes toward it farther than that comes: together no
      // more than the two are apart, or each pass would send them past each other.
      for (const { by } of bodies[body].carried) {
        share = Math.min(share, 1 / (1 + (yields.get(by.index) ?? 0)))
      }
      const brake = 1 - (1 - damping) ** (1 / (substeps * steps))
      softFloats.set([mu, lambda, brake, share], (body * SOFT_BYTES) / 4 + 20)
      if (firmness > 0) firm = true
    })
    device.queue.writeBuffer(softs, 0, softData)
    // with no firmness the passes that write these do not run, and nothing is due to who holds
    if (!firm) device.queue.writeBuffer(wholes, 0, new Float32Array(wholes.size / 4))
    for (const { buffer, data } of parts) {
      new Float32Array(data.buffer)[3] = h
      device.queue.writeBuffer(buffer, 0, data)
    }
    // what a rigid body asleep is told of a point that moves, as for a particle: more than 10 cm/s
    // is not at rest, more than 50 cm/s is moving for real
    device.queue.writeBuffer(touchValues, 16, new Float32Array([0.1 * whole, 0.5 * whole, whole]))
    lefts.forEach((buffer, k) => {
      device.queue.writeBuffer(buffer, 0, new Float32Array([Math.max(1 - (k + 1) / steps, 0)]))
    })
  }
  const setGravity = (given: Gravity) => {
    const table = gravityTable(given)
    paramWords[11] = table.count
    paramFloats.set(table.sources, 12)
    paramsStale = true
  }
  setGravity(gravity)

  /**
   * A pass over the material. The colors forward in one small step and backward in the next, the
   * same in every substep. Always forward, each pass leans the same way, and a soft ball let down
   * on the floor crept half a meter along it before it came to rest.
   */
  const hold = (dispatch: Dispatch, k: number) => {
    const list = k % 2 === 0 ? materialGroups : [...materialGroups].reverse()
    for (const { group, workgroups } of list) {
      dispatch('soft material', kit.material, group, workgroups)
    }
  }

  const carry = (dispatch: Dispatch, pass: ReturnType<typeof carryOf>, second?: GPUBindGroup) => {
    if (pass) dispatch('soft carry', pass.pipeline, pass.group, carrying.length, second)
  }

  return {
    nodeCount,
    pointCount,
    cubeCount,
    /** Four sets of four numbers for each node, for who draws: see soft-draw.wgsl. */
    drawnBuffer: drawn,
    /** Where each node is now and 1 / its mass, and how fast it goes: for a test, and the hand. */
    nodeBuffer: start,
    velocityBuffer: velocities,
    /** The nodes of each body, in the order given. */
    places,

    /** What a step needs before it is encoded: values that changed are written now. */
    ready(count: number) {
      if (count !== substeps) {
        substeps = count
        writeValues()
      }
      if (paramsStale) {
        device.queue.writeBuffer(params, 0, paramData)
        paramsStale = false
      }
    },
    /** The start of a substep, before any pass is open: with where the hand is, from its path. */
    clear(encoder: GPUCommandEncoder, path?: GPUBuffer, entry = 0) {
      encoder.clearBuffer(counts)
      encoder.copyBufferToBuffer(start, 0, origins, 0, start.size)
      if (grabbing && path) encoder.copyBufferToBuffer(path, entry * 16, handle, 0, 16)
    },
    /** What the bodies are near, and the small steps. After the rigid bodies went on. */
    begin(dispatch: Dispatch) {
      carry(dispatch, carryLeap)
      dispatch('soft find', kit.ahead, aheadGroup, nodeGroups)
      carry(dispatch, carryBegin)
      dispatch('soft find', kit.clear, clearGroup, nodeGroups)
      dispatch('soft grid', kit.count, countGroup, over(cubeCount))
      dispatch('soft grid', kit.blocks, blocksGroup, over(blockCount))
      dispatch('soft grid', kit.scan, scanGroup, 1)
      dispatch('soft grid', kit.ends, endsGroup, over(blockCount))
      dispatch('soft grid', kit.fill, fillGroup, over(cubeCount))
      dispatch('soft find', kit.find, findGroup, pointGroups, under)
      dispatch('soft crates', kit.place, placeGroup, pointGroups)
      dispatch('soft probes', kit.probesFind, probesFindGroup, over(probeCount), hullsNow().probes)
      dispatch('soft crates', kit.touch, touchGroup, pointGroups, hullsNow().touch)
      dispatch('soft probes', kit.probesWeigh, probesWeighGroup, over(probeCount), hullsNow().weigh)
      dispatch('soft crates', kit.near, nearGroup, pointGroups, hullsNow().near)
      dispatch('soft crates', kit.tally, tallyGroup, pointGroups)
      for (let k = 0; k < steps; k++) {
        dispatch('soft predict', kit.predict, predictGroup, nodeGroups)
        carry(dispatch, carryPlaces[k])
        if (grabbing) dispatch('soft grab', kit.grab, grabGroup, nodeGroups)
        if (firm) {
          dispatch('soft whole', kit.wholes, wholeGroup, Math.ceil(bodies.length / 16))
          dispatch('soft whole', kit.pull, pullGroup, nodeGroups)
        }
        hold(dispatch, k)
        dispatch('soft contacts', kit.meet, meetGroups[k], pointGroups)
        dispatch('soft probes', kit.probesPush, probesPushGroups[k], over(probeCount))
        dispatch('soft contacts', kit.apply, applyGroup, nodeGroups)
        carry(dispatch, carryGather, hullsNow().gather)
        dispatch('soft finish', kit.finish, finishGroup, nodeGroups)
      }
      carry(dispatch, carryGive)
      dispatch('soft crates', kit.shove, shoveGroup, pointGroups)
      dispatch('soft probes', kit.probesShove, probesShoveGroup, over(probeCount))
    },
    /** The particles and the soft bodies push each other. `end`: where the rounds left them. */
    meet(dispatch: Dispatch, end: number) {
      const those = grainCount > 0 ? grainGroups?.[end] : undefined
      if (!those) return
      dispatch('soft grains', kit.clear, clearGroup, nodeGroups)
      dispatch('soft grains', kit.grainsFind, those.find, over(grainCount))
      for (let r = 0; r < GRAIN_ROUNDS; r++) {
        dispatch('soft grains', kit.grainsMeet, those.meet, over(grainCount))
        dispatch('soft grains', kit.late, lateGroup, nodeGroups)
      }
    },
    finish(dispatch: Dispatch) {
      dispatch('soft finish', kit.last, lastGroup, nodeGroups)
      carry(dispatch, carryFollow, hullsNow().follow)
    },
    /** At the end of a step, for who draws. */
    draw(dispatch: Dispatch) {
      dispatch('soft draw', kit.draw, drawGroup, nodeGroups)
    },

    setGravity,
    /** The floor and the walls, as the particles have them, and the row of each one's material. */
    setWalls(walls: readonly (readonly number[])[], rows: readonly number[]) {
      paramWords[7] = walls.length
      paramWords[8] = rows.reduce((bits, row, k) => bits | ((row & 31) << (5 * k)), 0) >>> 0
      walls.forEach((wall, k) => {
        paramFloats.set(wall, 76 + k * 4)
      })
      paramsStale = true
    },
    /** The part of g × h² under which a node stays where it was, for each material. */
    setStill(parts: readonly number[]) {
      paramFloats.fill(0, 100, 132)
      paramFloats.set(parts.slice(0, 32), 100)
      paramsStale = true
    },
    setDrag(drag: number) {
      paramFloats[10] = drag
      paramsStale = true
    },
    /** How many particles are in the world, and their material where they have one for all. */
    setGrains(count: number, row: number) {
      if (grainCount === count && paramWords[133] === row) return
      grainCount = grains ? count : 0
      paramWords[133] = row
      paramWords[134] = grainCount
      paramsStale = true
    },
    /** Small steps in a substep of the world. */
    setSteps(count: number) {
      if (count !== steps) substeps = 0 // the values are written again, for steps of that length
      steps = Math.min(count, MOST_STEPS)
    },
    setValues(given: readonly SoftValues[]) {
      values = given
      substeps = 0
    },
    setGround(given: GroundOnGpu) {
      if (!groundValues) return
      groundNow = given
      writeGround(given)
      under = underGroup()
    },
    /** The rows of the materials of the ground and of the mesh, in the table of pairs. */
    setUnderRows(groundRow: number, meshRow: number) {
      if (groundValues) device.queue.writeBuffer(groundValues, 28, new Uint32Array([groundRow]))
      if (meshValues) device.queue.writeBuffer(meshValues, 28, new Uint32Array([meshRow]))
    },
    /** Takes hold of nodes, as the particle passes do of particles; with nothing, lets go. */
    grab(held?: Float32Array) {
      grabbing = held !== undefined
      if (held) device.queue.writeBuffer(grabbed, 0, held)
    },
    destroy() {
      for (const each of buffers) each.destroy()
      fields.destroy()
    },
  }
}
export type SoftPasses = ReturnType<typeof makeSoftPasses>

/**
 * The steps of a world with soft bodies and rigid ones and no particle: what `encode` of the
 * particles does, with the passes of the bodies taking their turns among these.
 */
export function encodeSoft(
  encoder: GPUCommandEncoder,
  soft: SoftPasses,
  crates: Pick<BodyPasses, 'record'>,
  substeps: number,
  path?: GPUBuffer,
  from = 0,
): void {
  const cratePasses = crates.record(encoder)
  soft.ready(substeps)
  let pass: GPUComputePassEncoder | undefined
  const dispatch: Dispatch = (_, pipeline, group, workgroups, second) => {
    if (workgroups === 0) return
    pass ??= encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, group)
    if (second) pass.setBindGroup(1, second)
    pass.dispatchWorkgroups(workgroups)
  }
  const close = () => {
    pass?.end()
    pass = undefined
  }
  for (let s = 0; s < substeps; s++) {
    if (s === 0) cratePasses.stepStart()
    cratePasses.substepBegin()
    cratePasses.pause()
    soft.clear(encoder, path, from + s)
    soft.begin(dispatch)
    close()
    cratePasses.substepSolve()
    if (s === substeps - 1) cratePasses.stepEnd()
    cratePasses.pause()
    soft.finish(dispatch)
    if (s === substeps - 1) soft.draw(dispatch)
    close()
  }
}
