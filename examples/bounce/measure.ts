// The bounce, measured on the GPU: the scenes of docs/topics/restitution.mjs, run with the
// engine's `World` and read back after every step. With ?measure in the address of the page; with
// &report=<address> the numbers are sent there too, for a browser with no window.
//
// A world for each scene, one after the other on the same device.

import { BODY_FLOATS, Body, type BodyOptions, Ground, World, type WorldOptions } from 'force-gpu'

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
): Promise<void> {
  const world = new World({ device, ...options })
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

  // ?measure=cost runs only the last part.
  if (new URLSearchParams(location.search).get('measure') !== 'cost') {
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
    const crates: BodyOptions[] = Array.from({ length: 4096 }, (_, k) => ({
      shape: { box: [0.4, 0.4, 0.4] },
      position: [
        ((k % 16) - 7.5) * 0.5,
        0.3 + Math.floor(k / 256) * 0.5,
        ((Math.floor(k / 16) % 16) - 7.5) * 0.5,
      ],
    }))
    const world = new World({ device, ...floor, restitution: e, sleepAfter: 0 })
    world.add(...crates.map((crate) => new Body(crate)))
    await world.init()
    for (let k = 0; k < settle * 0.6; k++) world.run(100)
    await device.queue.onSubmittedWorkDone()
    const began = performance.now()
    for (let k = 0; k < 30; k++) world.run(10)
    await device.queue.onSubmittedWorkDone()
    say(`  e ${e}, after ${settle} s: ${((performance.now() - began) / 300).toFixed(2)} ms a step`)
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

  say('done')
  const report = new URLSearchParams(location.search).get('report')
  if (report) await fetch(report, { method: 'POST', body: lines.join('\n') })
}
