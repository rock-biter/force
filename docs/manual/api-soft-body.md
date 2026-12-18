---
title: Soft body and ties
group: API
order: 7
---

A `SoftBody` is a body made of particles and springs that you lay out yourself: a net with knots, a
sack, a jelly cube, a shape from a 3D model. A rope and a cloth are soft bodies laid out for you.
Each spring rests at the distance its two particles have at the start, so the body starts at rest
in the shape you give it ([decision 089](../decisions/089-a-soft-body-of-ones-own-and-ties.md)).
`world.tie`, at the end of this page, joins particles of two such things with a spring. How ropes, cloths and soft bodies are made and held, from the start: [ropes, cloths and soft
bodies](./ropes-and-cloths.md).

```ts
import { Ground, SoftBody, World } from 'force-gpu'

const world = new World({ device, ground: new Ground(), particles: { radius: 0.05 } })

// a triangle of three particles of 1 kg, 30 cm a side, 2 m up, and its three sides as springs
const triangle = new SoftBody({
  positions: new Float32Array([0, 2, 0, 1, 0.3, 2, 0, 1, 0.15, 2.26, 0, 1]),
  springs: [0, 1, 1, 2, 2, 0],
})
world.add(triangle)
await world.init()
```

A world takes soft bodies only if it was made with `particles: { radius }`, and every particle of a
soft body has the world's radius.

[A net of ropes](../../examples/rope-net/ "demo")

The net of this demo is one soft body: the page works out where its knots hang, puts particles
along the ropes between them, and gives the springs as pairs.

## Constructor

```ts
new SoftBody(options: SoftBodyOptions)
```

### SoftBodyOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `positions` | `Float32Array` | m, 1/kg | required | Four numbers for each particle, as `Particles` takes them: where it starts, and 1 / its mass, 0 for one held still. |
| `springs` | `ArrayLike<number>` | | none | Two particle numbers for each spring, one pair after the other, as the index of a three.js `LineSegments`. |
| `give` | `number` | mm/N | 0 | How much every spring gives: 0 is a rod. |
| `damping` | `number` | | 0 | How fast a spring's own swing dies, a damping ratio: 0 never, 1 with no bounce. |
| `material` | `Material` | | the particles' own | From 0.2.2. What it is made of: how much it grips where it touches another thing. See [Material](./api-material.md#particles-ropes-and-cloths). |

The positions are copied: changing your array afterwards changes nothing. A spring's particle
numbers count from 0, in the order of `positions`.

A soft body holds its shape only through its springs: a cube of 8 corners and 12 edges folds flat,
and needs diagonals across its faces and through its middle to stand. The engine adds nothing of
its own, no pressure and no volume.

### Throws

`RangeError` if `positions` is empty, not four numbers for each particle, has a number that is not
one, or a 1 / mass less than 0; if `give` or `damping` is less than 0; if `springs` has an odd
length; and for a spring as `spring` below.

At `world.init`, `RangeError` if two particles joined by a spring start in the same place and the
spring has no `rest`.

## Methods

Each returns the soft body, so they chain. Call them before `world.init`: a spring added after it
is not in the world.

### spring

```ts
spring(a: number, b: number, options?: SpringOptions): this
```

Adds a spring between particles `a` and `b`, with values of its own if given.

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `rest` | `number` | m | the distance between its particles at the start | Its length at rest. |
| `give` | `number` | mm/N | the body's | How much it gives. |
| `damping` | `number` | | the body's | How fast its own swing dies. |

Throws `RangeError` if `a` or `b` is not a particle of the body, `a` equals `b`, `rest` is not more
than 0, or `give` or `damping` is less than 0.

```ts
// two particles 1 m apart, and a spring that rests at 50 cm: it pulls them together
const pair = new SoftBody({ positions: new Float32Array([0, 1, 0, 1, 1, 1, 0, 1]) })
pair.spring(0, 1, { rest: 0.5, give: 2 })
```

### pin

```ts
pin(...particles: number[]): this
```

Holds these particles where they start, as if their mass had no end. Throws `RangeError` for a
number that is not a particle of the body.

## Properties

| Property | Type | What it is |
| --- | --- | --- |
| `count` | `number` | How many particles it has. |
| `first` | `number` | The name of its first particle in the world, once the world has started; -1 before. Particle `i` is name `first + i`: see [What a renderer reads](./drawing.md#names-and-the-register). A plain field: do not write it. |
| `material` | `Material \| undefined` | As given; `undefined` for one made of the particles' own. Read only. |

`weave`, which lays the particles out when the world starts, is the world's: it is not in the
types of the package.

The engine sorts the springs into groups that share no particle, which the GPU solves at once
([decision 037](../decisions/037-springs-one-by-one-in-groups.md)): you never see them. A soft body
is added before `init`, and stays: it cannot be prepared, or removed while the world runs.

## Ties

```ts
world.tie(one: Rope | Cloth | SoftBody, i: number, other: Rope | Cloth | SoftBody, j: number, options?: TieOptions): void
```

A tie is one spring between particle `i` of one thing and particle `j` of another, or of the same
one: the end of a rope tied to the corner of a cloth, two cloths sewn along an edge, a fringe on a
carpet. A knot takes as many ties as it needs.

```ts
// in a world of particles: { radius: 0.1 }, a rope of 3 m has 16 particles, 0 to 15
const rope = world.add(new Rope({ from: [2, 5, 0], to: [2, 2, 0] }).pinStart())
const cloth = world.add(new Cloth({ columns: 40, rows: 30, position: [0, 4, -2] }).pinRow(0))
// the end of the rope tied to the top right corner of the cloth: column 39 of row 0
world.tie(rope, 15, cloth, 39)
```

How a thing counts its particles:

| Thing | Particle `i` is |
| --- | --- |
| `Rope` | the `i`-th from its start, from 0 |
| `Cloth` | column + row × columns, as a vertex of a `PlaneGeometry` |
| `SoftBody` | the `i`-th of its `positions` |

### TieOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `rest` | `number` | m | the distance between the two particles when the world starts | Its length at rest. |
| `give` | `number` | mm/N | 0 | How much it gives: 0 is a rod. |
| `damping` | `number` | | 0 | How fast its own swing dies, a damping ratio. |

A tie between two particles that start apart holds them apart; one with a `rest` shorter than that
pulls them together at the start.

### Throws

| Throws | When |
| --- | --- |
| `TypeError` | `one` or `other` is not a rope, a cloth or a soft body |
| `Error` | the world has started, or is starting; `one` or `other` was not added to this world |
| `RangeError` | `i` or `j` is not a whole number of 0 or more; the same particle twice; `rest` not more than 0; `give` or `damping` less than 0 |

At `world.init`, `RangeError` if a tie names a particle its thing does not have, or its two
particles start in the same place and it has no `rest`. `world.remove` of a thing before `init`
takes its ties with it; `world.clear` takes them all.
