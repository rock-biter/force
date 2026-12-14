// The bounce, measured on the GPU: the scenes of docs/topics/restitution.mjs, run with the
// engine's `World` and read back after every step. With ?measure in the address of the page; with
// &report=<address> the numbers are sent there too, for a browser with no window.
//
// A world for each scene, one after the other on the same device.

import {
  BODY_FLOATS,
  Body,
  type BodyOptions,
  Ground,
  Material,
  World,
  type WorldOptions,
} from 'force-gpu'
import {
  measureParticles,
  measureParticlesBounce,
  measureParticlesOnBodies,
  particlesCost,
} from './measure-particles.js'

const G = 9.81
const STEP = 1 / 60

interface Row {
  position: number[]
  velocity: number[]
  spin: number[]
  mass: number
  asleep: number
}

/** Runs a world of these bodies for so many seconds, and calls `each` with its rows after every step. */
async function run(
  device: GPUDevice,
  options: WorldOptions,
  bodies: BodyOptions[],
  seconds: number,
  each: (rows: Row[], step: number) => void,
  setup?: (world: World) => void,
): Promise<void> {
  const world = new World({ device, ...options })
  setup?.(world)
  world.add(...bodies.map((body) => new Body(body)))
  await world.init()
  const size = world.bodyCount * BODY_FLOATS * 4
  const copy = device.createBuffer({
    size,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  for (let step = 0; step < seconds / STEP; step++) {
    world.run(1)
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(world.bodyBuffer, 0, copy, 0, size)
    device.queue.submit([encoder.finish()])
    await copy.mapAsync(GPUMapMode.READ)
    const data = new Float32Array(copy.getMappedRange())
    const rows: Row[] = []
    for (let i = 0; i < world.bodyCount; i++) {
      const c = data.subarray(i * BODY_FLOATS, (i + 1) * BODY_FLOATS)
      rows.push({
        position: [c[0], c[1], c[2]],
        mass: c[3],
        velocity: [c[8], c[9], c[10]],
        spin: [c[12], c[13], c[14]],
        asleep: c[19],
      })
    }
    copy.unmap()
    each(rows, step)
  }
  copy.destroy()
  world.destroy()
}

const length = (v: number[]) => Math.hypot(v[0], v[1], v[2])
const percent = (f: number) => `${f >= 0 ? '+' : ''}${(f * 100).toFixed(1)}%`
const floor = { ground: new Ground() }

/** The top of the first bounce of body 0, above where it rests: the highest it gets after it first rises. */
function firstTop(rest: number) {
  let top = 0
  let risen = false
  let done = false
  return {
    see(row: Row) {
      if (done) return
      if (row.velocity[1] > 0.05) risen = true
      if (!risen) return
      top = Math.max(top, row.position[1] - rest)
      if (row.velocity[1] < 0 && row.position[1] - rest < 0.8 * top) done = true
    },
    get top() {
      return top
    },
  }
}

export async function measure(device: GPUDevice): Promise<void> {
  const lines: string[] = []
  const say = (line: string) => {
    lines.push(line)
    output.textContent = lines.join('\n')
  }
  const output = document.createElement('pre')
  output.id = 'measure'
  document.body.append(output)

  /** Drops 4096 crates in a heap, lets them land, and says what a step costs and how many still move. */
  const heap = async (label: string, e: number, settle: number, materials: Material[] = []) => {
    const crates: BodyOptions[] = Array.from({ length: 4096 }, (_, k) => ({
      shape: { box: [0.4, 0.4, 0.4] },
      position: [
        ((k % 16) - 7.5) * 0.5,
        0.3 + Math.floor(k / 256) * 0.5,
        ((Math.floor(k / 16) % 16) - 7.5) * 0.5,
      ],
      // with materials, the crates take one each in turn: neighbours are of different ones
      ...(materials.length > 0 && {
        material: materials[(k + Math.floor(k / 16)) % materials.length],
      }),
    }))
    const world = new World({ device, ...floor, restitution: e, sleepAfter: 0 })
    world.add(...crates.map((crate) => new Body(crate)))
    await world.init()
    for (let k = 0; k < settle * 0.6; k++) world.run(100)
    await device.queue.onSubmittedWorkDone()
    const began = performance.now()
    for (let k = 0; k < 30; k++) world.run(10)
    await device.queue.onSubmittedWorkDone()
    say(
      `  ${label}, after ${settle} s: ${((performance.now() - began) / 300).toFixed(2)} ms a step`,
    )
    // how many of the crates still move, when the clock stops
    const size = world.bodyCount * BODY_FLOATS * 4
    const copy = device.createBuffer({
      size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(world.bodyBuffer, 0, copy, 0, size)
    device.queue.submit([encoder.finish()])
    await copy.mapAsync(GPUMapMode.READ)
    const data = new Float32Array(copy.getMappedRange())
    let moving = 0
    for (let k = 0; k < world.bodyCount; k++) {
      const c = data.subarray(k * BODY_FLOATS, (k + 1) * BODY_FLOATS)
      if (Math.hypot(c[8], c[9], c[10]) + Math.hypot(c[12], c[13], c[14]) * 0.35 > 0.027) moving++
    }
    copy.unmap()
    copy.destroy()
    say(`    ${moving} of ${world.bodyCount} crates faster than 2.7 cm/s`)
    world.destroy()
  }
  const part = new URLSearchParams(location.search).get('measure')
  // ?measure=materials runs only the scenes of the materials, and what their table costs.
  if (part === null || part === '' || part === 'materials') await materialScenes(device, say)
  // ?measure=particles: the friction of particles by material; ?measure=particles-cost: its cost.
  // ?measure=particles-bodies: the friction between a particle and a rigid body.
  if (
    part === 'particles' ||
    part === 'particles-cost' ||
    part === 'particles-bodies' ||
    part === 'particles-bounce'
  ) {
    const scenes = {
      particles: measureParticles,
      'particles-cost': particlesCost,
      'particles-bodies': measureParticlesOnBodies,
      'particles-bounce': measureParticlesBounce,
    }
    await scenes[part](device, say)
    say('done')
    return
  }
  // ?measure=quick: the heap with no bounce, three times, to compare two versions of the code.
  if (part === 'quick') {
    for (let round = 0; round < 3; round++) await heap('e 0', 0, 25)
    say('done')
    return
  }
  if (part === 'materials') {
    say('What the table of pairs costs: the heap of 4096 crates, of one material and of eight')
    const eight = Array.from({ length: 8 }, (_, k) => new Material({ friction: 0.3 + 0.05 * k }))
    for (let round = 0; round < 3; round++) {
      await heap('one material', 0, 25)
      await heap('eight materials, frictions 0.3 to 0.65', 0, 25, eight)
    }
    say('done')
    return
  }
  // ?measure=cost runs only the last part.
  if (part !== 'cost') {
    say('A ball of 10 cm dropped on the floor: the top of its first bounce')
    for (const height of [1, 3])
      for (const e of [0, 0.2, 0.5, 0.8, 1]) {
        const first = firstTop(0.1)
        await run(
          device,
          { ...floor, restitution: e },
          [{ shape: { ball: 0.1 }, position: [0, height + 0.1, 0] }],
          4,
          (rows) => first.see(rows[0]),
        )
        const asked = e * e * height
        say(
          `  from ${height} m, e ${e}: ${first.top.toFixed(3)} m, asked ${asked.toFixed(3)} m${asked > 0 ? ` (${percent(first.top / asked - 1)})` : ''}`,
        )
      }

    say(
      'A box of 40 cm dropped flat from 1 m, e 0.5: its first top (0.25 m asked) and most spin (0 asked)',
    )
    {
      const first = firstTop(0.2)
      let spin = 0
      await run(
        device,
        { ...floor, restitution: 0.5 },
        [{ shape: { box: [0.4, 0.4, 0.4] }, position: [0, 1.2, 0] }],
        3,
        (rows) => {
          first.see(rows[0])
          spin = Math.max(spin, length(rows[0].spin))
        },
      )
      say(
        `  ${first.top.toFixed(3)} m (${percent(first.top / 0.25 - 1)}), ${spin.toFixed(2)} rad/s`,
      )
    }

    say(
      'At rest for 6 s, e 0.8, bodies that never sleep: fastest speed after 2 s, and how far the top rose',
    )
    const tower = (gap: number): BodyOptions[] =>
      Array.from({ length: 5 }, (_, k) => ({
        shape: { box: [0.4, 0.4, 0.4] },
        position: [0, 0.2 + gap + (0.4 + gap) * k, 0],
      }))
    for (const [name, bodies, settle] of [
      ['a ball', [{ shape: { ball: 0.1 }, position: [0, 0.1, 0] }], 0],
      ['a box', [{ shape: { box: [0.4, 0.4, 0.4] }, position: [0, 0.2, 0] }], 0],
      ['a tower of 5', tower(0), 0],
      ['a tower built 1 cm apart', tower(0.01), 0.05],
    ] as [string, BodyOptions[], number][])
      for (const e of [0, 0.8]) {
        let fastest = 0
        let highest = Number.NEGATIVE_INFINITY
        const start = (bodies.at(-1)?.position?.[1] ?? 0) - settle
        await run(device, { ...floor, restitution: e, sleepAfter: 0 }, bodies, 6, (rows, step) => {
          if (step > 2 / STEP)
            fastest = Math.max(fastest, ...rows.map((row) => length(row.velocity)))
          highest = Math.max(highest, (rows.at(-1)?.position[1] ?? 0) - start)
        })
        say(
          `  ${name}, e ${e}: ${(fastest * 1000).toFixed(2)} mm/s, ${(highest * 1000).toFixed(1)} mm`,
        )
      }

    say(
      'A ball thrown level at 3 m/s from 1 m, e 0.6, friction 0.5, no rolling resistance: after its first bounce (2.14 m/s and 21.4 rad/s asked)',
    )
    {
      let after: Row | undefined
      await run(
        device,
        { ...floor, restitution: 0.6, friction: 0.5, rolling: 0 },
        [{ shape: { ball: 0.1 }, position: [0, 1.1, 0], velocity: [3, 0, 0] }],
        1.5,
        (rows) => {
          if (!after && rows[0].velocity[1] > 0.05) after = rows[0]
        },
      )
      say(
        `  forward ${after?.velocity[0].toFixed(2)} m/s, turning ${after ? (-after.spin[2]).toFixed(1) : '-'} rad/s`,
      )
    }

    say('No gravity: a ball at 2 m/s hits a ball at rest; their speeds after (and asked)')
    for (const [mass, label] of [
      [1, 'the same mass'],
      [10, 'ten times heavier'],
    ] as [number, string][])
      for (const e of [0.5, 1]) {
        let last: Row[] = []
        await run(
          device,
          { gravity: [0, 0, 0], restitution: e },
          [
            { shape: { ball: 0.1 }, position: [-0.5, 0, 0], velocity: [2, 0, 0], mass: 1 },
            { shape: { ball: 0.1 }, position: [0, 0, 0], mass },
          ],
          1,
          (rows) => {
            last = rows
          },
        )
        const a = ((1 - e * mass) / (1 + mass)) * 2
        const b = ((1 + e) / (1 + mass)) * 2
        say(
          `  ${label}, e ${e}: ${last[0].velocity[0].toFixed(3)} (${a.toFixed(3)}) and ${last[1].velocity[0].toFixed(3)} (${b.toFixed(3)})`,
        )
      }

    say(
      '196 cubes thrown at random, 4 m apart, bounce 1, no friction: the most energy each ever has in 3 s, against its start',
    )
    for (const e of [1, 0.8]) {
      let seed = 7
      const random = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296
        return seed / 4294967296
      }
      const sides: number[] = []
      const cubes: BodyOptions[] = Array.from({ length: 196 }, (_, k) => {
        const side = 0.2 + 0.6 * random()
        sides.push(side)
        return {
          shape: { box: [side, side, side] },
          position: [((k % 14) - 6.5) * 4, 1.6, (Math.floor(k / 14) - 6.5) * 4],
          turn: [random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5],
          spin: [6 * (random() - 0.5), 6 * (random() - 0.5), 6 * (random() - 0.5)],
        }
      })
      const energy = (row: Row, k: number) =>
        0.5 * row.mass * length(row.velocity) ** 2 +
        0.5 * ((row.mass * sides[k] ** 2) / 6) * length(row.spin) ** 2 +
        row.mass * G * row.position[1]
      let before: number[] = []
      let most: number[] = []
      let last: number[] = []
      await run(
        device,
        { ...floor, restitution: e, friction: 0, sleepAfter: 0 },
        cubes,
        3,
        (rows, step) => {
          last = rows.map(energy)
          if (step === 0) {
            before = last
            most = [...last]
          }
          most = most.map((m, k) => Math.max(m, last[k]))
        },
      )
      const gains = most.map((m, k) => m / before[k] - 1)
      const left = last.reduce((sum, now, k) => sum + now / before[k], 0) / last.length - 1
      say(
        `  e ${e}: worst gain ${percent(Math.max(...gains))}, ${gains.filter((gain) => gain > 0.01).length} gained over 1%, energy left after 3 s ${percent(left)}`,
      )
    }
  }
  say(
    'What the bounce costs: 4096 crates dropped in a heap, left to land, then the time of 300 steps',
  )
  for (const [e, settle] of [
    [0, 25],
    [0.5, 25],
    [0.8, 25],
    [0.8, 60],
    [0, 25],
    [0.5, 25],
    [0.8, 25],
    [0.8, 60],
  ]) {
    await heap(`e ${e}`, e, settle)
  }

  say('done')
  const report = new URLSearchParams(location.search).get('report')
  if (report) await fetch(report, { method: 'POST', body: lines.join('\n') })
}

/**
 * The scenes of the materials (decisions 097, 098 and 100): things of different materials in one
 * world, each pair with its own bounce and friction.
 */
async function materialScenes(device: GPUDevice, say: (line: string) => void): Promise<void> {
  const rubber = new Material({ friction: 1, restitution: 0.8 })
  const wood = new Material({ friction: 0.5, restitution: 0.3 })
  const ice = new Material({ friction: 0.05 })
  const ball = (x: number, material?: Material): BodyOptions => ({
    shape: { ball: 0.1 },
    position: [x, 1.1, 0],
    material,
  })

  say("Three balls dropped from 1 m on a floor of the world's material, bounce 0: their first tops")
  const drop = async (label: string, asked: number[], setup?: (world: World) => void) => {
    const tops = [0, 1, 2].map(() => firstTop(0.1))
    await run(
      device,
      floor,
      [ball(-1, rubber), ball(0, wood), ball(1)],
      4,
      (rows) => {
        rows.forEach((row, k) => {
          tops[k].see(row)
        })
      },
      setup,
    )
    say(
      `  ${label}: rubber ${tops[0].top.toFixed(3)} (asked ${asked[0].toFixed(3)}), wood ${tops[1].top.toFixed(3)} (${asked[1].toFixed(3)}), none ${tops[2].top.toFixed(3)} (${asked[2].toFixed(3)})`,
    )
  }
  await drop('the larger bounce of the two', [0.64, 0.09, 0])
  await drop('rubber on the floor told to be 0.2', [0.04, 0.09, 0], (world) =>
    world.pair(rubber, world.material, { restitution: 0.2 }),
  )
  {
    const tops = [0, 1].map(() => firstTop(0.1))
    await run(
      device,
      { ground: new Ground({ material: rubber }) },
      [ball(-1, wood), ball(1)],
      4,
      (rows) => {
        rows.forEach((row, k) => {
          tops[k].see(row)
        })
      },
    )
    say(
      `  a floor of rubber: wood ${tops[0].top.toFixed(3)} (asked 0.640), none ${tops[1].top.toFixed(3)} (0.640)`,
    )
  }

  {
    // a material changed while the world runs: every body made of it follows
    const first = firstTop(0.1)
    await run(device, floor, [ball(0, rubber)], 4, (rows, step) => {
      if (step === 5) rubber.restitution = 0.3
      first.see(rows[0])
    })
    rubber.restitution = 0.8
    say(`  rubber changed to 0.3 while the ball falls: ${first.top.toFixed(3)} (asked 0.090)`)
  }

  say(
    'No gravity: a ball of rubber at 2 m/s hits a ball of no material, the same mass: speeds after',
  )
  {
    let last: Row[] = []
    await run(
      device,
      { gravity: [0, 0, 0] },
      [
        {
          shape: { ball: 0.1 },
          position: [-0.5, 0, 0],
          velocity: [2, 0, 0],
          mass: 1,
          material: rubber,
        },
        { shape: { ball: 0.1 }, position: [0, 0, 0], mass: 1 },
      ],
      1,
      (rows) => {
        last = rows
      },
    )
    say(
      `  ${last[0].velocity[0].toFixed(3)} (asked 0.200) and ${last[1].velocity[0].toFixed(3)} (1.800)`,
    )
  }

  say('Flat boxes pushed at 3 m/s along a floor: how far each slides, against v² / 2µg')
  const slide = async (
    label: string,
    options: WorldOptions,
    made: (Material | undefined)[],
    mus: number[],
    setup?: (world: World) => void,
  ) => {
    let start: Row[] = []
    let last: Row[] = []
    await run(
      device,
      options,
      made.map((material, k) => ({
        shape: { box: [0.4, 0.1, 0.4] },
        position: [0, 0.05, k * 2],
        velocity: [3, 0, 0],
        material,
      })),
      12,
      (rows, step) => {
        if (step === 0) start = rows
        last = rows
      },
      setup,
    )
    const parts = mus.map((mu, k) => {
      // the first step is already run when the rows are first read: it is counted back in
      const far = last[k].position[0] - start[k].position[0] + 3 * STEP
      const asked = 9 / (2 * mu * G)
      return `µ ${mu.toFixed(3)}: ${far.toFixed(2)} m (${asked.toFixed(2)}, ${percent(far / asked - 1)})`
    })
    say(`  ${label}: ${parts.join('; ')}`)
  }
  await slide(
    'rubber, none and ice on a floor of none',
    floor,
    [rubber, undefined, ice],
    [Math.sqrt(0.5), 0.5, Math.sqrt(0.025)],
  )
  await slide(
    'the same, with the smaller friction as the rule',
    { ...floor, mix: { friction: Math.min } },
    [rubber, undefined, ice],
    [0.5, 0.5, 0.05],
  )
  await slide(
    'rubber and none on a floor of ice',
    { ground: new Ground({ material: ice }) },
    [rubber, undefined],
    [Math.sqrt(0.05), Math.sqrt(0.025)],
  )
  await slide(
    "rubber on a floor of none told to be 0.2, and the floor's friction changed to 0.1 for none",
    floor,
    [rubber, undefined],
    [0.2, 0.1],
    (world) => {
      world.pair(world.material, rubber, { friction: 0.2 })
      world.set({ friction: 0.1 })
    },
  )
}
