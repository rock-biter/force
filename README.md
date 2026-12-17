![FORCE, GPU physics engine: illustration of a cube of blue particles collapsing onto a grid](./force-cover.png)

# FORCE

A GPU-first physics engine for the web, built on [WebGPU](https://www.w3.org/TR/webgpu/).

**[Demos →](https://rock-biter.github.io/force/)** · [Docs](https://rock-biter.github.io/force/docs/) ·
[npm](https://www.npmjs.com/package/force-gpu) · [Logbook](./docs/README.md)

> **Early development**, version 0.2.2: the API will still change without notice.

## Usage

```sh
npm install force-gpu
```

```js
import { Body, Cloth, Ground, Particles, Rope, SoftBody, World } from 'force-gpu'

// a flat ground, and particles of 10 cm
const world = new World({ device, ground: new Ground(), particles: { radius: 0.1 } })

// a crate of 1 m, a ball that you move and nothing else does, and two particles:
// x, y, z in meters and 1 / mass for each
world.add(new Body({ shape: { box: [1, 1, 1] }, position: [0, 3, 0], density: 400 }))
const hand = world.add(new Body({ type: 'kinematic', shape: { ball: 0.6 } }))
world.add(new Particles({ positions: new Float32Array([0, 10, 0, 1, 0.3, 12, 0, 1]) }))

// a rope from one point toward another, held by its first particle, and a cloth of 40 × 30
// particles placed as a mesh is, held by its top row
const rope = world.add(new Rope({ from: [2, 5, 0], to: [2, 2, 0] }).pinStart())
const cloth = world.add(new Cloth({ columns: 40, rows: 30, position: [0, 4, -2] }).pinRow(0))

// a body of one's own: three particles, and springs as pairs of them, which rest at the
// distance the two have at the start
world.add(
  new SoftBody({
    positions: new Float32Array([0, 6, 2, 1, 0.3, 6, 2, 1, 0, 6.3, 2, 1]),
    springs: [0, 1, 1, 2, 2, 0],
  }),
)

// the end of the rope tied to a corner of the cloth by a spring: the rope is 3 m, 16 particles
world.tie(rope, 15, cloth, 39)

// a ball that will be thrown later: announced now, so that the world keeps room for it
const ball = new Body({ shape: { ball: 0.2 }, mass: 1 })
world.prepare(ball)

// all is given: the world keeps the room, compiles its shaders and starts
await world.init()

function frame(frameTime) {
  hand.moveTo([x, y, z])
  // seconds since the last frame: the engine runs as many fixed steps as they hold
  world.update(frameTime)
}

function throwBall() {
  ball.reset({ position: [0, 2, 5], velocity: [0, 3, -8] })
  world.add(ball)
}

// and takes it out again: it leaves a hole, which the next body to enter fills
function catchBall() {
  world.remove(ball)
}
```

A renderer on the same device draws from `world.bodyBuffer` and `world.particles.buffer`, with no
copy. The world keeps its particles in the order of where they are, so particle `i` of the cloth is
in the row that `world.particles.registerBuffer` gives for the name `cloth.first + i`.

**Give FORCE your renderer's GPU device.** A buffer cannot be shared between two devices: with one
device each, every position would travel through the CPU. With no `device`, FORCE requests its own.

Every demo on the [website](https://rock-biter.github.io/force/) has a button that shows its code.

The [documentation](https://rock-biter.github.io/force/docs/) explains every class, and how a step
works inside. Coding with an AI agent? Give it the skill in
[`skills/force-gpu`](./skills/force-gpu/SKILL.md), also in the npm package.

## Requirements

A [browser with WebGPU](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status), on a page
served from HTTPS or localhost. On TypeScript 5, also install
[`@webgpu/types`](https://www.npmjs.com/package/@webgpu/types).

## Where we are

*December 17, 2026.* Version 0.2.2: rigid boxes, balls and capsules, particles, walls, ropes,
cloths and soft bodies, each made of a [material](./docs/logbook/137-rubber-wood-and-ice.md) with
its own friction and bounce. Since then, a [ground with hills](./docs/logbook/146-sand-on-hills.md):
a grid of heights, cut into the triangles three.js draws, that particles, ropes and cloths rest
on, and rigid [balls, capsules](./docs/logbook/147-a-ball-down-a-hill.md) and
[crates](./docs/logbook/148-a-crate-on-a-ridge.md) roll and slide down, and whose heights can
[change while the world runs](./docs/logbook/149-a-ground-given-again.md): an image loaded as a
ground, or [waves written by a shader](./docs/logbook/150-a-ground-that-waves.md). A ground that moves
[carries what lies on it](./docs/logbook/151-a-ground-that-carries.md), and can be written by
[compute passes of one's own](./docs/logbook/152-passes-of-ones-own.md): in the last demo it
[gives way like snow](./docs/logbook/154-a-ground-that-gives-way.md) under the bodies that roll
on it, which showed and cured two faults on rough ground. Of the two ways of writing such
passes [one stays](./docs/logbook/155-one-way-to-write-the-ground.md), and a pass can say it
wrote nothing, so that what lies on the ground can rest. Then a study, with no code: the
[convex hull](./docs/logbook/156-a-film-around-points.md), the shape a film takes around a set of
points, which will stand for cylinders, cones and stones, and a
[check on a phone](./docs/logbook/157-four-numbers-a-texel.md) of the texture it will be kept in.
It is built: [a hull made from points](./docs/logbook/158-a-hull-from-points.md), which
[falls on a floor](./docs/logbook/159-a-hull-on-the-floor.md) and
[meets other hulls and boxes](./docs/logbook/160-hull-against-hull.md), with a
[demo](./examples/hulls/main.ts). It meets [balls, capsules, particles and hills](./docs/logbook/161-a-hull-against-the-rest.md)
too, and [one demo](./docs/logbook/162-all-together.md) has every rigid shape and loose particles in one world. A hull of 16 sides still costs much more than a box:
[where the time goes](./docs/logbook/163-where-the-time-of-a-hull-goes.md) is measured, and three cures are in: its contacts cost a third of what they did. And a body can now be
[several parts as one](./docs/logbook/169-parts-that-touch.md), a table, a cup, a hammer, with a
[demo](./examples/compounds/main.ts). What else is open is in
[one list](./docs/open-points.md), and the whole story in the [logbook](./docs/README.md).

## Development

```sh
pnpm install       # the repo installs with pnpm: npm stops on its links
npm run dev        # serve the examples
npm test           # run the unit tests
npm run typecheck  # check types
npm run lint       # check lint and formatting
npm run build      # build the package into dist/
npm run build:site # build the website into _site/
```

| Path        | Contents                                   |
| ----------- | ------------------------------------------ |
| `src/`      | The library                                |
| `test/`     | Unit tests                                 |
| `examples/` | The website: home page, demos and the lab  |

## Contributing

FORCE is studied in the open. If you know a paper, a talk or an engine worth studying, or you spot a
mistake in the docs, see [CONTRIBUTING.md](./CONTRIBUTING.md). You can also
[run the benchmark](https://rock-biter.github.io/force/bench/) on your device and send the numbers.

## License

[MIT](./LICENSE)
