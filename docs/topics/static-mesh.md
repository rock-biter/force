# A mesh that does not move

*Theory · 9 min read · Updated December 18, 2026 · [Topic map](./README.md)*

**In short:** a level made of triangles is the one shape with no inside: things collide with a surface, a triangle at a time. Every engine we read solves the same three problems, finding the few triangles near a body, the false bumps on the seams between triangles, and things that pass through a surface with no thickness. This page says how they do it, and ends with a hypothesis for FORCE, not built and not measured.

## The idea

A box has an inside: a point is in it or out of it, and the way out is known. A room modelled in Blender is only its walls, thousands of triangles with nothing behind them. So a body does not collide with "the mesh": it collides with the two or three triangles under it, each as a small flat shape of its own, and the engine's work is to make those triangles behave as one surface.

FORCE already does this once. Its [ground with hills](../decisions/104-a-ground-with-hills-as-a-grid-of-heights.md) is a mesh of triangles on a grid: a sphere is tried against the triangles of the squares under it, by the nearest point of each. A mesh of any triangles differs mainly in two things: there is no grid that says which triangles are under a point, and a mesh has overhangs, caves and walls, so "under the ground" means nothing.

## The three problems

**1. Which triangles?** A level has 100 000 triangles and a ball touches three. Engines build, once, a structure that answers "which triangles are near this box?".

**2. The seams.** A ball rolling on a flat floor of two triangles sinks a little into it, as everything does in an engine. Seen alone, the second triangle has an edge, and the shortest way out of an edge is sideways: the ball is pushed back and trips on a seam that is not there. Erin Catto, of Box2D, calls it a *ghost collision*: "The shortest path to resolve collision with edge2 is to push the box to the left instead of up. This blocks the motion." It happens because each triangle is tested "in isolation". FORCE met it on the hills ([decision 106](../decisions/106-how-things-meet-a-ground-with-hills.md)).

**3. No thickness.** A triangle is infinitely thin and has two sides. A fast thing can be on one side at a step and on the other at the next, and then the nearest way out is the wrong one.

## How engines find the triangles

| | The structure | Built | Read by |
| --- | --- | --- | --- |
| Jolt | a tree of boxes with 4 children a node, bounds as half floats, up to 8 triangles a leaf | when the shape is made | CPU |
| PhysX 5 | a tree with 4 children, quantized, 4 triangles a leaf (`BVH34`); on the GPU one with 32 children | "cooking" | CPU, GPU |
| Bullet | a tree with 2 children, 16 bytes a node; its OpenCL version walks it with no stack, each node saying where to jump if missed | once; can be refitted | CPU, GPU |
| Rapier (Parry) | a tree with 2 children | once | CPU |
| three-avbd | a tree with 2 children, 4 triangles a leaf, built on the CPU and walked in WGSL with a stack of 32 | once | GPU |
| Warp, Newton | a tree, walked with a stack of 32 | CPU or GPU | GPU |
| three-mesh-bvh | a tree in storage buffers, 64 bytes a node, a stack of 60 in WGSL | CPU | GPU |

The tree is a *bounding volume hierarchy*, BVH: a box around everything, cut in two or four smaller boxes, and so on down to a few triangles. All of them use one. A grid of cells, each with the list of its triangles, is used by none we found for a mesh: a grid wants things of about one size, and a level has a floor of two huge triangles next to a statue of ten thousand small ones, what Karras calls the "teapot in a stadium". Grids are what they use for a terrain of heights, as FORCE does.

A third way gives up the triangles. A *signed distance field*, SDF, is a 3D texture that holds, for each small cube of space, how far the surface is and on which side: one read gives the distance, and how it changes gives the normal. FleX keeps them "as volume textures on the GPU" with a lookup of fixed cost. But the surface is sampled again, and detail is lost: three-avbd, which has both, writes that with cells of 39 cm "a wall thinner than about a cell can vanish", and an SDF needs a closed solid, which a room is not. PhysX and Newton use SDFs for what a tree does badly: meshes that move.

## How engines cure the seams

All the cures say the same thing: on a seam where the surface does not fold, the normal is the face's.

- **Marked edges.** When the mesh is made, each edge is marked *active* if it is a border, or a ridge where two faces fold by more than an angle. Jolt: "An active edge is an edge that either has no neighbouring edge or if the angle between the two connecting faces is too large", with `cos(5 degrees)` as the default. A contact on an edge that is not active takes the normal of the face. PhysX keeps the same bits, one byte a triangle; three-avbd copied Jolt's, 5° too. A valley is never active: nothing reaches the edge at its bottom without touching a face first.
- **Faces first.** Terdiman's way, used by PhysX and by Jolt as an option: contacts on faces are taken first, and each takes away the edges and corners of its triangle; a contact on an edge or a corner already taken away is dropped. It needs nothing made beforehand.
- **A cone of normals.** Rapier keeps for each edge the average of its two faces' normals, and bends any contact normal back into the cone between that and the face. Bullet clamps into the wedge of the two faces.

FORCE's hills use the first: "an edge counts only on a ridge", the fold found from the heights around, and the angle is 5°, the same number.

## How engines deal with no thickness

- **One side.** Jolt: "For simulation, the triangles are considered to be single sided". PhysX, Box2D's chains, FleX and Newton too. A triangle then pushes only out of its front, and something a little behind it is pushed forward, not through.
- **A margin.** Contacts are made before touching, within a distance that grows with speed: Jolt's speculative distance, PhysX's contact offset, three-avbd's contacts in advance, and FORCE's own `reach`, the distance within which a body makes a contact before it touches.
- **A speed limit, or a ray.** For particles FleX tests the segment each particle travels in the step, and has a `maxSpeed`. FORCE already keeps a particle under one radius a substep ([chapter 033](../logbook/033-the-speed-limit.md)).

And one rule everywhere: a mesh does not move, and the triangles of two meshes never meet. Jolt ignores the pair, Unity says "no collision occurs"; PhysX lets a mesh move only with a distance field of its own.

## One body against one triangle

- **A sphere, a particle:** the nearest point of the triangle, and which part of it that is, the face, an edge or a corner (Ericson's test, in Jolt and Warp by name). FORCE has it: `nearestOn` and `touchTriangle`.
- **A capsule:** its segment against the face and the edges, one or two points.
- **A box, a hull:** Jolt runs its one test for any convex pair, then cuts the face of the body against the triangle. PhysX and three-avbd use separating axes and clipping, as FORCE does between hulls.
- **Then fewer contacts.** A body on ten triangles of a floor does not need ten sets of contacts. PhysX joins those whose normals are within 5°, Jolt merges "manifolds with similar normals", three-avbd keeps 4 sets a pair by normal within 5°. FORCE's hills keep 4 slopes by normal, within 5°.

## A hypothesis for FORCE

Not built, not measured: a proposal, with what would prove it wrong. Of the names in code below, `groundTouches`, `touchTriangle`, `nearestOn`, `reach` and the rule of 2 mm exist today, for the hills; `Mesh` and `meshTouches` do not.

**What a mesh is, to the engine.** One more thing that does not move, next to the walls and the ground: `new Mesh({ positions, indices, material })`, given to the world before `init`. It is prepared once on the CPU, as a hull is: vertices that coincide are joined, each triangle gets its normal and three bits, one for each of its edges, set where the edge is a border or a ridge of more than 5°. Triangles have one side, the front where their corners turn counterclockwise, as three.js draws them. Several meshes become one list of triangles.

**Where it is kept.** In textures, as the hulls and the heights are, since textures do not count among the 8 storage buffers and the passes that would read a mesh already read 7 or 8: three texels a triangle, 48 bytes, 4.8 MB for 100 000. The grid is on top of that: for a level of 100 × 30 × 100 m in cells of 1 m, 300 000 cells of 8 bytes, 2.4 MB, and the lists, whose length is not known before a real level is tried.

**How triangles are found: a grid of lists, and why not a tree.** This is the part that leaves the road of the other engines. The user chose otherwise the same day, December 18, 2026: start with the tree, as every engine does, and compare a grid with it later. What follows is the case for the grid, kept for that comparison.

- In FORCE a particle asks about the ground in every round of pushes, several times a substep, with no memory between rounds. On the hills that is one place of a grid and at most 18 triangles. At most 18 triangles, since a particle is tried against 3 squares each way and a square is two. A tree would ask each of 100 000 particles for a walk of some tens of nodes, our guess for a tree 17 levels deep, each a different length, every round; and threads of a group wait for the longest ([chapter 160](../logbook/160-hull-against-hull.md)).
- FORCE already has a grid "where particles find bodies" ([decision 090](../decisions/090-the-grid-where-particles-find-bodies.md)), made again every step. A mesh's grid is the same thing made once: space cut in cells, each with the list of the triangles within a particle's reach of it. A particle reads one cell, if the lists are made for the largest radius a particle has.
- The teapot in a stadium is paid in memory and at the start, not at each step: a huge triangle is in the lists of many cells, and which cells a triangle really crosses is worked out on the CPU, once. What a grid cannot do is a cell with hundreds of triangles: there the list is cut, and the world says so at `init`, with the side of cell that would fit.
- A body asks for the cells its box reaches, 27 while it is no wider than two cells, as it does for its neighbours, and how many for a larger one is not worked out; once a step, and not at all if it moved less than 2 mm, as for the hills.

**How things touch it.** By what the hills already have.

- A particle, and so a rope, a cloth and a soft body: `meshTouches(p, radius)`, with the contract of `groundTouches`: at most four touches, a normal and an overlap each. It would go where `groundTouches` goes, in every pass, so nothing else should change. The fold comes from the bits of the triangle, not from the heights around.
- A ball and a capsule: their core points as spheres. A box, a hull, a body of several parts: 8 of their points, chosen as on the hills, as spheres of no radius. All kept as slopes, up to 4 by normal within 5°, in the places a body has for the ground, with keys from the body's point so that forces last from step to step.
- Then the edges of the mesh against the faces of a body: the corner of a step under the flat face of a box is touched by no point of the box. The hills do this for boxes only. On a mesh we expect it to be common, a step, a table, a kerb, so it is a step of its own, for boxes and hulls; until then a crate can hang on the corner of a step.

**What stops things passing through.** One side, a thickness behind each triangle of one radius for a particle, and the speed limit FORCE already has: a particle that moves less than a radius a substep should not cross it. For bodies, `reach`, which grows with speed.

**Two faults we already see.** A list that is cut is a hole in the level: the grid must never cut in silence, and may need a second, finer grid where triangles crowd. And a thickness of one radius behind a triangle reaches through a wall thinner than that: something on the other side of a thin wall would be pulled through. Thin walls with things on both sides need two sides, and a thickness of half the wall at most.

**Not chosen, and when to think again.**

- **A tree.** Every engine's choice, and three-avbd shows it runs in WGSL. If levels with very uneven triangles make the lists too long, or a grid takes too much memory, the tree comes back, for bodies first: a body asks once a step.
- **A distance field.** One read a particle, the cheapest of all; but walls thinner than a cell vanish, and a room is not a closed solid. For a million particles on a terrain of rock it would be the one to try.
- **Fixed bodies as pieces of a level.** Not enough: a body finds neighbours only 6.6 m around its center, and takes places in their lists.
- **One test for any convex shape against a triangle** (GJK, as Jolt): a loop of a different length for each pair ([decision 091](../decisions/091-the-order-of-new-shapes.md)).

**What would prove it wrong, in the order to try.**

1. A page with 100 000 particles on a mesh of 100 000 triangles, the grid against a tree, on the Mac and on the phone: if the tree is as fast, take the tree, which has no cell to choose. Done on the Mac ([chapter 184](../logbook/184-the-grid-against-the-tree.md)): the tree was as fast on two levels of three and faster on the third, and it stays ([decision 126](../decisions/126-the-tree-stays-and-no-grid.md)).
2. A level from a real game, with triangles of every size: the longest list, and the memory.
3. A box sliding on a floor of many triangles, against the same box on a wall: any difference is a ghost.

## Check yourself

- Why does a ball trip on a flat floor of two triangles, and what does a marked edge change?
- Why is a triangle given one side?
- What does a distance field lose that a list of triangles keeps?

## Sources

- Jolt Physics: [`ActiveEdges.h`](https://github.com/jrouwe/JoltPhysics/blob/master/Jolt/Physics/Collision/ActiveEdges.h), [`MeshShape.h`](https://github.com/jrouwe/JoltPhysics/blob/master/Jolt/Physics/Collision/Shape/MeshShape.h), `CollideConvexVsTriangles.cpp`, `InternalEdgeRemovingCollector.h` and `Docs/Architecture.md`: the tree, one side, active edges at 5°, faces first.
- Erin Catto, [Ghost Collisions](https://box2d.org/posts/2020/06/ghost-collisions/) (2020): why a seam trips a box, and the cure in 2D.
- Pierre Terdiman, [Contact generation for meshes](https://www.codercorner.com/MeshContacts.pdf), v1.2: faces first, then edges, with nothing made beforehand.
- PhysX 5: [geometry](https://nvidia-omniverse.github.io/PhysX/physx/5.6.1/docs/Geometry.html) and `GuPCMContactConvexCommon.cpp`, `PxBVH34MidphaseDesc.h`: cooking, edge bits, patches joined at 5°, an SDF for a mesh that moves.
- Bullet: `btBvhTriangleMeshShape.h`, `btQuantizedBvh.h`, `btInternalEdgeUtility.h`, and the OpenCL `bvhTraversal.cl` of Bullet 3: 16 bytes a node, the walk with no stack.
- Parry: [`trimesh.rs`](https://github.com/dimforge/parry/blob/master/src/shape/trimesh.rs) and Rapier's guide on colliders: the flags, the cone of normals.
- three-avbd at `40e4db8`: [`WORLD_COLLIDERS_DESIGN.md`](https://github.com/sbobyn/three-avbd/blob/40e4db8/docs/WORLD_COLLIDERS_DESIGN.md), `wgsl-mesh.ts`, `wgsl-geometry.ts`: meshes on the GPU in WGSL, 64 triangles a pair, 4 sets by normal, and its verdict on distance fields.
- Macklin and others, [Local Optimization for Robust Signed Distance Field Collision](https://mmacklin.com/sdfcontact.pdf) (2020): what sampling a distance field at points misses, edges against edges.
- NVIDIA FleX, its manual and `NvFlex.h`: particles against triangles by the segment they travel, one side, `maxSpeed`; distance fields as volume textures.
- NVIDIA Warp (`bvh.h`, `mesh.h`) and Newton (`collisions.rst`): a tree walked on the GPU with a stack of 32; particles and shapes against a mesh.
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh), its `src/webgpu`: a tree read in WGSL, and a distance field made from it.
- Tero Karras, Maximizing Parallelism in the Construction of BVHs, Octrees, and k-d Trees (2012), and his two posts on trees on the GPU: grids and things of uneven size.

All were opened on December 18, 2026, by agents and checked in part: see [chapter 176](../logbook/176-a-surface-with-no-inside.md) for what was not verified.
