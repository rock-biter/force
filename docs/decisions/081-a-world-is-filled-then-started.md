# 081 · A world is filled, then started

*Accepted · December 7, 2026 · The user, in place of [decision 080](./080-ropes-and-cloths-as-one-description-with-builders.md), after reading how other engines do it ([chapter 119](../logbook/119-ropes-and-cloths-in-other-engines.md))*

**Decision:** we will put a world together in two times, and the engine will know every thing it is ever to hold before it starts. First one gives it its things, each made with `new`: rigid bodies, sets of loose particles, ropes and cloths. What is there from the start goes in with `world.add(…)`; what will come only later is announced with `world.prepare(…)`. Then `await world.init()`: the engine keeps the room all of them need, puts in its buffers what was added, makes the groups of springs, those of the things prepared too, works out which rope or cloth each particle is part of, builds the tethers, and compiles only the shaders that what was added or prepared needs. Then the steps run, and the prepared things enter with `world.add` and leave with `world.remove`. A thing neither added nor prepared is refused, with an error that says to prepare it. As an option, a world can be given a margin of the user's own choosing: then `world.tryAdd(…)` puts in a thing nobody announced if the margin holds it, and answers whether it did, with no error. How the things are joined, and all that asks for a knowledge of the GPU, stays inside the engine.

## Why

In the first cut the particles were given all at once, as numbers, with `world.particles.reset` ([chapter 118](../logbook/118-loose-particles-a-file-each.md)). The user does not want to call `reset`, nor to join pieces and keep track of where each begins: that is the engine's work. Things added one by one and a start that knows all of them is how a three.js scene is built, with `scene.add`. A buffer in WebGPU never changes size once made, so a world that takes things while it runs needs room kept from the start, as ours does for rigid bodies and three-avbd does with its `maxParticles`. An `InstancedMesh` of three.js is the same: made for a maximum, with a count of how many are in use. A world that knows everything is predictable: what ran once runs again, and a rope that appears in the middle finds its shaders compiled and its springs sorted. The margin is for a game where what comes depends on the player, and `tryAdd` lets the game choose what to do when the room is over, as three-avbd's `addCloth` answers `null` when its slots run out.

## Not chosen

- **A scene of numbers given with `reset`** ([decision 080](./080-ropes-and-cloths-as-one-description-with-builders.md)): the user joins the pieces and keeps their numbers.
- **A margin the engine guesses by itself:** too small, it fails late and at random; too large, it wastes memory. Only the user knows what may come.
- **Buffers that grow when they are full:** no most, but a stop when it happens, and the renderer has to follow a new buffer. Later, if a game needs it.

## Consequences

- Making a world no longer waits for the GPU: `init` does. `World.create` becomes `new World(…)` and `init`.
- No `springs: true` to say: the shaders of the springs are compiled if a rope or a cloth was added or prepared.
- `world.particles.reset` goes: the six demos of loose particles and `examples/world` are written again with `world.add`. Rigid bodies too take room from what was added and prepared, not from a number said when the world is made.
- Each thing knows, once it is in, where its particles are in the world's buffer, so that a renderer draws them from there.
- Room kept empty costs memory. It must not cost time: the passes have to run over what is present, which we check when we build it. A thing that leaves leaves a hole, which the next one fills.

## Still open

How a margin is said, in particles and bodies or in things, and which shaders it compiles. Particles of different sizes asked for when the world is made ([decision 075](./075-one-radius-unless-sizes-are-asked-for.md)) or seen at `init`. Many copies of one prepared thing. Growing past the room.

To weigh later, the user's idea: *scenes*. A scene is a list of things, and a thing can be in several scenes at once. The world would then keep room not for every thing at once, but for the scene that needs the most.
