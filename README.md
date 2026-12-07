![FORCE, GPU physics engine: illustration of a cube of blue particles collapsing onto a grid](./force-cover.png)

# FORCE

A GPU-first physics engine for the web, built on [WebGPU](https://www.w3.org/TR/webgpu/).

**[Documentation →](https://rock-biter.github.io/force/)** The website of the project. For now it
has the examples running in the browser, the logbook and the topic map in 3D. The full
documentation of the library will live there too.

> **Status: early development.** FORCE is being built in the open, one step at a time, and
> studying how physics engines work is part of the job. The package is on npm as
> [`force-gpu`](https://www.npmjs.com/package/force-gpu), version 0.1.0, to hold the name: it has
> only the first pieces, and the API will change without notice.

## Where we are

*Updated December 7, 2026*

**Latest steps:** chapters [038](./docs/logbook/038-one-hundred-twenty-five-cells.md),
[039](./docs/logbook/039-far-apart-in-memory.md) and [040](./docs/logbook/040-the-table.md). To find
which particles touch, each one looks into the small cells of space around it
([try it](https://rock-biter.github.io/force/heap-simulation/)). We timed every part of a step and found
that this search took most of it: each particle read 125 cells where we believed 27, and the way of
storing the cells we liked best scattered them in memory. With both fixed, a pile of 50 000 particles
in a corner takes 8 ms a step instead of 13, loses no particle, and the cells cost 1 MB whatever the
size of the world.

Then we moved the particles themselves into the order of their cells
([chapter 041](./docs/logbook/041-next-to-each-other.md)): faster again, and much more so with one
way of storing the cells than with the one we had just chosen.

Last, a study with [charts](https://rock-biter.github.io/force/cells-study/) of what makes one way
better than another: the size of the world, above all
([chapter 042](./docs/logbook/042-no-best-way.md)).

**You can help:** [run the benchmark](https://rock-biter.github.io/force/bench/) on your own device,
a computer or a phone, and send us the numbers ([chapter 043](./docs/logbook/043-other-peoples-devices.md)).

The first devices are in, with thanks to those who sent them
([chapter 044](./docs/logbook/044-the-first-devices.md)).

The live page now holds up to a million particles, and a step got cheaper: friction read every
particle's neighbours twice, and now reads them once
([chapter 045](./docs/logbook/045-a-million-and-one-pass.md)).

Before going on with the engine, we gave the particles of our viewer soft shadows
([try it](https://rock-biter.github.io/force/debug-viewer/)). The trick that would make them cheap is
not in the browsers yet ([chapter 046](./docs/logbook/046-a-promise-not-yet-kept.md)), so every
sphere first writes only what it shows, and the light is worked out once for each pixel of the
screen. We timed it against the usual way, up to a million particles: with shadows it always wins
([chapter 047](./docs/logbook/047-once-per-pixel.md)).

Back to the engine, with a question: can particles have different sizes? A test says yes, up to a
large one twice as wide as a small one ([chapter 048](./docs/logbook/048-big-and-small.md)), and
there is a page to try it, with grains of one material or of several
([try it](https://rock-biter.github.io/force/mixed-sizes/),
[chapter 049](./docs/logbook/049-a-radius-each.md)). 31 runs of the benchmark are in.

Each particle kept a list of its neighbours, which cost memory. We timed a step without the lists:
much slower, unless the particles are kept in the order of the cells they are in, and then about the
same. So the particles are now always in order, and the lists are gone
([chapters 050](./docs/logbook/050-the-price-of-remembering.md) to
[054](./docs/logbook/054-without-the-lists.md)).

With the lists gone, sizes can be further apart, up to 4 to 1. It works well when the sizes are
spread, and badly with only very large and very small ones together
([chapter 055](./docs/logbook/055-further-apart.md)).

Next come particles joined by springs, and we started from the physics: what a spring is, in four
ideas ([chapter 056](./docs/logbook/056-what-a-spring-is.md), and the page
[Springs](./docs/topics/spring.md)).

Then why a stiff spring blows up in a simulation, and the three ways around it
([chapter 057](./docs/logbook/057-three-ways-around.md)).

And how six engines set theirs ([chapter 058](./docs/logbook/058-how-engines-set-a-spring.md)).

Now the design: since particles are moved in memory at every substep, how does a spring find its
two ends? Two ways, timed ([chapter 059](./docs/logbook/059-a-name-or-a-corrected-list.md)).

We chose names: a spring says who its two particles are, and a register says where they are now.

Then how several springs on one particle combine: the rule we use for contacts blows up on a
cloth ([chapter 060](./docs/logbook/060-one-by-one-or-all-at-once.md)).

Solving them one after the other, in groups that share no particle, is as cheap on the GPU and
ten times tighter ([chapter 061](./docs/logbook/061-a-dispatch-per-group.md)).

And the first springs run on a live page: ropes that hang and swing
([try it](https://rock-biter.github.io/force/ropes/),
[chapter 062](./docs/logbook/062-the-first-ropes.md)).

Then a cloth, the same springs joined into a net
([try it](https://rock-biter.github.io/force/cloth/),
[chapter 063](./docs/logbook/063-a-cloth.md)).

A spring is now as soft as asked, whatever the passes over it
([chapter 064](./docs/logbook/064-as-soft-as-asked.md)).

And it has two brakes: one for its own bounce, one, like air, for whatever it is tied to
([chapter 065](./docs/logbook/065-two-kinds-of-brake.md)).

The cloth also resists folding now, with springs that skip a particle
([chapter 066](./docs/logbook/066-against-the-fold.md)).

And cloths can be grabbed: curtains, a pile of cloths and a cloth with no gravity, dragged with the
pointer ([try it](https://rock-biter.github.io/force/cloth-pile/),
[chapter 067](./docs/logbook/067-a-hand-on-the-cloth.md)).

All the demos are now in [one page](https://rock-biter.github.io/force/demos/), a picture each
([chapter 068](./docs/logbook/068-one-page-for-the-demos.md)).

On the way the demos stopped working in Safari, and we looked up why: one bug of the browser, already
fixed, one limit of Apple's shader compiler, and one rule of the web
([chapter 069](./docs/logbook/069-three-walls.md)).

The ropes can now be drawn as boxes, cylinders or ribbons, with a shape that follows each rope as
it bends ([chapter 070](./docs/logbook/070-a-shape-around-a-rope.md)).

Our cloths sometimes pass through each other. We looked at why, and at what other engines do about
it: a cloth made of spheres is thin between its particles, and does not know which side a thing was
on ([chapter 071](./docs/logbook/071-the-gate.md)).

Then we read every source of that study from start to end, before trying anything: four things we
had wrong, and two ideas to try, above all keeping track of which side of a cloth a particle came
from ([chapter 072](./docs/logbook/072-read-to-the-end.md)).

And we went through those sources together, one way of keeping a cloth shut at a time: a net of
triangles has smaller holes than one of squares, but if all its links are rigid it can no longer
bend ([chapter 073](./docs/logbook/073-eight-ways-to-close-a-net.md)).

Then we tried an idea of our own, one more particle at the middle of every square of a cloth, only
to collide. In a script it held where nothing else did; on the GPU the cloths became too stiff and
slow, and we dropped it. What stayed is simpler: cloths now take three smaller steps where they took
two, and the hand that drags one gives way when the cloth cannot follow
([chapter 074](./docs/logbook/074-a-particle-in-every-square.md)).

One case was left, a cloth dragged hard through the others. A limit to how far it can stretch did
not stop it. A push that remembers which side each particle came from did, and now two
different things are pushed apart that way ([chapter 075](./docs/logbook/075-which-side-you-came-from.md)).

And two new demos, where cloths and loose particles share a scene: a net held by its corners that
catches them ([try it](https://rock-biter.github.io/force/net/)), and curtains over a heap
([try it](https://rock-biter.github.io/force/curtains-heap/),
[chapter 076](./docs/logbook/076-cloths-and-loose-particles.md)).

Particles that fell on that net stayed where they landed: a cloth made of spheres is an egg tray to
them. Pushed along the direction that leaves the cloth, they now slide as on a smooth sheet, and the
cloth can be as thin as it is drawn ([chapter 077](./docs/logbook/077-the-surface-of-a-cloth.md)).

Then a net that catches a pile of cloths
([try it](https://rock-biter.github.io/force/net-cloths/)). That smooth push made the cloths in the
pile unstable, so cloths still push each other as spheres, and the smooth push stays for a cloth
that holds up loose particles
([chapter 078](./docs/logbook/078-a-surface-for-each-cloth.md)).

Before going back to those cloths, a detour: what a 3D model of a garment needs before it can be a
cloth of particles. We measured four free models and a T-shirt of our own, cut from a flat pattern.
A model made for rendering must be joined again where it was cut for its textures, made one layer
thick and given triangles of one size; and the flat pattern says what shape the cloth rests in
([chapter 080](./docs/logbook/080-from-a-model-to-a-cloth.md)).

Then that T-shirt in the engine, at its real size, with particles as small as you like
([try it](https://rock-biter.github.io/force/tshirt/)). A first try, and it shows where the engine is
not ready for a real-world scene: it is too slow, the thin layers of a T-shirt sink into each other
when it crumples, and the cloth moves by itself
([chapter 081](./docs/logbook/081-a-t-shirt-shows-the-limits.md)).

Then the rules we drew from one Mac about finding which particles touch, read again against the 43
devices people ran the [benchmark](https://rock-biter.github.io/force/bench/) on: they hold, with
thanks to everyone who sent their numbers. The grid wins only in a really small world, and the table
now keeps blocks of 32 cells together ([chapter 082](./docs/logbook/082-forty-three-devices.md)). The
benchmark stays open: your device is still welcome.

Then rigid bodies, the objects that move and turn but never bend: how engines give them a shape,
spheres stuck inside or a box in math, and how they solve their contacts on a GPU
([chapter 083](./docs/logbook/083-a-die-on-the-table.md)).

And a solver that could hold them all, AVBD, tried by script on our own particles and cloths: piles
stay still, springs hold tighter, and the floating T-shirt no longer drifts away
([chapter 084](./docs/logbook/084-a-particle-that-jumps-to-balance.md)).

Then how two open engines already run AVBD on WebGPU: it fits in a device's 8 storage buffers, and
remembering contacts costs most of the memory; neither makes particles touch each other, which is
what FORCE does ([chapter 085](./docs/logbook/085-two-engines-on-webgpu.md)).

Then that mix, tried by script: our particles touching rigid crates, in eight ways on twelve scenes.
A crate meets a particle as a particle of its own lightness, and the order counts: under a load,
solving the rigid bodies last, and fixing at once the overlap the substep made, held best. A crate made of
particles locks into whatever it lies on; pushed out along its true shape, it slides
([chapter 086](./docs/logbook/086-who-moves-whom.md)).

Before the first rigid bodies on the GPU, a place for what a particle is made of: each particle
holds the number of a row in a small table of materials, where its friction lives, with room for
what rigid and soft bodies will need
([chapter 087](./docs/logbook/087-a-row-for-each-material.md)).

Then the first rigid bodies on the GPU: crates that fall on a floor and on each other, and come to
rest in a pile or stand in a tower ([try it](https://rock-biter.github.io/force/crates/), once it
is online). At first, in a pile the crates sank into each other, and 8000 of them were as many
as it held ([chapter 088](./docs/logbook/088-crates-on-the-gpu.md)).

Then we made them hold: in a pile no crate ends more than 1 cm into another, and a tower of 30
stands still from its first step. And the page now runs 50 000 crates
([chapter 089](./docs/logbook/089-crates-that-hold.md)).

And cheaper: what does not move is not looked at again, and what is at rest sleeps. A pile of
20 000 crates at rest costs 5 ms a step ([chapter 090](./docs/logbook/090-what-a-step-costs.md)).

A tower that landed came back up as if on a spring: now a contact that parts forgets the force it
held ([chapter 091](./docs/logbook/091-a-column-on-a-spring.md)).

And the pile can be touched: a ball under the pointer pushes the crates and wakes those asleep
([chapter 092](./docs/logbook/092-a-hand-on-the-pile.md)).

Now our particles and the crates share a page: grains pile on a crate, a crate rests on grains,
each pushes the other, and grains that move wake a crate asleep
([chapter 093](./docs/logbook/093-grains-and-crates.md)). And they have friction: grains stay on
a tilted crate when it is rough enough
([chapter 094](./docs/logbook/094-grains-that-stay-on-a-slope.md)).

The crates are now on the demos page: a pile, a tower, crates dropped one by one, and crates
with particles ([chapter 095](./docs/logbook/095-crates-on-the-demos-page.md)). A crate still
goes through a cloth.

And a pile of particles now comes to rest: left alone it kept moving for minutes, so a particle
that hardly moved in a step stays where it was
([chapter 096](./docs/logbook/096-a-pile-that-never-rests.md)).

A net now holds crates, as a trial: a crate went through it, stretched it to the floor, bounced
off it and shook on it, and each of the four has its remedy
([chapter 097](./docs/logbook/097-a-cloth-that-holds-a-crate.md)). And the net under them now
stands still, where it moved as in a wind
([chapter 100](./docs/logbook/100-a-net-in-no-wind.md)).

Rigid bodies are no longer only crates: a ball rolls down a slope as the book says, and stops
on a floor ([chapter 102](./docs/logbook/102-a-ball-that-rolls.md)). And in a new demo gravity
pulls toward a point: crates, balls and particles gather into a lump
([chapter 103](./docs/logbook/103-gravity-toward-a-point.md)).

And there are walls of bricks to shoot balls at. A fast, heavy ball is a test the piles never gave:
it found a wall asleep that woke one step too late, now fixed, and a blow that makes energy, still
open ([chapter 104](./docs/logbook/104-a-wall-and-a-ball.md)).

Now the engine's own code begins. We listed what the examples hold, and tried the first piece of how
a scene will be described: the yellow ball under the pointer is a body like the others, one that the
user moves and nothing else does
([chapter 105](./docs/logbook/105-a-hand-that-is-a-body.md),
[decision 069](./docs/decisions/069-three-kinds-of-bodies.md)).

The first piece is in the package: a table that says what a rigid body is, with sizes given as in
three.js, and that the demos of the crates already build their scenes with
([chapter 106](./docs/logbook/106-a-table-of-bodies.md)).

Then what makes the bodies move went there too: a world of rigid bodies that one makes in a few
lines, and a first page that uses the package alone
([chapter 107](./docs/logbook/107-a-world-of-bodies.md),
[decision 071](./docs/decisions/071-a-world-for-the-bodies.md)).

The particles, the ropes and the cloths followed: their shaders and the code that runs them are in
the package, with no three.js in the part that simulates
([chapter 108](./docs/logbook/108-the-particles-move-in.md),
[decision 072](./docs/decisions/072-no-three-js-where-we-simulate.md)).

The shader of the bodies is now clean of its first trials: the ball under the pointer is a body
like the others on every page, for the particles too: nothing acts on a simulation that is not a
thing the engine knows
([chapter 109](./docs/logbook/109-one-hand.md),
[chapter 110](./docs/logbook/110-nothing-outside-the-engine.md),
[decision 074](./docs/decisions/074-nothing-in-a-simulation-outside-the-engine.md)).

The shaders of the particles lost the switches that closed studies had left in them
([chapter 111](./docs/logbook/111-what-the-trials-left.md)). Particles are of one size
unless who uses the engine asks for many at the start, and only the shaders for that are compiled
([chapter 112](./docs/logbook/112-a-table-that-moved-the-cost.md),
[decision 075](./docs/decisions/075-one-radius-unless-sizes-are-asked-for.md)).

The package now has one `World` for rigid bodies and particles together, and a page made with
it alone
([chapter 113](./docs/logbook/113-one-world.md),
[decision 076](./docs/decisions/076-one-world.md)).

The demos of rigid bodies are now written as someone who installs the package would write them
([chapter 114](./docs/logbook/114-as-a-user-would.md),
[decision 077](./docs/decisions/077-demos-as-a-user-would-write-them.md)),
each in a file of its own that can be read alone
([chapter 115](./docs/logbook/115-a-file-for-each-demo.md)).

Before giving the world more kinds of gravity and a ground that one adds, we read how six
engines let their users say the two
([chapter 116](./docs/logbook/116-gravity-and-ground-in-other-engines.md)).

A world can now have several gravities at once, as pulls toward points that add up, and has a
ground only if one gives it one
([chapter 117](./docs/logbook/117-more-than-one-gravity.md),
decisions [078](./docs/decisions/078-gravity-as-sources-that-add-up.md) and
[079](./docs/decisions/079-a-ground-one-adds.md)).

The demos of loose particles are written with the world too, a file each
([chapter 118](./docs/logbook/118-loose-particles-a-file-each.md)).

Before saying ropes, cloths and nets to the world, we read how six engines and one web project
say them: most have a general list of points and springs, with builders on top for a rope, a grid or
a 3D model, and none asks its user to sort the springs
([chapter 119](./docs/logbook/119-ropes-and-cloths-in-other-engines.md)).

And we decided how: one adds ropes, cloths, particles and bodies to the world, then starts it; a
cloth is placed like a three.js mesh, by its center and a turn; and what will come later is
announced, so the engine keeps room for it
([chapter 120](./docs/logbook/120-a-cloth-like-a-mesh.md), decisions
[081](./docs/decisions/081-a-world-is-filled-then-started.md) and
[082](./docs/decisions/082-a-cloth-and-a-rope-placed-like-a-mesh.md)).

The world now works that way for rigid bodies and loose particles: one makes them with `new`,
adds them, and starts the world with `init`, which counts the room they need. Sixteen demo pages
were written again on it, and five of them give the same numbers as before to the last digit
([chapter 121](./docs/logbook/121-a-world-that-fills-then-starts.md)).

Walls are things one adds too, written as three.js writes a plane, and the ground is one of
them; rigid bodies now meet them, not only particles
([chapter 122](./docs/logbook/122-walls-that-bodies-meet.md),
[decision 084](./docs/decisions/084-walls-as-things-met-by-bodies-and-particles.md)).

Walls stay where they are made: they set the limits of a scene, and what moves is a body
([chapter 123](./docs/logbook/123-walls-that-stay.md),
[decision 086](./docs/decisions/086-walls-stay-where-they-are.md)).

The demo of two points that pull is now a solar system: a sun and seven planets that pull, and a
disk of particles, crates and balls that starts turning
([chapter 124](./docs/logbook/124-a-solar-system.md),
[try it](https://rock-biter.github.io/force/gravity-points/)).

Particles and bodies can now enter and leave a world while it runs; room kept for those not in
costs no time ([chapter 125](./docs/logbook/125-particles-that-come-and-go.md),
[decision 087](./docs/decisions/087-present-particles-first.md)).

The page about drawing particles and the fountain run on the package too
([chapter 126](./docs/logbook/126-two-pages-move-over.md)).

Ropes and cloths are things one adds too: `new Rope` and `new Cloth`, placed as a three.js mesh
is, held where one says. The demos of the ropes and of the cloth run on them
([chapter 127](./docs/logbook/127-ropes-and-a-cloth-on-the-world.md),
[try it](https://rock-biter.github.io/force/cloth/)).

Every demo with a code file of its own has a button, at the bottom right, that shows that code
([chapter 128](./docs/logbook/128-the-code-behind-each-demo.md)).

A body of particles and springs can now be given as one wants it, a `SoftBody`, and two of them
tied with a spring: the new demo hangs a net of ropes as a sack, with wooden balls inside
([chapter 129](./docs/logbook/129-a-sack-of-ropes.md),
[try it](https://rock-biter.github.io/force/rope-net/)).

**Next:** the hand that grabs a cloth, then the curtains and the nets on the package, every demo written as someone who installs the package would, then a new version on npm; after it, the T-shirt, and a grid where particles find bodies with no fixed room ([decision 090](./docs/decisions/090-the-grid-where-particles-find-bodies.md)); and pages of documentation; later a margin for what nobody announced; and a large body under many others, which today lets some through. Then cloth on cloth, other shapes for rigid bodies, and letting
the engine's user choose how each body is solved
([decision 054](./docs/decisions/054-the-user-chooses-how-each-body-is-solved.md)). Only crates so
far: other shapes and joints are still to study. The T-shirt's limits wait until rigid bodies are
in. Still on the list: the pages moved to blocks of 32, why cloths with the smooth push tangle,
springs for any net and lighter particles.

Every step, with what we learned and what went wrong, is in the [logbook](./docs/README.md).

## Goals

- Run the simulation on the GPU with WebGPU compute shaders.
- Stay independent of any rendering library.
- Add a WebGL fallback later on.

## Requirements

A [browser with WebGPU support](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status),
on a page served from HTTPS or localhost.

The WebGPU types are built into TypeScript 6 and later. On TypeScript 5, also install
[`@webgpu/types`](https://www.npmjs.com/package/@webgpu/types).

## Usage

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
world.add(new SoftBody({ positions: new Float32Array([0, 6, 2, 1, 0.3, 6, 2, 1, 0, 6.3, 2, 1]), springs: [0, 1, 1, 2, 2, 0] }))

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
copy, once the world has started. The world keeps its particles in the order of where they are, so
particle `i` of the cloth is in the row that `world.particles.registerBuffer` gives for the name
`cloth.first + i`. This is what is on the `dev` branch: the version on npm, 0.1, still has the first `World`,
of particles alone.

**Give FORCE your renderer's GPU device.** A buffer created on one device cannot be used on
another, so if FORCE and your renderer each had their own, every position would have to travel
through the CPU between them. When no `device` is given, FORCE requests one of its own: fine for a
page that only simulates. Examples with three.js and other libraries will follow.

## Documentation

The development logbook and study notes are in [docs/](./docs/README.md).

## Development

```sh
npm install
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
mistake in the docs, see [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE)
