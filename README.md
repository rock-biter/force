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

*December 15, 2026.* Version 0.2.2: rigid boxes, balls and capsules, particles, walls, ropes,
cloths and soft bodies, each made of a [material](./docs/logbook/137-rubber-wood-and-ice.md) with
its own friction and bounce. Rigid bodies [bounce](./docs/logbook/136-a-heap-that-would-not-rest.md),
and so do [particles](./docs/logbook/140-a-marble-on-a-floor.md) off walls and bodies;
[two demos](./docs/logbook/141-eight-cubes-eight-balls.md) show friction and bounce side by side.
Since then, [nine odd things](./docs/logbook/143-ten-oddities.md) the manual had found are
cured: a body asleep that was moved now wakes, and a wrong number is refused at the line that
gives it. A [study](./docs/logbook/144-asleep-in-name-only.md) of how engines let particles at rest
sleep found that they only freeze them, and what a real sleep would save here; trying it is put
off. Next, a cloth that slides too well and a crate that stops too
soon on particles, or large rigid bodies: all that is open is in [one list](./docs/open-points.md).
The whole story is in the [logbook](./docs/README.md).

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
