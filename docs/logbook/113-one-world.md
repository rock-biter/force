# 113 · One World

*December 6, 2026 · 3 min read*

**In short:** The package `force-gpu` now has one `World`, where rigid bodies and particles live together: a page gives it crates and a block of particles, and one call at every frame runs them all. The two older worlds left the package. Its first run with a heap falling on crates showed particles thrown 18 m up: seen, and the cause not looked for.

## The story

**Three that did not know each other.** After the last moves, the package had three things that run a simulation. The first `World`, from the first chapters: particles that fall on a floor, the one on npm. `BodyWorld`, for rigid bodies, the crates and balls that turn and pile up without bending ([chapter 107](./107-a-world-of-bodies.md)). And the code of the particles of the demos, the small spheres that heaps are made of ([chapter 108](./108-the-particles-move-in.md)). What made bodies and particles run together was a page of the examples, by hand: it counted how many steps of 1/60 of a second a frame is worth, wrote on the GPU the bodies that had changed, and launched the shaders of the two in the right order. Someone who installs the package would have had to write all that too.

**The choice.** One `World`, and the two older ones out of the package: the user said yes ([decision 076](../decisions/076-one-world.md)). Code written for the version on npm will stop working, so the next will be 0.2.0. And the work is in two parts: now a world that runs everything, with the particles given as plain numbers; later, with a decision of its own, how one says a heap, a rope, a cloth.

**What it looks like.**

```ts
// room for 202 bodies, and particles of 10 cm, all of one size
const world = await World.create({ device, bodies: 202, particles: { radius: 0.1 } })
world.bodies.add({ shape: { box: [1, 1, 1] }, position: [0, 3, 0], density: 400 }) // kg/m³
const hand = world.bodies.add({ type: 'kinematic', shape: { ball: 0.6 } })
// four numbers for each particle: x, y, z where it starts, and 1 / its mass, as the shaders keep it
world.particles.set({ positions })

hand.moveTo([x, y, z]) // each frame
world.update(frameTime)
```

A *kinematic* body is one that the page moves and nothing in the simulation can ([decision 069](../decisions/069-three-kinds-of-bodies.md)). Whether the particles have one size or many is said when the world is made, since only the shaders for one case are compiled ([decision 075](../decisions/075-one-radius-unless-sizes-are-asked-for.md)). Who draws reads `world.bodyBuffer` and `world.particles.buffer`, the blocks of memory on the GPU where bodies and particles are, with no copy ([decision 012](../decisions/012-renderers-read-the-gpu-buffer.md)).

**Where the first world went.** Two of the first demos and eight guides are made on its code. It moved as it was to a folder of the examples, `examples/first-world/`, and they read it from there.

**A page.** `examples/world/`, the page made with the package alone, now has bodies and particles: a slab that never moves, 200 crates and balls, a ball under the pointer, and 20 000 particles that fall on them. We ran the page in a browser with no window, where it sends the bodies and the particles as numbers. With bodies alone, after 150 steps, none had gone through the slab, as with `BodyWorld`; 100 were on it, where a run of `BodyWorld` had 95, and the rest had slid off. Two runs of this page do not give the same numbers, so we take 95 and 100 for the same. With the particles, no position that is not a number after 150 steps and after 400. The user tried it by hand.

**Smaller than said.** We had said the page of the heaps, one page of code that nineteen demos of particles, ropes and cloths are made of, would move to the world in this step. It did not. It uses some twenty settings and its own tools to time the shaders, which the world does not give: moving it meant opening the inside of the world, or rewriting half the page. It is the next step.

**Up in the air.** The numbers of the first run had one that was wrong: the highest particle was 18 m above the floor, and the block they start in ends under 11 m. After 150 steps, 255 particles of 20 000 were above 11 m. With one body, a ball, in place of 200, none: it comes with many bodies, crates among them. The demos with crates set to 0.5 the strength of the *levels*, a part of the code that parts the particles, which pushes harder those with many others above them; the world had 1.5. With 0.5 in the world, 130 particles above 11 m in place of 255. And an older demo, with 200 crates in place of its 60, sends particles to 8 m by the old code, on another scene: so the fault is at least in part older than the new world. What throws them, we did not look for.

## What we take away

- A world is what a page had to do by hand: the count of the steps, the writes before the steps, the order of the shaders.
- A number that looks only large is worth a look: "highest 18 m" was among numbers that were all fine.
- To tell a fault of new code from one of the engine, run the old code on the same kind of scene.
- Saying a step came out smaller is part of the step.

## Open questions

- Particles thrown up when a heap falls on crates.
- Ropes, cloths and what the demos change while they run (a box that tilts, friction, how a step is cut) are not in the world.
- The world was not tried with particles of many sizes, in Safari or on a phone. The two first demos were opened by the user, not measured.

## Sources

- None new.

## Next step

The page of the heaps on the world.
