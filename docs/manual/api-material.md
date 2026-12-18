---
title: Material
group: API
order: 10
---

A `Material`, from 0.2.2, is what a body, a wall, the ground, or a set of particles, a rope, a
cloth or a soft body is made of, for what happens where it touches another thing: how much it grips, its *friction*, and how much it bounces, its *restitution*. A
rubber ball and a wooden crate in the same world each behave as what they are made of. Told from the start, with examples: [materials and gravity](./materials-and-gravity.md).

```ts
import { Body, Ground, Material, World } from 'force-gpu'

const rubber = new Material({ friction: 1, restitution: 0.8 })
const wood = new Material({ friction: 0.5, restitution: 0.3 })
const ice = new Material({ friction: 0.05 })

const world = new World({ device, ground: new Ground({ material: ice }) })
world.add(new Body({ shape: { ball: 0.2 }, position: [0, 2, 0], material: rubber }))
world.add(new Body({ shape: { box: [0.4, 0.4, 0.4] }, position: [1, 2, 0], material: wood }))
world.add(new Body({ shape: { box: [0.4, 0.4, 0.4] }, position: [2, 2, 0] })) // the world's own
await world.init()
```

One material serves as many things as are made of it: make it once, and give the same one to all.
A set of particles, a rope, a cloth and a soft body take a material too, for their friction
between themselves and against walls: see [below](#particles-ropes-and-cloths).

[Balls of one material and crates of another](../../examples/bounce/ "demo")

[Eight cubes of eight frictions on a slope](../../examples/slope/ "demo")

[Eight balls of eight bounces from one height](../../examples/bounce-row/ "demo")

## Constructor

```ts
new Material(options?: MaterialOptions)
```

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `friction` | `number` | µ, 0 or more | 0.5 | How much it grips, against itself: 0.05 is ice on ice, 1 rubber on rubber. |
| `restitution` | `number` | 0 to 1 | 0 | How much it bounces: the share of the speed two things meet with that they part with. A ball of 0.5 dropped from 1 m comes back to 0.5² × 1 m, 25 cm. |

Throws `RangeError` if the friction is less than 0 or not a number, or the restitution is not from
0 to 1.

Both can be changed while the world runs, and everything made of the material follows from the
next step:

```ts
rubber.restitution = 0.4
ice.friction = 0.02
```

## Two materials that touch

Friction and bounce are not numbers of one material but of two that touch: ice grips little on
anything, rubber grips much on wood and little on wet glass. So the world keeps a number for every
pair of its materials ([decision 097](../decisions/097-a-table-for-pairs-of-materials.md)), and
fills them in three ways, each over the one before.

**A rule mixes the numbers of the two** ([decision 098](../decisions/098-how-two-materials-mix-by-default.md)).
By default the friction of a pair is the root of the product of the two, √(a × b): rubber at 1 on
ice at 0.05 is 0.22, and a material with no friction slides on everything. The bounce is the larger
of the two: a rubber ball bounces on any floor, with nothing to set on the floor. A material against
itself is always what it says.

**You give another rule**, as two functions of the two numbers, either or both:

```ts
// the smaller friction and the product of the bounces
const world = new World({
  device,
  mix: { friction: Math.min, restitution: (a, b) => a * b },
})
world.set({ mix: { friction: (a, b) => (a + b) / 2 } }) // or later
```

The rule is asked once for each two materials, not at every contact, and must answer the same
whichever comes first.

**You give the numbers of one pair**, which no rule would find:

```ts
world.pair(rubber, ice, { friction: 0.1 }) // only what is given; the bounce stays the rule's
world.pair(wood, wood, { restitution: 0 }) // a material with itself too
```

`pair` can be called before or after `init`, and again for the same two to replace what was said.
It throws `RangeError` for a number that cannot be, and `TypeError` if one of the two is not a
`Material`.

## The world's own material

What is given no material is made of the world's own, `world.material`: a `Material` like any
other, with the `friction` and the `restitution` the world was made with, 0.5 and 0 by default.
`world.set({ friction, restitution })` changes it. Use it to name that material in a pair:

```ts
world.pair(rubber, world.material, { restitution: 0.2 })
```

## Particles, ropes and cloths

```ts
const sand = new Material({ friction: 0.6 })
const silk = new Material({ friction: 0.1 })
world.add(new Particles({ positions, material: sand }))
world.add(new Cloth({ columns: 40, rows: 40, material: silk }))
```

`Particles`, `Rope`, `Cloth` and `SoftBody` take a `material`. What is given none is made of the
particles' own material, `world.particles.material`, whose friction is the `friction` of
`particles: { radius, friction }`: 0.5 by default, and `world.particles.set({ friction })` changes
it. It is one of the world's materials like any other, so it mixes with the others by the same
rule, and can be named in `world.pair`.

Where two particles touch, and where a particle touches a wall, the ground or a rigid body, µ is
that of their two materials (decisions [101](../decisions/101-materials-for-particles.md) and
[102](../decisions/102-a-particle-and-a-body-by-their-two-materials.md)): sand slides farther on a
crate of ice than on one of rubber. A heap also comes to
[rest](./contacts.md#rest) by the friction of its own material.

A particle bounces off a wall, the ground and a rigid body, by the `restitution` of the two
materials ([decision 103](../decisions/103-how-particles-bounce.md)): one of 0.8 let go from 1 m
comes back to about 0.62 m, for the 0.64 of e² × 1 m. A body it hits takes its share, as a ball hit
by another. By the default rule the larger of the two bounces counts, so sand with no bounce of its
own does bounce off a floor of rubber: say `world.pair(sand, rubber, { restitution: 0 })` if it
should not. A heap at rest stays at rest. A particle of a cloth with a `thickness` does not bounce
off a body.

What is not there yet:

- **Two particles do not bounce off each other**
  ([decision 096](../decisions/096-particles-bounce-off-walls-and-bodies-only.md)): marbles that
  hit each other stay together.
- **A world of loose particles of one size pays for it**: with a material on a set, it runs on
  the shaders that read a few numbers for each particle, about 13% slower on a heap of 65 536. A
  world with ropes, cloths or sizes runs on those already.

A cloth on a floor slides as with half its µ, and the rule of rest can hold one that should
slide; a crate that slides on particles stops about 30% sooner than its µ asks. Both were so before
materials, and are not understood yet.

## Limits

- **32 materials in a world**, its own among them (`MATERIALS`, [decision 100](../decisions/100-thirty-two-materials-and-how-they-are-given.md)):
  the numbers of the pairs grow with the square of the materials. One more throws `RangeError`
  when the thing made of it is given to the world. `world.clear` counts them again from what is
  given next.
- **A body keeps the material it was made with.** `reset` and `reshape` do not change it.
- **A set of particles, a rope, a cloth or a soft body keeps the material it was made with**, as a body does.
- How much a ball resists rolling is still one number for all, the world's `rolling`.

## Types

```ts
interface MaterialOptions {
  friction?: number
  restitution?: number
}
interface Mix {
  friction?: (a: number, b: number) => number
  restitution?: (a: number, b: number) => number
}
interface PairOptions {
  friction?: number
  restitution?: number
}
```
