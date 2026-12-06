# 107 · A World of Bodies

*December 6, 2026 · 3 min read*

**In short:** The rigid bodies of the demos, the crates and balls that turn and pile up without bending, now run from the package: their shader, the code that launches it, and a world one can make in a few lines. A new page uses nothing else for its physics. Its first run showed a limit we had not seen: a slab let the crates fall through it because of the order the bodies were added in.

## The story

**What was missing.** [Chapter 106](./106-a-table-of-bodies.md) put in `src`, the folder of the package `force-gpu`, a table that says what a rigid body is: a row of numbers for each, with no GPU in it. Everything that makes the bodies move was still in the folder of one demo, the crates. There was the shader: not one that draws, but a compute shader, a program that the GPU runs once for each body to work out where it goes. And there was the code that makes the buffers, the blocks of memory on the GPU where the rows are kept, and launches the *passes*, the parts of the shader run one after the other at each step of the simulation.

**Three pieces.** The shader moved as it is, to `src/shaders/bodies.wgsl`. The code that owns the buffers and knows the order of the passes moved to `src/body-passes.ts`, without the scenes, which are the demo's. Over them a new class, `BodyWorld`, is what someone who installs the package sees:

```ts
// room for 202 bodies, on the GPU device the renderer draws with
const world = await BodyWorld.create({ device, capacity: 202 })
// a crate of 1 m, of a wood of 400 kg/m³
world.bodies.add({ shape: { box: [1, 1, 1] }, position: [0, 3, 0], density: 400 })
// a ball that we move, and that nothing in the simulation moves
const hand = world.bodies.add({ type: 'kinematic', shape: { ball: 0.6 } })

hand.moveTo([x, y, z]) // each frame
world.update(frameTime)
```

`world.bodies` is the table of chapter 106. `update` takes the time a frame lasted and runs as many steps of 1/60 of a second as fit in it ([decision 007](../decisions/007-fixed-timestep.md)); before them it writes on the GPU the rows that changed. A body can be added while the world runs, as long as there is room: the passes work on the rows that hold a body, not on all. The code that draws reads `world.buffer`, the bodies as they are on the GPU, with no copy ([decision 012](../decisions/012-rendering-reads-the-buffers.md)).

**Two worlds, for now.** The package already had a `World`, from the first chapters: particles that fall on a floor. It stays as it is, next to the new one, so nothing that is on npm breaks. When the particles of the demos come into the package the two will be one ([decision 071](../decisions/071-a-world-for-the-bodies.md)).

**The demos, lighter.** The file of the crates' demo went from 713 lines to 344. What is left are its scenes, and a thin wrapper around the passes of the package. Every page with crates goes through that file, some with particles too, and none was changed. Two of its scenes, a wall of bricks and a tower of crates, we ran before and after the move in a browser with no window, which prints the bodies as numbers: the same. On the wall, 5524 points where two bodies touch, and no brick moving.

**A page with the package alone.** The new page, `examples/world/`, has a slab that is fixed and tilted by 10°, 200 crates and balls that fall on it, and a ball under the pointer that is *kinematic*: the user moves it, and nothing in the simulation can ([decision 069](../decisions/069-three-kinds-of-bodies.md)). All its physics is the calls above, a few times over.

**Through the slab.** The user tried it, and crates fell through the slab, which was 5 m wide. A slab too large had done this before ([chapter 102](./102-a-ball-that-rolls.md)). To find who is near whom, space is cut into a grid of cells of 2.2 m, and a body is looked for from its center, no farther than the cells next to its own: the far end of a slab of 14 m was never found. That was the first guess, and it was wrong. A slab of 4 m, 2 m from its center to its edge and so within reach, still had 38 bodies of 200 under it after 150 steps.

**The row.** The cause was the slab's row in the table. A contact between two bodies is kept by the one with the lower row of the two, in its list of neighbours, which has 20 places. The slab was added first, so it was row 0, the lower of every pair: it had a contact with 20 bodies at a time, and the others near it fell as if it were not there. Added after the crates, a slab of 5 m has none under it after the same 150 steps, and 95 on it; the rest are beside it, on the floor. The demos never showed this because their large bodies came last, by chance. The page now adds the slab last, and says why: a way around, not a cure.

## What we take away

- A world is three things: a table that says the bodies, the passes that move them, and a clock that says how many steps a frame is worth.
- Code moved as it is can be compared, number by number, with what it was. Code rewritten on the way cannot.
- The first page written as a user would write it found a limit that the demos had not.
- A known cause is the first guess, not the answer: the slab was within the limit we knew.

## Open questions

- A body has room for 20 neighbours, and a contact is kept by the lower row of the two: a floor or a wall under many bodies runs out of places. The order of `add` must not matter.
- A body is in the grid by its center alone: one much larger than a cell is not found far from its middle (chapter 102).
- The shader still calls every body a crate, and holds what single demos tried: the old ball of the pointer, bodies that land softly, gravity toward a point.
- The passes are exported next to the world, for the pages that run their own passes between them: whether that stays public.
- Gravity is one number, down, and the floor is at y = 0.
- The pages were only opened with no window; the errors of the console were not read, and Safari and a phone were not tried.

## Sources

- None new.

## Next step

The user chooses: cleaning the shader, the particles into the package, or the limits of a large body.
