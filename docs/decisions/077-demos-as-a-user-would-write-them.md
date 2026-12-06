# 077 · Demos as a user would write them

*Accepted · December 6, 2026 · The user, before the demos moved to the world ([chapter 113](../logbook/113-one-world.md))*

**Decision:** we will write every demo with what the package gives to who installs it, the `World`, and nothing of its inside. What a demo needs and the world lacks is added to the world, as something a user could call. For the demos of rigid bodies that is: `world.clear()`, to start a scene again; `world.rehearse()`, to let the contacts of a scene learn their forces before it starts; `world.set()`, to change friction, rolling and gravity while it runs; and how a step is cut, as options of `World.create`.

## Why

A demo that reaches into the engine shows what the engine's authors can do, not what a user can. The first page written with the package alone found a limit the demos had hidden ([chapter 107](../logbook/107-a-world-of-bodies.md)); every demo written so is a test of the API, and a missing feature shows as a missing demo ([decision 074](./074-nothing-in-a-simulation-outside-the-engine.md)).

## Not chosen

- **A new world at every restart:** nothing to add, and the shaders compiled again each time.
- **The rehearsal always, hidden in the first step:** nothing to call; but a scene that starts with bodies in the air pays 20 steps for nothing, and bodies added later would ask when it runs.
- **The tools that measure in the API** (reading the contacts, timing each shader): they are ours, not a user's. Pages that measure the inside may import from `src/` and are not demos.

## Consequences

- The checks of the demos lose what only the inside knew: how many contacts a step took, the contacts of one body, the time of each pass. When we need them again they come back as a tool of their own.
- A body used again, as a ball shot a second time, needed a command: `body.reset()`.
- A body added with a velocity is written as one that already moved so: before, the page set that number by hand.
- Changing how many bodies a scene has still makes a new world: its room is fixed when it is made.

## Still open

The same for the demos of particles, ropes and cloths. Taking one body away. Friction of the particles in `set`.

## Revisit if

A demo cannot be written without the inside, and what it needs is not something a user would ask for.
