---
title: Particles
group: API
order: 5
---

`Particles` is a set of loose particles: small spheres, joined to nothing, that fall, push each other
apart and pile up, as sand or grain does. A world holds as many sets as you give it. The set holds
where its particles start; the world copies them into its own buffers when it starts. How particles
meet is in [Particles and cells](./particles-and-cells.md).

```ts
import { Ground, Particles, World } from 'force-gpu'

const world = new World({ device, ground: new Ground(), particles: { radius: 0.1 } })

// two particles: x, y, z in meters and 1 / mass for each, the second of 2 kg
const positions = new Float32Array([0, 1, 0, 1, 0.05, 1.5, 0, 0.5])
// the first thrown up at 3 m/s, the second at rest: x, y, z in m/s for each
const velocities = new Float32Array([0, 3, 0, 0, 0, 0])
world.add(new Particles({ positions, velocities }))
await world.init()
```

A world takes particles only if it was made with `particles: { radius }`: every particle has that
radius, unless the world was made with `sizes: true`. See [World](./api-world.md#worldparticlesoptions).

## Constructor

```ts
new Particles(options: ParticlesOptions)
```

### ParticlesOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `positions` | `Float32Array` | m, 1/kg | required | Four numbers for each particle: where it starts, x, y and z, and 1 / its mass. 0 is a particle that never moves. |
| `sizes` | `Float32Array` | m | the world's radius for all | The radius of each particle, one number each. Only in a world made with `sizes: true`. |
| `velocities` | `Float32Array` | m/s | at rest | Three numbers for each particle: how fast it goes when it comes in. |
| `material` | `Material` | | the particles' own | From 0.2.2. What it is made of: how much it grips where it touches another thing. See [Material](./api-material.md#particles-ropes-and-cloths). |

With `sizes`, the world's `radius` is the radius of the largest particle: no particle of a set may
be larger, and the largest should be no more than 4 times the smallest
([decision 035](../decisions/035-sizes-up-to-four-to-one.md)). `world.add` and `world.prepare`
refuse a set with a particle larger than the world's radius, since the cells are sized for it; the
4 to 1 is advice, and is not checked.

### Throws

`RangeError` if `positions` is empty or not four numbers for each particle, or, after 0.23.2, has one
that is not a finite number or a 1 / mass below 0, as x, y and z alone often give; if `sizes` is not one
number for each particle or has one that is not more than 0, or `velocities` is not three numbers
for each particle or has one that is not a number.

`world.add` throws `Error` for a set given to a world made without `particles`, and for a set with
`sizes` in a world made without `sizes: true`; and `RangeError` for a set with a radius larger than
the world's.

## Properties

| Property | Type | What it is |
| --- | --- | --- |
| `positions` | `Float32Array` | The array you gave, not a copy. |
| `sizes` | `Float32Array \| undefined` | The array you gave, if any. |
| `velocities` | `Float32Array \| undefined` | The array you gave, if any. |
| `material` | `Material \| undefined` | The material you gave, if any. |
| `count` | `number` | How many particles the set has: `positions.length / 4`. |

## Sets that come in later

A set can wait out of the world and come in while it runs: a jet of water, sand poured from a
bucket. Announce it before the start with `world.prepare`: the world keeps room for it in its
buffers, at no cost to the steps. Then let it in with `world.add`, take it out with `world.remove`,
and let it in again ([decision 087](../decisions/087-present-particles-first.md)).

```ts
const jet = new Particles({
  positions: new Float32Array(25 * 4),
  velocities: new Float32Array(25 * 3),
})
world.prepare(jet)
await world.init()

// later: aim it, and let it in
aim(jet) // writes jet.positions and jet.velocities
world.add(jet)

// later still: out, aimed again, and in again
world.remove(jet)
aim(jet)
world.add(jet)
```

A set comes in from what its `positions` and `velocities` hold at the moment of `world.add`: you
can change them in place between two entries. The new particles are in the world from the next
step on, and `world.particles.count` counts them. Up to 16 sets can come in or go out between two
steps.

Before `init`, `world.remove` takes back a set that was added or prepared.

## What you cannot do yet

- Move or change one particle of a set once the world runs, other than taking the whole set out and
  in again.
- Know the names of a set's particles, as `first` gives them for a rope: see
  [What a renderer reads](./drawing.md#names-and-the-register).

[A heap of particles](../../examples/heap-simulation/ "demo")
