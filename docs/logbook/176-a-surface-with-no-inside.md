# 176 · A Surface With No Inside

*December 18, 2026 · 4 min read*

**In short:** A study, with no code: how engines let things collide with a level made of triangles that does not move, and what FORCE would need. Every engine solves the same three problems in nearly the same way, and FORCE's ground with hills already solves two of them. A hypothesis for the third, how to find the triangles, leaves the road the others take, and has to be measured before it is believed.

## The story

**The question.** FORCE, the engine, simulates particles, ropes, cloths and rigid bodies on the GPU. What they rest on today is a wall, a flat ground, or a ground with hills. The user asked for the next thing: a *mesh*, the triangles of a room or a rock as a 3D program makes them, that everything collides with. How do other engines do it, what goes wrong, and how would it fit FORCE? Four AI agents read in parallel: the code of FORCE, five engines for the CPU, what is done on the GPU, and the engines of the web. Their key quotes were checked against the files they saved.

**A mesh has no inside.** A box knows what is in it. A room is only its walls: a body collides with two or three triangles at a time, each a flat shape alone, and the work is to make them act as one surface. Three problems follow, and [the page of theory](../topics/static-mesh.md) has each with its sources.

**Which triangles.** All the engines read, Jolt, PhysX, Bullet, Rapier, and on the GPU Warp, Newton and three-avbd, build a tree of boxes once, a *bounding volume hierarchy*: a box around all the triangles, cut into smaller boxes, down to a few triangles. None uses a grid of cells for a mesh: a level has triangles of every size, and a grid wants one size.

**The seams.** A ball on a flat floor of two triangles sinks a hair into it, and the second triangle, seen alone, pushes it back from its edge: the ball trips on nothing. Erin Catto of Box2D named it a *ghost collision*. The cure is the same everywhere: an edge may push sideways only where the surface really folds. Jolt marks such edges when the mesh is made, with 5 degrees as the angle.

**No thickness.** A triangle is infinitely thin. So engines give it one side only, start contacts a little before touching, and for particles limit the speed.

**The first surprise: FORCE has done most of it.** Its ground with hills ([chapter 145](./145-a-ground-with-hills.md)) is a mesh of triangles on a grid. A sphere is tried against each triangle by its nearest point; an edge counts only on a ridge that folds by more than 5 degrees, the same number as Jolt's, found on our own road; a body keeps at most 4 slopes, grouped by their normals within 5 degrees, as PhysX groups its contacts. Particles are kept under one radius a substep ([chapter 033](./033-the-speed-limit.md)). What a free mesh adds is what the grid of heights gave for nothing: which triangles are near, which edges fold, and which side is out.

**The second: three-avbd already has meshes.** The project we watch built them in WGSL, the shader language of WebGPU: a tree made on the CPU and walked in the shader with a stack, a list of up to 32 nodes to come back to, at most 64 triangles for a body on a mesh, edges marked as Jolt does. It also tried a *distance field*, a 3D texture that says how far the surface is, and judged it wrong for levels: "a wall thinner than about a cell can vanish". Its last commit is still the one we knew, `40e4db8`.

**The hypothesis, and where it leaves the road.** In FORCE a particle asks about the ground in every *round of pushes*, the passes that move overlapping particles apart, several times in each of the small steps a step is cut into, and remembers nothing between rounds. On the hills that is one read of a grid. A tree would ask each of 100 000 particles for a walk of some tens of nodes, each time; and on a GPU the threads of a group wait for the longest walk. So the proposal is a grid after all: cells, each with the list of the triangles near it, made once on the CPU and kept in textures, which a particle reads in one cell and a body in the few its box reaches. The fault of a grid with triangles of every size is paid in memory at the start, not at each step. No engine we read does this for a mesh. That is a reason to measure it first, against a tree, on 100 000 particles and 100 000 triangles.

## What we take away

- A mesh is three problems: finding triangles, seams, thickness. The second and third have a few cures, the same in every engine, and FORCE's hills already hold one of each.
- When every engine we read chooses a tree and we lean to a grid, either our case differs or we are wrong. Ours differs in one thing, particles that ask many times a step. Only a number can say if that is enough.
- A distance field is the cheapest to ask and the first to lose a thin wall.
- Nobody collides the triangles of a mesh with those of another, and a mesh that moves is advised against, or needs a distance field.

## Open questions

- Two faults a reader found in the hypothesis at once: a cell with too many triangles has its list cut, which is a hole in the level; and a thickness of one radius behind a triangle reaches through a wall thinner than that.
- Grid or tree: the first measurement. Then the longest list of a cell on a real level, and the memory.
- The edges of a mesh against the faces of a box or a hull: the corner of a step under a crate. The hills do it for boxes only.
- Not verified from a first source: Havok's welding; which test Bullet runs by default for a convex shape and a triangle; how many bytes a triangle takes in each engine, which no engine states and we added up ourselves; FleX's inner structure, which is closed. Whether a `r32float` texture can be read with filtering in WebGPU without a feature was not checked: the hypothesis reads single texels.

## Sources

All in [the page of theory](../topics/static-mesh.md#sources), each with what was read of it. The papers are in `library/`.

## Next step

The user read the hypothesis and chose to start with the tree, as the other engines do, and to compare a grid with it later. So: the hypothesis idea by idea in chat, then the first piece, a mesh prepared on the CPU with its tree.
