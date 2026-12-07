# 083 · Starting again, and room that only grows

*Accepted · December 7, 2026 · The user, who chose how a scene starts again and the names, and accepted the rest, proposed by Claude while building [decision 081](./081-a-world-is-filled-then-started.md) ([chapter 121](../logbook/121-a-world-that-fills-then-starts.md))*

**Decision:** we will make the things of a world with `new Body(…)` and `new Particles(…)`. A scene starts again with `world.clear()`, which takes every thing out and brings the world back to before `init`, then the things given again and `init` once more. The room for bodies only grows: an `init` that needs no more keeps the buffers it has, and one that needs more makes them again, larger, and the body buffer with them. While `init` is on its way the world takes nothing, and a `clear` in that time stops the start. Before the start, a world does not step: `update` runs no step. The walls of the particles are said with the particles, `particles: { radius, walls }`, and changed with `world.particles.setWalls`. What the world says of its bodies is `bodyCount`, how many are in, and `bodyRoom`, how many there is room for.

*The walls of the particles, said with them, are superseded by [decision 084](./084-walls-as-things-met-by-bodies-and-particles.md): walls are things now, met by bodies too.*

## Why

The demos have sliders that change how many things a scene has, and a restart button: with things known before the start ([decision 081](./081-a-world-is-filled-then-started.md)), starting again is filling again. Making the buffers again at every restart would compile the shaders of the bodies each time, and give a renderer a new buffer each time; room that only grows does it only when a slider goes past the most so far. A world that took a thing while it starts would leave it out without a word, since `init` counts its things before it waits for the GPU.

## Not chosen

- **A new world at every restart:** the page would have to make again all that reads its buffers. The user chose `clear` and `init`.
- **`RigidBody` and `ParticleSet`,** as in Rapier and three-avbd: the user chose `Body`, the name the engine already had, and `Particles`.
- **Walls as things to add:** they would be the only things that change while the world runs, for a box that turns. They stay a setting of the particles, the only ones that meet them.

## Consequences

- A renderer that draws the bodies must look again at `bodyBuffer` after each `init`, and make its meshes again if it changed: `examples/kit/bodies-view.ts` does it.
- A page that starts again must wait for `init` before it starts again a second time: `examples/kit/serial.ts` queues the starts.
- Room left by a scene with more bodies stays kept, and costs memory, until the world is destroyed.

## Revisit if

A game needs room to shrink, or a restart that does not wait for the GPU.
