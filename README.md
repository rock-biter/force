![FORCE, GPU physics engine: illustration of a cube of blue particles collapsing onto a grid](./force-cover.png)

# FORCE

A GPU-first physics engine for the web, built on [WebGPU](https://www.w3.org/TR/webgpu/).

**[Demos →](https://rock-biter.github.io/force/)** · [Docs](https://rock-biter.github.io/force/docs/) ·
[npm](https://www.npmjs.com/package/force-gpu) · [Logbook](./docs/README.md)

> **Early development**, version 0.21.1: the API will still change without notice.

## Usage

```sh
npm install force-gpu
```

FORCE simulates and draws nothing: you fill a `World`, start it, and at every frame it moves
everything on, on the GPU. Your renderer draws from the world's GPU buffers.

```js
import { Body, Cloth, Ground, Particles, requestGPUDevice, Rope, SoftBody, World } from 'force-gpu'

// the GPU: give the same device to your renderer, e.g. new WebGPURenderer({ device })
const device = await requestGPUDevice()

// a flat ground, and particles of 10 cm of radius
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

// at every frame, with the seconds since the last frame (not the absolute time, not milliseconds):
// the engine runs as many fixed steps of 1/60 s as they hold, then your renderer draws
let last
function frame(now) {
  const seconds = last === undefined ? 0 : (now - last) / 1000
  last = now
  hand.moveTo([Math.sin(now / 1000), 0.6, 0]) // the kinematic ball goes where you say
  world.update(seconds)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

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

*December 19, 2026.* Version 0.21.1: rigid bodies of five shapes, particles, ropes, cloths, soft
bodies, walls and a ground with hills, drawn by six renderers. Since then things collide with
[a mesh that does not move](./docs/logbook/176-a-surface-with-no-inside.md), the triangles of a
room or a rock: [particles](./docs/logbook/178-sand-on-a-knot.md), ropes and cloths, and
[rigid bodies](./docs/logbook/180-a-ball-on-a-knot.md); a crate
[rests on the edge of a table](./docs/logbook/182-a-crate-on-the-edge-of-a-table.md) and
[on its own edge across a rail](./docs/logbook/186-a-crate-on-its-edge.md), and a floor
can be given [a thickness that costs nothing](./docs/logbook/183-a-thickness-that-costs-nothing.md).
A grid was [tried against the tree](./docs/logbook/184-the-grid-against-the-tree.md) that finds
the triangles, and the tree stays; what a mesh cost particles was
[asking it five times a substep](./docs/logbook/185-five-questions-a-substep.md), and they now
[ask once](./docs/logbook/187-asked-once.md), for a seventh to a half less a step. Two shortcuts
of bodies of several parts were [weighed](./docs/logbook/188-two-shortcuts-weighed.md), and
[two cures built](./docs/logbook/189-two-cures-built.md): sand no longer ends in the sides of a
cup, and a beam of many legs rests on bumps; [a table rests on a ridge](./docs/logbook/191-a-table-on-a-ridge.md) of the
hills that went through its top, and the beam rests
[on a mesh too](./docs/logbook/192-legs-on-a-mesh.md); a demo,
[a bridge over a valley](./docs/logbook/193-a-bridge-over-a-valley.md), shows a mesh, hills and such bodies
together. And the
whole manual was [read against the code](./docs/logbook/181-the-manual-read-by-a-stranger.md), as
someone new to FORCE would, and fixed where it had fallen behind. What else is open is in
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
