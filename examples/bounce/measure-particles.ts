// The friction of particles by material, measured on the GPU (decision 101): with
// ?measure=particles in the address of the page of the demo. A world for each scene, read back
// at the end. With ?measure=particles-cost&kind=plain|sized|materials, what a step of a heap of
// loose particles costs with each kind of round; with kind=bodies|bodies-sized, of a heap that
// buries 49 crates.
//
// The engine is taken whole, so that the cost can be measured on a version with no materials.

import * as force from 'force-gpu'

const G = 9.81
const STEP = 1 / 60
type Material = InstanceType<typeof force.Material>

/** Where every particle of a world is: four numbers each, in the order the GPU keeps them. */
async function positionsOf(device: GPUDevice, world: force.World): Promise<Float32Array> {
  const buffer = world.particles?.buffer
  if (!buffer) throw new Error('the world has no particles')
  const copy = device.createBuffer({
    size: buffer.size,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  const encoder = device.createCommandEncoder()
  encoder.copyBufferToBuffer(buffer, 0, copy, 0, buffer.size)
  device.queue.submit([encoder.finish()])
  await copy.mapAsync(GPUMapMode.READ)
  const data = new Float32Array(copy.getMappedRange()).slice()
  copy.unmap()
  copy.destroy()
  return data
}

const percent = (f: number) => `${f >= 0 ? '+' : ''}${(f * 100).toFixed(1)}%`

/** A column of particles, 16 × 16 wide, dropped from just above the floor: four numbers each. */
function column(count: number, radius: number): Float32Array {
  const positions = new Float32Array(count * 4)
  for (let k = 0; k < count; k++) {
    positions.set(
      [
        ((k % 16) - 7.5) * 2.1 * radius + ((k * 7) % 5) * 0.001,
        radius * 1.5 + Math.floor(k / 256) * 2.1 * radius,
        ((Math.floor(k / 16) % 16) - 7.5) * 2.1 * radius + ((k * 3) % 7) * 0.001,
        1,
      ],
      k * 4,
    )
  }
  return positions
}

export async function measureParticles(
  device: GPUDevice,
  say: (line: string) => void,
): Promise<void> {
  const { World, Ground, Particles, Material, Cloth } = force
  const radius = 0.05

  say('One particle pushed at 2 m/s along a floor: how far it slides, against v² / 2µg')
  const slide = async (
    label: string,
    mus: number[],
    make: () => { world: force.World; materials: (Material | undefined)[] },
  ) => {
    const { world, materials } = make()
    materials.forEach((material, k) => {
      world.add(
        new Particles({
          positions: new Float32Array([0, radius, k * 2, 1]),
          velocities: new Float32Array([2, 0, 0]),
          material,
        }),
      )
    })
    await world.init()
    world.run(600)
    const data = await positionsOf(device, world)
    const parts = mus.map((mu, k) => {
      // each particle keeps its lane along z
      let far = Number.NaN
      for (let i = 0; i < data.length; i += 4)
        if (Math.abs(data[i + 2] - k * 2) < 0.5) far = data[i]
      const asked = 4 / (2 * mu * G)
      return `µ ${mu.toFixed(3)}: ${far.toFixed(3)} m (${asked.toFixed(3)}, ${percent(far / asked - 1)})`
    })
    say(`  ${label}: ${parts.join('; ')}`)
    world.destroy()
  }
  const rubber = new Material({ friction: 1 })
  const ice = new Material({ friction: 0.05 })
  await slide('no material, one set, the rounds with one material for all', [0.5], () => ({
    world: new World({ device, ground: new Ground(), particles: { radius } }),
    materials: [undefined],
  }))
  await slide(
    "rubber, none and ice on a floor of the world's material",
    [Math.sqrt(0.5), 0.5, Math.sqrt(0.025)],
    () => ({
      world: new World({ device, ground: new Ground(), particles: { radius } }),
      materials: [rubber, undefined, ice],
    }),
  )
  await slide('the same on a floor of ice', [Math.sqrt(0.05), Math.sqrt(0.025), 0.05], () => ({
    world: new World({ device, ground: new Ground({ material: ice }), particles: { radius } }),
    materials: [rubber, undefined, ice],
  }))
  await slide(
    "rubber and the floor told to be 0.2, the particles' friction set to 0.1",
    [0.2, Math.sqrt(0.05)],
    () => {
      const world = new World({ device, ground: new Ground(), particles: { radius } })
      world.pair(rubber, world.material, { friction: 0.2 })
      world.particles?.set({ friction: 0.1 })
      return { world, materials: [rubber, undefined] }
    },
  )

  // A set that waits out of the world keeps its material (decision 101): let in, taken out and
  // let in again, it slides each time as its material says.
  {
    const world = new World({ device, ground: new Ground(), particles: { radius } })
    const stays = new Particles({ positions: new Float32Array([0, radius, -2, 1]) })
    const comes = new Particles({
      positions: new Float32Array([0, radius, 0, 1]),
      velocities: new Float32Array([2, 0, 0]),
      material: ice,
    })
    world.add(stays)
    world.prepare(comes)
    await world.init()
    const far = async () => {
      const data = await positionsOf(device, world)
      let x = Number.NaN
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i + 2]) < 0.5) x = data[i]
      return x
    }
    world.run(60)
    world.add(comes)
    world.run(600)
    const first = await far()
    world.remove(comes)
    world.run(60)
    const count = world.particles?.count
    world.add(comes)
    world.run(600)
    const second = await far()
    say(
      `  ice prepared and let in: ${first.toFixed(3)} m (asked 1.289); taken out, ${count} particle left; let in again: ${second.toFixed(3)} m`,
    )
    world.destroy()
  }

  say(
    'A column of 2048 particles let go on a floor of the same material: how high and how wide the heap is after 8 s',
  )
  const heap = async (label: string, make: () => { world: force.World; material?: Material }) => {
    const { world, material } = make()
    world.add(new Particles({ positions: column(2048, radius), material }))
    await world.init()
    world.run(480)
    const data = await positionsOf(device, world)
    let top = 0
    const far: number[] = []
    for (let i = 0; i < data.length; i += 4) {
      top = Math.max(top, data[i + 1])
      far.push(Math.hypot(data[i], data[i + 2]))
    }
    far.sort((a, b) => a - b)
    // the radius that holds nine particles in ten: a few always roll away
    say(
      `  ${label}: ${(top + radius).toFixed(2)} m high, ${far[Math.floor(far.length * 0.9)].toFixed(2)} m wide`,
    )
    world.destroy()
  }
  for (const mu of [0.05, 0.2, 0.5]) {
    await heap(`µ ${mu} as the friction of the particles, one material for all`, () => ({
      world: new World({
        device,
        ground: new Ground(),
        friction: mu,
        particles: { radius, friction: mu },
      }),
    }))
    await heap(`µ ${mu} as a material of the set and of the floor`, () => {
      const material = new Material({ friction: mu })
      return {
        world: new World({ device, ground: new Ground({ material }), particles: { radius } }),
        material,
      }
    })
  }

  say(
    'A cloth of 24 × 24 lying on a floor, then gravity tilted by 4 m/s² along it: how far its middle goes in 2 s',
  )
  for (const [label, material] of [
    ['rubber, µ 0.71 with the floor: it should hold', rubber],
    ['none, 0.5: it should hold', undefined],
    ['wood of 0.2, 0.32 with the floor: 1.80 m asked', new Material({ friction: 0.2 })],
    ['ice, 0.16: 4.90 m asked', ice],
  ] as [string, Material | undefined][]) {
    const world = new World({ device, ground: new Ground(), particles: { radius } })
    const cloth = new Cloth({
      columns: 24,
      rows: 24,
      position: [0, radius * 1.2, 0],
      turn: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2],
      material,
    })
    world.add(cloth)
    await world.init()
    world.run(30) // it lands
    const before = await positionsOf(device, world)
    // no way to push a cloth yet but gravity: a floor that tilts would be a wall; so tilt gravity
    world.set({ gravity: [4, -9.81, 0] })
    world.run(120)
    const after = await positionsOf(device, world)
    const mean = (data: Float32Array) => {
      let sum = 0
      for (let i = 0; i < data.length; i += 4) sum += data[i]
      return sum / (data.length / 4)
    }
    say(`  ${label}: ${(mean(after) - mean(before)).toFixed(2)} m`)
    world.destroy()
  }
}

/**
 * The friction between a particle and a rigid body, by their two materials (decision 102): with
 * ?measure=particles-bodies.
 */
export async function measureParticlesOnBodies(
  device: GPUDevice,
  say: (line: string) => void,
): Promise<void> {
  const { World, Ground, Particles, Material, Body } = force
  const radius = 0.05
  const rubber = new Material({ friction: 1 })
  const ice = new Material({ friction: 0.05 })
  const asked = (mu: number) => 4 / (2 * mu * G)

  say('One particle pushed at 2 m/s along the top of a fixed slab: how far it slides, v² / 2µg')
  const onSlab = async (
    label: string,
    mus: number[],
    materials: (Material | undefined)[],
    slab: Material | undefined,
    setup?: (world: force.World) => void,
  ) => {
    const world = new World({ device, ground: new Ground(), particles: { radius } })
    setup?.(world)
    world.add(
      new Body({
        type: 'fixed',
        shape: { box: [60, 1, 8] },
        position: [25, 0.5, 2],
        ...(slab && { material: slab }),
      }),
    )
    materials.forEach((material, k) => {
      world.add(
        new Particles({
          positions: new Float32Array([0, 1 + radius, k * 2, 1]),
          velocities: new Float32Array([2, 0, 0]),
          material,
        }),
      )
    })
    await world.init()
    world.run(900)
    const data = await positionsOf(device, world)
    const parts = mus.map((mu, k) => {
      let far = Number.NaN
      for (let i = 0; i < data.length; i += 4)
        if (Math.abs(data[i + 2] - k * 2) < 0.5) far = data[i]
      return `µ ${mu.toFixed(3)}: ${far.toFixed(3)} m (${asked(mu).toFixed(3)}, ${percent(far / asked(mu) - 1)})`
    })
    say(`  ${label}: ${parts.join('; ')}`)
    world.destroy()
  }
  await onSlab('no material, one set, a slab of none', [0.5], [undefined], undefined)
  await onSlab(
    'rubber, none and ice on a slab of none',
    [Math.sqrt(0.5), 0.5, Math.sqrt(0.025)],
    [rubber, undefined, ice],
    undefined,
  )
  await onSlab(
    'the same on a slab of ice',
    [Math.sqrt(0.05), Math.sqrt(0.025), 0.05],
    [rubber, undefined, ice],
    ice,
  )
  await onSlab('no material, one set, a slab of ice', [Math.sqrt(0.025)], [undefined], ice)
  await onSlab(
    "rubber and ice told to be 0.3, the particles' friction set to 0.1, a slab of ice",
    [0.3, Math.sqrt(0.005)],
    [rubber, undefined],
    ice,
    (world) => {
      world.pair(rubber, ice, { friction: 0.3 })
      world.particles?.set({ friction: 0.1 })
    },
  )

  say('A crate pushed at 2 m/s along a carpet of particles that never move: how far it slides')
  for (const [label, mu, crate, carpet] of [
    ['a crate of none on a carpet of none', 0.5, undefined, undefined],
    ['a crate of rubber on a carpet of none', Math.sqrt(0.5), rubber, undefined],
    ['a crate of none on a carpet of ice', Math.sqrt(0.025), undefined, ice],
    ['a crate of ice on a carpet of ice', 0.05, ice, ice],
  ] as [string, number, Material | undefined, Material | undefined][]) {
    const world = new World({ device, particles: { radius }, sleepAfter: 0 })
    // a carpet 1 m wide and as long as the crate goes, a particle every diameter, none of which
    // ever moves: 0 in the fourth number
    const long = Math.ceil((asked(mu) + 2) / (2 * radius))
    const positions = new Float32Array(long * 11 * 4)
    for (let k = 0; k < long * 11; k++)
      positions.set(
        [-1 + (k % long) * 2 * radius, 0, (Math.floor(k / long) - 5) * 2 * radius, 0],
        k * 4,
      )
    world.add(new Particles({ positions, ...(carpet && { material: carpet }) }))
    world.add(
      new Body({
        shape: { box: [0.6, 0.2, 0.6] },
        position: [0, radius + 0.1, 0],
        velocity: [2, 0, 0],
        ...(crate && { material: crate }),
      }),
    )
    await world.init()
    world.run(Math.ceil((2 / (mu * G) + 2) * 60))
    const size = world.bodyCount * 24 * 4
    const copy = device.createBuffer({
      size,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyBufferToBuffer(world.bodyBuffer, 0, copy, 0, size)
    device.queue.submit([encoder.finish()])
    await copy.mapAsync(GPUMapMode.READ)
    const row = new Float32Array(copy.getMappedRange()).slice(0, 24)
    copy.unmap()
    copy.destroy()
    say(
      `  ${label}, µ ${mu.toFixed(3)}: ${row[0].toFixed(3)} m, ${row[1].toFixed(3)} m high (${asked(mu).toFixed(3)}, ${percent(row[0] / asked(mu) - 1)})`,
    )
    world.destroy()
  }
}

/** What a step costs on a heap of loose particles of one size, with one kind of round. */
export async function particlesCost(device: GPUDevice, say: (line: string) => void): Promise<void> {
  const { World, Ground, Particles } = force
  const kind = new URLSearchParams(location.search).get('kind') ?? 'plain'
  if (kind === 'cloth') {
    // A cloth on a floor with one friction for all, 0.316, and gravity tilted by 4 m/s² along the
    // floor: it should go 1.80 m in 2 s. With no material, to run on a version that has none.
    const world = new World({
      device,
      ground: new Ground(),
      friction: 0.316,
      particles: { radius: 0.05, friction: 0.316 },
    })
    world.add(
      new force.Cloth({
        columns: 24,
        rows: 24,
        position: [0, 0.06, 0],
        turn: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2],
      }),
    )
    await world.init()
    world.run(30)
    const before = await positionsOf(device, world)
    world.set({ gravity: [4, -9.81, 0] })
    world.run(120)
    const after = await positionsOf(device, world)
    const mean = (data: Float32Array) => {
      let sum = 0
      for (let i = 0; i < data.length; i += 4) sum += data[i]
      return sum / (data.length / 4)
    }
    say(
      `  a cloth, one friction of 0.316 for all: ${(mean(after) - mean(before)).toFixed(2)} m (1.80 asked)`,
    )
    world.destroy()
    return
  }
  const radius = 0.05
  const count = 65536
  for (let round = 0; round < 3; round++) {
    const world = new World({
      device,
      ground: new Ground(),
      particles: { radius, sizes: kind === 'sized' || kind === 'bodies-sized' },
    })
    const material = kind === 'materials' ? new force.Material({ friction: 0.5 }) : undefined
    world.add(new Particles({ positions: column(count, radius), ...(material && { material }) }))
    // kind=bodies, or bodies-sized: 49 crates on the floor under the heap, which buries them
    if (kind.startsWith('bodies')) {
      for (let k = 0; k < 49; k++) {
        world.add(
          new force.Body({
            shape: { box: [0.3, 0.3, 0.3] },
            position: [((k % 7) - 3) * 0.5, 0.15, (Math.floor(k / 7) - 3) * 0.5],
          }),
        )
      }
    }
    await world.init()
    for (let k = 0; k < 6; k++) world.run(50)
    await device.queue.onSubmittedWorkDone()
    const began = performance.now()
    for (let k = 0; k < 20; k++) world.run(10)
    await device.queue.onSubmittedWorkDone()
    say(
      `  ${kind}, ${count} particles: ${((performance.now() - began) / 200).toFixed(2)} ms a step`,
    )
    world.destroy()
  }
}
