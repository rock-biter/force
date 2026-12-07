# 080 · Ropes and cloths as one description, with builders on top

*Withdrawn · December 7, 2026 · Proposed by Claude after [chapter 119](../logbook/119-ropes-and-cloths-in-other-engines.md); the user did not take it: no `reset`, and nothing for the user to join by hand. In its place [081](./081-a-world-is-filled-then-started.md) and [082](./082-a-cloth-and-a-rope-placed-like-a-mesh.md)*

**Decision:** we will let a scene given to `world.particles.reset` say, beside where each particle starts and 1 / its mass (0 for one that is held), its *springs*, two particles each with an optional length at rest, taken from the start when not given, and whether it is a bend link; and its *sheets*, the first particle, columns and rows of each cloth laid out as a grid. The engine works out the rest: the groups of springs, which rope or cloth each particle belongs to (those joined by springs, directly or through others), and the tethers from the held particles of each sheet. On top, builders that write that description and nothing else: `rope`, `cloth` (a grid, held by its top row, its corners or any point a function picks: a net is a cloth held by its corners) and `clothFromMesh` (arrays of positions and indices, welded), with a function that puts several in one scene and says where each begins. A world that will have springs says so when it is made, as it does for sizes.

## Why

Today the page writes each spring, sorts the springs into groups ([decision 037](./037-springs-one-by-one-in-groups.md)) and names the cloth of each particle by hand: work the GPU needs and the user does not care about. Of the engines read, Jolt, PhysX, Bullet, MuJoCo and three-avbd have this same shape, a general description with builders that fill it in, and in Jolt and PhysX the engine makes the groups. The builders cover the twelve demos; the general layer covers what they do not, as three.js has `BufferGeometry` under `BoxGeometry`. Sheets stay grids because our surface ([decision 047](./047-pushed-by-the-surface.md)) and our tethers ([decision 065](./065-a-cloth-stays-in-the-particles.md)) know only grids.

## Not chosen

- **Springs alone:** a list of springs does not say where a cloth's surface is, so the surface and the tethers are lost.
- **Ready shapes alone:** the T-shirt, a cloth made from a model, fits none, nor would a bag or a hammock.
- **Triangles in place of sheets, as the others have:** right in the end, but the surface and the tethers would have to learn triangles first: engine work for another step.
- **One call per piece on the world, such as `world.addRope`,** as Bullet and three-avbd have: our particles are given all at once with `reset` ([chapter 118](../logbook/118-loose-particles-a-file-each.md)), and a piece added alone needs room kept free in every buffer.
- **A `BufferGeometry` for `clothFromMesh`:** no three.js where we simulate ([decision 072](./072-no-three-js-where-we-simulate.md)); it takes the arrays one holds.

## Consequences

- The twelve demos lose their own code for ropes and cloths, and write `rope(…)` and `cloth(…)`.
- The groups are made on the CPU at every `reset`: a cost for a mesh of thousands of springs, to measure.
- The tethers know only the four corners of a net today: they must learn any held particle of a sheet.
- How stiff the springs are stays a setting of the world, one for stretch and one for bend, with their damping, changed by `world.particles.set`.
- A scene with springs on a world made without them stops with an error that says what to change.

## Still open

A surface made of triangles, for the T-shirt. A particle tied to a moving body. A stiffness for each spring. The hand that grabs a cloth, which is still a buffer of its own outside bodies and particles ([decision 074](./074-nothing-in-a-simulation-outside-the-engine.md)). A rope that twists.

## Revisit if

A demo needs a cloth that is neither a grid nor a mesh, or making the groups at `reset` costs too much.
