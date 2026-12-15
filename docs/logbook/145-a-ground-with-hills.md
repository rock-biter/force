# 145 · A Ground with Hills

*December 15, 2026 · 4 min read*

**In short:** The user asked for a ground with hills. Six ideas in chat, then how six engines do it: a grid of heights, two triangles a square, and each body tested in full against every triangle under it, with a cure for the seams between triangles that we had not thought of. And a check of our own: a compute shader can read the heights from a texture, so they need none of the few buffers a shader may use. Nothing built yet.

## The story

**Six ideas, in chat.** A ground with hills is a grid of heights, a *heightfield*: the displacement map of three.js, as numbers. (1) The square under a point is found with a `floor`, no search. (2) A square is two flat triangles, and which of the two a point is over is said by comparing how far along x and along z it is in the square. (3) Today our ground is one flat plane, a wall that faces up, and a particle nearer to it than its radius is pushed out along its normal. With hills it is the same, with another plane under each particle. (4) A particle is a sphere: in a valley it touches two triangles, so one is not enough. And planes are not enough either. On a roof, the plane of the right slope goes on rising past the top, over the left slope: a sphere lying on the left slope is under that plane, and would be pushed by a slope it does not touch. So the test is against the nearest point of each triangle, on its face, an edge or a corner. (5) A ball is a large particle. A crate tested only by its 8 corners, as on our flat ground today, does not see a ridge that comes up between them. (6) The heights can live in a texture: more on this below.

**How six engines do it.** Read in their code: Jolt, Godot, Bullet, Rapier (its library of shapes, parry), PhysX 5, and three-avbd, an engine on WebGPU as ours. In the table a cut is said by the two points of the grid it joins, x across and z along.

| | Heights kept as | The cut of a square | A body against the ground |
| --- | --- | --- | --- |
| Jolt | 1 to 16 bits, packed in blocks | fixed, (x, z) to (x+1, z+1) | a tree of blocks finds the triangles; each tested in full |
| Godot | floats, 1 unit apart | fixed, the other way | every square under the body's box; each triangle in full; 4 contacts |
| Bullet | the user's own array | fixed, or flipped by a pattern | squares under the box; in full; 4 contacts |
| Rapier | floats, a byte of flags a square | a flag for each square | squares under the box; in full; one set of contacts a triangle |
| PhysX 5 | 16 bits, and two materials | a flag for each square | on the GPU: the triangles under every body go into one list for all, each then tested in full |
| three-avbd | 16 bits or floats | fixed, (x, z) to (x+1, z+1) | squares under the box, 256 at most; 64 triangles at most; in full |

Four things stand out.

- **Nobody tests corners alone.** All six take the triangles under the body and run the whole test on each: for a box, the test our engine runs for two boxes, by *separating axes*: two shapes do not touch if, seen along some direction, they are apart. What bounds the work is a cap: 64 triangles for a pair in three-avbd, a shared list in PhysX.
- **Five of six need no tree.** The box around a body, straight along the axes of the grid, is a range of rows and columns: every square in it is looked at. Only Jolt keeps a tree, to skip whole blocks.
- **Seams.** Two triangles that lie flat side by side share an edge. A body sliding over it can meet that edge as if it were a corner, and get a bump from a floor that has none: a *ghost collision*. Jolt, Bullet, PhysX, Rapier and three-avbd all cure it the same way: an edge counts only where the ground folds as a ridge does, by more than about 5°; on a seam that is flat, or the bottom of a valley, the contact takes the normal of the face. Godot's code has no such cure that we found.
- **No thickness.** A heightfield is a sheet, and a fast body can pass through it between two steps: to *tunnel*. PhysX says it: "the heightfield surface has no thickness so fast-moving objects may tunnel". three-avbd adds an option that only a grid of heights allows. There is one height at each place, so a thing lower than it is inside the ground for sure, and can be pushed back up by the triangle above it.

**Where the heights live.** A compute shader reads and writes its data in *storage buffers*, and the devices that allow least allow 8 for a shader: our limit. three-avbd puts the heights in a buffer it already had for other shapes, and gives the ground two shaders of its own to stay within 8. Ours are fuller: the shader that pushes particles of several sizes apart already uses 8 of 8. Textures are counted apart: 16 for a shader on our Mac. We tried in Chrome with no window: a compute shader reads a texture of one float a point with `textureLoad`, the `texelFetch` of GLSL, by column and row and with no filter, and gets the numbers back exact. Not tried: Safari, a phone.

**One thing found by the way.** The cut of a square must be the one the renderer draws, or a ball rests a little above or below what is seen. three.js's `PlaneGeometry` cuts from (x, z+1) to (x+1, z): Godot's way, not Jolt's or three-avbd's.

## What we take away

- A heightfield turns "which triangles are near?" into arithmetic: that is all its advantage over a mesh.
- The cost is in the body, not in the ground: a box against a triangle is the test we have for two boxes, once for each triangle under it.
- Seams between triangles need a rule of their own; every engine but one has it.
- A grid of heights knows what is under it: a thing below the ground can always be put back above.

## Open questions

- The cut of a square: as three.js draws it, or as the engines we read?
- A crate on a ground finer than the crate: how many triangles, and what cap?
- Is a texture of floats read by a compute shader on Safari and on a phone?
- How a renderer and the engine share one map of heights.

## Sources

- Jolt, [HeightFieldShape.h](https://github.com/jrouwe/JoltPhysics/blob/master/Jolt/Physics/Collision/Shape/HeightFieldShape.h); Godot, [godot_shape_3d.cpp](https://github.com/godotengine/godot/blob/master/modules/godot_physics_3d/godot_shape_3d.cpp); Bullet, [btHeightfieldTerrainShape.cpp](https://github.com/bulletphysics/bullet3/blob/master/src/BulletCollision/CollisionShapes/btHeightfieldTerrainShape.cpp).
- parry, [heightfield3.rs](https://github.com/dimforge/parry/blob/master/src/shape/heightfield3.rs); PhysX 5, [PxHeightFieldSample.h](https://github.com/NVIDIA-Omniverse/PhysX/blob/main/physx/include/geometry/PxHeightFieldSample.h), [convexHFMidphase.cu](https://github.com/NVIDIA-Omniverse/PhysX/blob/main/physx/source/gpunarrowphase/src/CUDA/convexHFMidphase.cu) and [Geometry](https://nvidia-omniverse.github.io/PhysX/physx/5.4.1/docs/Geometry.html).
- three-avbd, [WORLD_COLLIDERS_DESIGN.md](https://github.com/sbobyn/three-avbd/blob/main/docs/WORLD_COLLIDERS_DESIGN.md) and [wgsl-heightfield.ts](https://github.com/sbobyn/three-avbd/blob/main/src/avbd3d/gpu/wgsl-heightfield.ts).
- three.js, `PlaneGeometry.js`, r187.
- The engines' files were read by three agents of ours; we opened the copies they kept and checked the lines quoted here.

## Next step

Decided the same day by the user: a `Ground` with a grid of heights, cut as three.js cuts a plane ([decision 104](../decisions/104-a-ground-with-hills-as-a-grid-of-heights.md)), its heights in a texture ([105](../decisions/105-heights-in-a-texture.md)), every body in full against each triangle, seams that count only on ridges, and what is under pushed back up ([106](../decisions/106-how-things-meet-a-ground-with-hills.md)). Next: the texture on Safari and a phone, then the particles on a ground with hills.
