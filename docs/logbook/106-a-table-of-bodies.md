# 106 · A Table of Bodies

*December 6, 2026 · 3 min read*

**In short:** The first code of the engine as it will be goes into the package: the table of the rigid bodies, which says what a body is to who uses FORCE and writes it as the GPU holds it. It does not touch the GPU yet. The demos of the crates already build their scenes with it.

## The story

**The smallest piece.** [Chapter 105](./105-a-hand-that-is-a-body.md) left a plan: a skeleton in `src`, the folder of the package `force-gpu`, then the engine moved there one piece at a time. A world that owns the buffers and runs the passes, the shaders launched one after the other at each step of the simulation, is a large piece. We began with what comes before it: how a body is described. That part is arithmetic alone, so it can be tested with no GPU, and it is where the API shows first.

**What it looks like.** A table with room for a number of bodies said at the start, since a buffer on the GPU has a size that is fixed:

```ts
const bodies = new Bodies(100)
const crate = bodies.add({ shape: { box: [1, 1, 1] }, position: [0, 3, 0], density: 400 })
const hand = bodies.add({ type: 'kinematic', shape: { ball: 0.5 } })
hand.moveTo([2, 0, 1])
```

A body has a type, one of the three of [decision 069](../decisions/069-three-kinds-of-bodies.md): *dynamic*, moved by the simulation, and the one a body is if nothing is said; *fixed*, which never moves; *kinematic*, moved by who uses the engine and by nothing else. `add` gives back the body, to command it through, as `scene.add` in three.js is given a mesh one keeps. Each body is a row of 24 numbers of 4 bytes, the 96 bytes of [decision 066](../decisions/066-a-body-says-its-shape.md): the table is those rows, one after the other, ready to be copied into a buffer.

**Sizes as in three.js.** A box is given by its three sizes, whole, as `BoxGeometry`, and a ball by its radius, as `SphereGeometry`. Rapier, a physics engine many use on the web, asks for half the sizes, and our shaders keep half the sizes too: the table halves them. Whoever draws a body with three.js gives the same numbers to the mesh and to the engine.

**Mass.** A dynamic body weighs its density times its volume, 1000 kg/m³ if nothing is said, as water; or the mass is given in kg. A body that is fixed or kinematic has a mass of 0, which the shaders read as a mass with no end, even if a mass or a density is given for it.

**Three commands.** `moveTo` says where a kinematic body must be after the next steps: it travels there. `place` puts a body somewhere without travelling, at rest: a teleport, for a start and not for a move. `reshape` changes its shape. They are apart because chapter 105 showed they are not the same to a crate that is touched: one comes with a speed, the others do not. No command acts when it is called. Before the next steps, `changes` tells which rows to write on the GPU: a body just added or changed, a kinematic body that moves, and one that has just stopped, written one last time so that its speed does not stay in the row.

**Used at once.** The demos of the crates wrote each row by hand, a number at a time at its place. Now they call the table. So does the yellow ball that follows the pointer and pushes the crates, which with `?hand=body` in the address is a kinematic body (chapter 105, earlier today): it is kept in a table of one body, and the code written by hand for it is gone. We compared every scene before and after, number by number: the same. And the pages run as before, in a browser with no window that prints numbers: a pile swept by the ball, a tower, a wall.

**A fright.** The wall fell by itself in the check: all 300 bricks moving, none at rest, and more points of contact between bodies than the list that holds them has places for, 5693 against 5184: 16 for each of 324 bodies, the bricks and 24 balls. The code from before the change did the same. The page of the walls asks for 32 places a body, and the check had asked for 16, with which a wall moves by itself: the limit of [chapter 104](./104-a-wall-and-a-ball.md), not something new.

## What we take away

- The first piece of an API can be one with no GPU in it: what a thing is, before what is done with it.
- A table with a fixed room, a row a body, and a body given back to command it through.
- Sizes as three.js gives them; the engine keeps the halves.
- Moving, placing and reshaping are three commands, and none acts before the next steps.
- Before blaming a change, run the same check on the code before it.

## Open questions

- Taking a body away, and what an empty row is to the passes.
- A body that is read: where a dynamic body is lives on the GPU.
- The package still holds the `World` of the first chapters, particles that fall on a floor, next to the table.
- Materials: a body has a density, not yet a row in the table of [decision 055](../decisions/055-a-row-for-each-material.md).

## Sources

- None new.

## Next step

The world: what owns the buffers of the bodies and runs their passes, with the shaders of the crates moved into the package.
