---
title: Soft body and ties
group: API
order: 8
---

A `SoftBody` is a body made of particles and springs that you lay out yourself: a net with knots, a
sack, a jelly cube, a shape from a 3D model. A rope and a cloth are soft bodies laid out for you.
Each spring rests at the distance its two particles have at the start, so the body starts at rest
in the shape you give it ([decision 089](../decisions/089-a-soft-body-of-ones-own-and-ties.md)).
From 0.23.0 a soft body can also [hold its shape by itself](#a-body-that-holds-its-shape), with no
springs: a jelly, a rubber ball, a toy from a 3D model. `world.tie`, at the end of this page, joins particles of two such things with a spring. How ropes, cloths and soft bodies are made and held, from the start: [ropes, cloths and soft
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

A world takes a soft body of particles and springs only if it was made with `particles: { radius }`,
and every particle of it has the world's radius.

[A net of ropes](../../examples/rope-net/ "demo")

The net of this demo is one soft body: the page works out where its knots hang, puts particles
along the ropes between them, and gives the springs as pairs.

## A body that holds its shape

From 0.23.0. Give a `shape` in place of `positions`, and the body is a piece of a rubber-like
material: no particles and no springs
([decision 132](../decisions/132-a-soft-body-is-a-material-on-a-lattice.md)).

```ts
import { Ground, SoftBody, World } from 'force-gpu'

const world = new World({ device, ground: new Ground() }) // no particles needed

// a jelly cube of 60 cm, 2 m up, as dense as water: 216 kg
const jelly = world.add(
  new SoftBody({ shape: { box: [0.6, 0.6, 0.6] }, position: [0, 2, 0], stiffness: 100 }),
)
await world.init()
```

[Soft bodies](../../examples/jelly/ "demo")

The engine covers the shape with a lattice of cubes, a few along each side. Each cube is a piece of
the material: sheared, stretched or pressed, it pushes its corners back, and it keeps its volume,
so a body pressed from above bulges at the sides. However the body is thrown, pressed or turned
inside out, it comes back. How it works and what was measured: [theory](../topics/soft-body.md).

It meets the ground, hills, a mesh, walls, rigid bodies of every shape, which it pushes and is
pushed by, other soft bodies, its own folds, and particles: sand, ropes and cloths. All of them on
the surface it is drawn with, and not on the cubes.

| Shape | What it is |
| --- | --- |
| `{ box: [x, y, z] }` | Its whole sizes, as a rigid body's and a three.js `BoxGeometry`. |
| `{ ball: radius }` | As a `SphereGeometry`. |
| `{ surface: { positions, indices } }` | A closed surface of triangles, as a [`Mesh`](./api-mesh.md) takes them: the `position` attribute and the index of a three.js geometry, around the origin. |

A surface must be closed: one with no inside throws. The arrays are copied. The first body of a
surface takes 30 to 150 ms on the CPU, when it is made or when the world starts; the others of the same surface take it from there.

### How finely it bends

`cell` is how wide a cube of the lattice is, in meters. It has nothing to do with the particles of
the world, and nothing with where the body is touched: only with how finely it bends, and what it
costs. By default a quarter of the thinnest side, and a fifth of the longest at least.

| 512 cubes of 48 cm in a heap | cells a side | a step, Mac M1 |
| --- | --- | --- |
| `cell: 0.08` | 6 | 23 ms |
| the default, 0.096 | 5 | 15 ms |
| `cell: 0.16` | 3 | 5 ms |

A part of the shape thinner than a cell is there, and is touched where it is, but bends as if it
were a cell thick.

### Its numbers

| Option | From, to | What it does |
| --- | --- | --- |
| `stiffness` | above 0, in kPa | How stiff the material is: its Young's modulus. 30 is a jelly, 100 a firm one, 300 a gel, 2000 a soft rubber. A cube of 60 cm as dense as water sags 33 to 55 mm under its own weight at 30, and 13 to 19 mm at 100: the floor grips its base, so it depends on how it landed. |
| `volume` | 0 to 1 | How much it keeps its volume: pressed from above, it bulges at the sides. At 0 it does not, as a sponge. |
| `firmness` | 0 to 1 | How much the body is pulled back as a whole, to where it would be if it had only moved and turned: the part of the way in a step. For a body firmer than the material can be. |
| `damping` | 0 to 1 | How fast its wobble dies. It slows the wobble, not the flight or the spin. |
| `density`, `mass` | kg/m³, kg | Its weight: by default as dense as water. A heavier body of the same stiffness sags more. |

**How stiff a material can be.** Up to 2 × the mass of a node inside / (`cell` × the square of a
small step). With cells of 10 cm, 2 substeps and the density of water that is 2600 kPa; with cells
twice as wide, or twice the steps, 4 times more. Asked for more, a body is as stiff as that, with
no warning: it does not blow up.

`world.set({ softSteps })` says the small steps the soft bodies take in each substep of the world,
on their own: 3 by default. More hold a stiffer material and harder hits, for almost as much more
time.

### How fast it can go

One cell a substep, also when it falls. In m/s, with the step of 1/60 s:

| `cell` | 2 substeps | 4 |
| --- | --- | --- |
| 0.06 | 7.2 | 14.4 |
| 0.12 | 14.4 | 28.8 |
| 0.16 | 19.2 | 38.4 |

`world.set({ substeps: 4 })` doubles it, for 70 to 80% more time. How hard two soft bodies can hit
each other depends on the material: at 28 m/s two cubes of 100 kPa ended one in the other, and two
of 300 kPa did not.

A rigid body has no limit. What it hits it stays out of, as long as it does not go farther than its
own thickness in a substep: with 2, a crate of 50 cm stayed out of a ball of 100 kPa at 80 m/s, one
of 20 cm up to about 15, one of 10 cm up to 7. For small things that go fast, use more substeps.

### Holding a part of it

From 0.23.2. A mushroom stands because its foot is in the ground. `pin` takes a function that says
which part of the body stays where it starts, whatever hits it; the rest bends:

```ts
// a post of 60 cm on a floor: its lowest 5 cm are held
const post = new SoftBody({ shape: { box: [0.2, 0.6, 0.2] }, position: [0, 0.3, 0], cell: 0.1 })
world.add(post.pin((x, y, z) => y < -0.25))
```

`x`, `y` and `z` are in meters, as the `shape` is given: around the origin, not moved and not
turned. They are the places of the nodes of the lattice, one `cell` apart, and the outermost are up
to a cell outside the shape: a part thinner than a `cell` may have no node in it, and then `pin`
throws. With one layer of nodes held the body bends right from there; with two, the first cubes are
rigid.

A body can hang from its top, stick out from a wall by one end, or be held everywhere, and then it
is a fixed thing. With `firmness`, a held body is pulled back to where its held part says it should
be: it sways less, and stands straight again sooner.

### Holding it by a rigid body

From 0.23.2. With a rigid body as its second argument, `pin` holds that part *on the body*: an
antenna on a car, a jelly on a tray, a crate that hangs from a jelly.

```ts
// a crate of 60 kg on the floor, and a post of jelly on its back, held by its lowest layer of nodes
const crate = world.add(new Body({ shape: { box: [0.6, 0.3, 0.6] }, position: [0, 0.15, 0], mass: 60 }))
const post = new SoftBody({ shape: { box: [0.24, 0.7, 0.24] }, position: [0, 0.65, 0], cell: 0.08 })
world.add(post.pin((x, y, z) => y < -0.3, crate))
```

[Jellies held by bodies](../../examples/docs/live/soft-held/ "live")

It goes both ways: the jelly follows the crate, and the crate feels the jelly's weight and is pulled
by it as it sways. A `kinematic` body, moved by you, carries the jelly and is not pulled. What to
know:

- **They are held as they stand when the world starts.** Place the two where they belong: the body
  does not pull the soft one to itself.
- **What is held, and what is inside the body at the start or within a `cell` of it, does not meet
  it.** The rest does: a tall post that bends down to its own crate rests on it.
- **Hold no more than you need.** The mass of the nodes that are held counts as the body's, and weighs at
  its center, wherever they are: in the body buffer the crate above has 63.4 kg. The rest weighs where it
  is, through the material: a post at one end of a board tips it, a post held whole does not.
- **More than one:** call `pin` again for another part, with another body, or with none for a part
  that stays in the world: a bridge between two crates, a load on a jelly rope. Of a node said twice,
  the last word is kept.
- **The body is in the same world,** added before `init`, and stays there: `world.remove` of it throws
  while the world runs. `place` and `reset` move it as always, and a soft body that nothing else
  holds goes along.
- A light body under a heavy jelly holds: a tray of 1 kg under a jelly of 96 stays where it is, and
  sleeps.
- **`firmness` has a limit here,** and past it asks for no more, with no warning: the lighter the body, and
  the farther from its center the jelly goes, the lower. For the crate above it is about 0.3, for one of
  1000 kg nearly 1, and for a body that is not `dynamic` there is none.

### Drawing a mesh on it

[Soft toys](../../examples/soft-toys/ "demo")

`world.softBuffer` has, for each node of the lattices, four `vec4f`: where it is, then three
columns that say how the body is bent there. `skin` ties each point of a mesh to four nodes, and a
vertex shader draws it, as a skinned mesh with its bones:

```ts
// geometry: a three.js geometry as the shape is given, around the origin and not turned
const skin = jelly.skin(geometry.getAttribute('position').array) // after world.init
// skin.nodes: four nodes a point, as places in softBuffer; skin.weights: four weights
// in the vertex shader, for a node: place, x, y, z = softBuffer[4 × node + 0 … 3].xyz
//   point  = Σ weight × place
//   normal = Σ weight × (cross(y, z) × n.x + cross(z, x) × n.y + cross(x, y) × n.z)
```

The points are in the world already: the mesh has no matrix of its own. The demo does it with
three.js in [`examples/kit/soft-view.ts`](../../examples/kit/soft-view.ts). One mesh that is soft in a part
and follows bones in the rest: [a character with soft parts](./soft-characters.md).

### What to know

- A crate of 700 kg stays on a cube of 216 kg at 100 kPa; one of 1000 slides off. A stiffer one
  carries more.
- Two round bodies at rest on each other can be a centimeter or so into each other, a tenth of a
  cell.
- On an iPhone 16 Pro the two demos of this page take 2.9 and 1.5 ms a step, with no drawing: less
  than a Mac M1, 4.3 and 2.4. Hundreds of bodies were not tried on a phone.
- A body that spins loses 3% of its spin a second at 3 radians a second, more if it spins faster.
- Up to 0.23.1 a fast hit gave a rigid body up to 40% less push than the soft one lost, and a crate at
  rest on a jelly woke about once a second with a small jump. From 0.23.2 the push is whole, so what a
  jelly hits goes faster than before, and the crate stays asleep.
- `world.grab` holds one, with no particles in the world too.
- It takes no `spring` and no tie, it is not in `world.particles`, and `count` is how
  many nodes its lattice has.

## Constructor

```ts
new SoftBody(options: SoftBodyOptions)
```

### SoftBodyOptions

| Option | Type | Unit | Default | What it is |
| --- | --- | --- | --- | --- |
| `positions` | `Float32Array` | m, 1/kg | this or `shape` | Four numbers for each particle, as `Particles` takes them: where it starts, and 1 / its mass, 0 for one held still. |
| `springs` | `ArrayLike<number>` | | none | Two particle numbers for each spring, one pair after the other, as the index of a three.js `LineSegments`. |
| `give` | `number` | mm/N | 0 | How much every spring gives: 0 is a rod. |
| `damping` | `number` | | 0 | How fast a spring's own swing dies, a damping ratio: 0 never, 1 with no bounce. For a body that holds its shape, how fast its wobble dies, 0 to 1, 0.5 if not given. |
| `shape` | `SoftShape` | m | this or `positions` | From 0.23.0. A box, a ball or a closed surface: see [above](#a-body-that-holds-its-shape). |
| `cell` | `number` | m | from its sides | For a `shape`: how wide a cube of its lattice is: see [how finely it bends](#how-finely-it-bends). |
| `position` | `Vec3` | m | `[0, 0, 0]` | Where the middle of the `shape` is. |
| `turn` | `Quat` | | not turned | How the `shape` is turned. |
| `density` | `number` | kg/m³ | 1000 | For a `shape`: its mass is this times its volume. |
| `mass` | `number` | kg | from the density | The mass of the whole body of a `shape`, in place of a density. |
| `velocity` | `Vec3` | m/s | at rest | How fast the body of a `shape` goes at the start. |
| `spin` | `Vec3` | rad/s | none | How fast it turns at the start, around the direction of the vector. |
| `stiffness` | `number` | kPa | 100 | For a `shape`: how stiff its material is. |
| `volume` | `number` | | 1 | 0 to 1. |
| `firmness` | `number` | | 0 | 0 to 1. |
| `material` | `Material` | | the particles' own; for a `shape`, the world's own | From 0.2.2. What it is made of: how much it grips where it touches another thing. See [Material](./api-material.md#particles-ropes-and-cloths). |

The positions are copied: changing your array afterwards changes nothing. A spring's particle
numbers count from 0, in the order of `positions`.

A soft body given as `positions` and springs holds its shape only through its springs: a cube of 8
corners and 12 edges folds flat, and needs diagonals across its faces and through its middle to
stand. Give a `shape` in their place, and the engine holds it.

### Throws

`RangeError` if both `positions` and `shape` are given, or neither; if a size of the `shape`, its
`cell`, the `mass` or the `turn` cannot be; if `stiffness` is not above 0, or `volume`, `firmness`
or the `damping` of a body that holds its shape is not from 0 to 1, or its `density` is not
more than 0; if `positions` is empty, not four numbers for each particle, has a number that is not
one, or a 1 / mass less than 0; if `give` or `damping` is less than 0; if `springs` has an odd
length; and for a spring as `spring` below.

At `world.init`, `RangeError` if two particles joined by a spring start in the same place and the
spring has no `rest`. And if the surface of a `shape` has no inside: it is not closed, or it is
thinner than a fifth of a cell. `count` throws it too, if it is read before.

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
pin(held: (x: number, y: number, z: number) => boolean, by?: Body): this
```

Holds a part of the body where it starts, as if its mass had no end, or on a rigid body. What is held
cannot be let go while the world runs.

- **A body of particles:** by their numbers. Throws `RangeError` for a number that is not a particle
  of the body.
- **One given as a `shape`,** from 0.23.2: by a function that is asked for each node of the lattice,
  with its place as the shape is given, and says whether it is held. See [holding a part of
  it](#holding-a-part-of-it). Throws `RangeError` if it holds no node, and `TypeError` for a number.
  With `by`, a [`Body`](./api-body.md), [that body holds it](#holding-it-by-a-rigid-body): `TypeError`
  if it is not one, and `Error` at `world.init` if it was not added to the same world.

`spring` throws `Error` for a body given as a `shape`.

### skin

```ts
skin(points: ArrayLike<number>): { nodes: Uint32Array; weights: Float32Array }
```

From 0.23.0, for a body that holds its shape, once the world has started: ties points, three
numbers each, as the `shape` is given, to the nodes of its lattice: four nodes and four weights a
point. See
[drawing a mesh on it](#drawing-a-mesh-on-it). Throws `Error` before `world.init`, or for a body of
springs alone.

## Properties

| Property | Type | What it is |
| --- | --- | --- |
| `count` | `number` | How many particles it has; for a `shape`, how many nodes its lattice has. |
| `shape`, `cell` | `SoftShape \| undefined`, `number` | As given, or the `cell` it was made with; `undefined` and 0 for a body of particles. Read only. |
| `first` | `number` | The name of its first particle in the world, once the world has started; -1 before. Particle `i` is name `first + i`: see [What a renderer reads](./drawing.md#names-and-the-register). For a `shape`, the place of its first node in `world.softBuffer`. A plain field: do not write it. |
| `material` | `Material \| undefined` | As given; `undefined` for one given none. Read only. |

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
| `Error` | the world has started, or is starting; `one` or `other` was not added to this world, or is a soft body given as a `shape` |
| `RangeError` | `i` or `j` is not a whole number of 0 or more; the same particle twice; `rest` not more than 0; `give` or `damping` less than 0 |

At `world.init`, `RangeError` if a tie names a particle its thing does not have, or its two
particles start in the same place and it has no `rest`. `world.remove` of a thing before `init`
takes its ties with it; `world.clear` takes them all.
