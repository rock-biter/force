# 119 · Ropes and Cloths in Other Engines

*December 7, 2026 · 4 min read*

**In short:** Before deciding how a FORCE user will say a rope, a cloth or a net, we read how six engines and one web project say them. Five have two layers: a general list of points, links and triangles, and builders that fill it in for a grid, a rope or a mesh. And none of them asks the user to sort the springs into groups: Jolt and PhysX sort them themselves.

## The story

**Why now.** Twelve demos still run on the old page that many demos used to share: ropes, cloths and nets. In FORCE all three are particles joined by springs, a *spring* being a link that keeps two particles at a given distance. Some particles are *held*: they do not fall, like the top row of a curtain or the corners of a net. Today the page writes every spring by hand, and even sorts the springs into *groups*: sets in which no two springs share a particle, so that the GPU can move a whole group at once ([decision 037](../decisions/037-springs-one-by-one-in-groups.md)). That sorting is the engine's work, not the user's. We proposed three ways to say these things to the `World`, the object of our package that holds everything and moves it on: springs alone; ready shapes alone; or both, the way three.js has `BoxGeometry` fill in a `BufferGeometry` for you. The user chose both, and asked first to see what the others do. We read parts of their code and manuals: the sources at the end say which parts.

**Jolt.** A *soft body*, something that bends and stretches, such as a cloth or a jelly, is a list of *vertices*, each a position, a velocity and 1 / its mass, where 0 means it never moves; *faces*, three vertices each; and *edges*, the springs: two vertices, a length at rest and a *compliance*, how soft the spring is. One does not have to write the edges: `CreateConstraints` makes them from the faces, with the diagonal links across each square, which keep it from slanting, and the ones that resist folding, and *long range attachments*, our tethers: each particle may get no farther from the nearest held one than it was at the start. Then `Optimize` "will reorder constraints so they can be executed in parallel": Jolt makes the groups itself. A builder for a square cloth, with a function that gives 1 / mass for each point of the grid, is in the samples, not in the library. For ropes Jolt has *rods* (Cosserat rods), which also keep track of how a rope twists: we did not go further.

**PhysX.** Its cloth of particles takes four numbers per particle, a position and 1 / mass, as ours does; the springs, written by hand (two particles, a length, a stiffness, a damping); and triangles, which tell where the cloth's surface is, here so that the wind can push on it. A *preprocessor* then sorts the springs into groups. A *cooker* can make springs and triangles from a mesh. All of it is deprecated: PhysX now points to *deformable surfaces*, simulated with the finite element method, a way to work out how a material stretches by cutting it into small triangles. Its overview of version 5.6.1 says they are "under active development and will be introduced in an upcoming release".

**Bullet**, and three.js with it. Bullet has builders: `CreateRope(from, to, segments, fixeds)`, `CreatePatch(four corners, columns, rows, fixeds, diagonals)` for a rectangle of cloth, with or without the diagonal links, and `CreateFromTriMesh(vertices, triangles)`. They add the links one at a time with `appendLink`, a method of the soft body: the general layer is under them. `fixeds` is a set of switches: for a rope, 1 holds the first point and 2 the last; for a patch, one switch per corner. A held point gets `setMass(i, 0)`, and Bullet turns that mass of 0 into 1 / mass of 0, the same as the others. Bullet can also tie a point to a *rigid body*, a solid that does not bend, `appendAnchor`, and the two examples of three.js that use ammo.js, Bullet compiled for the browser, hang their cloth and their rope from a moving arm in that way, with no point held. The cloth example makes a `PlaneGeometry` with as many segments as the patch, and at every frame copies the position of point *i* into vertex *i*: it works because the two lists have the same order.

**Godot.** `SoftBody3D` is a `MeshInstance3D`: the mesh you draw is the soft body. It has one stiffness from 0 to 1, and a *precision*, a number that the page says gives a better result and costs time. A vertex is held with `set_point_pinned(index, pinned, attachment_path)`, which can tie it to a node that moves. For soft bodies the page advises Jolt, which Godot can use in place of its own physics, and which is the default for projects made with Godot 4.6 or later. We found no rope.

**Unity.** The `Cloth` component works only on a skinned mesh, one that bones animate, and is "specifically designed for character clothing". Each vertex gets a *max distance*, painted in the editor: how far it may go from where the animation puts it, so 0 glues it. It meets only spheres and capsules, and only one way: the cloth "doesn't apply forces back". A switch adds tethers. No rope.

**MuJoCo**, a simulator for robotics. Its `flexcomp` "is not a model element, but rather a macro which expands into multiple model elements": its *grid* type makes a chain of points in one dimension, a rope, or a sheet in two, cut into triangles for you; *mesh* reads a file; *direct* takes the points and the triangles as they are written. A point is held by its number, by a range of numbers, or by its place in the grid. In MuJoCo every thing that moves is a *body*, and a flexcomp is written inside one: a held point belongs to that body, and moves with it.

**three-avbd**, one developer's engine for WebGPU and three.js, which we follow; AVBD, Augmented Vertex Block Descent, is the method it solves with. It has the general calls `addParticles` and `addDistanceConstraints`, a *constraint* being a rule the solver keeps, here our spring, plus calls for bending and for wind on triangles. Its `addCloth` takes a three.js `BufferGeometry` and is built "through the public World API only". It joins vertices that sit in the same place, keeps which drawn vertex is which particle, holds vertices by their number, and reads stiffness, holding and mass painted on the vertices; tethers have a file of their own. Its rope field, a page of many ropes hanging side by side, added on December 6, has no rope builder: a whole field is "one addParticles and one addDistanceConstraints call".

**What it tells us.**

- Two layers, general and builders, in Jolt, PhysX, Bullet, MuJoCo and three-avbd. Godot and Unity have only "a mesh is the cloth". The road the user chose is the usual one.
- The groups: Jolt and PhysX make them, and no page we read asks the user for them.
- A held point is 1 / mass of 0 in the three general layers we read, Jolt's, PhysX's and Bullet's; Unity glues it with a max distance of 0. Bullet, Godot, MuJoCo and three-avbd can also tie it to a body that moves. FORCE cannot yet.
- Where an engine has a surface, it is made of triangles. Columns and rows appear only inside the builders. Our cloth's surface, which pushes a particle lying on it straight out of the cloth, as a smooth sheet would and not as a tray of balls, knows only columns and rows ([decision 047](../decisions/047-pushed-by-the-surface.md)): where our general description differs most from theirs.
- Tethers are built from the held points by the engine in Jolt and as a switch in Unity, and three-avbd builds them for its cloths.
- A rope builder exists in Bullet and in MuJoCo (a grid of one dimension); three-avbd does without.

## What we take away

- A builder is an aid, not a second engine: Jolt's, MuJoCo's and three-avbd's all write into the same general description.
- What the GPU needs and the user does not care about, such as the groups, is the engine's to make.
- How a point is held comes in two kinds: still, or tied to something that moves.
- A list that a drawn mesh and the simulation share must keep its order, or one maps the other by hand.

## Open questions

- A cloth made from a 3D model, such as the T-shirt of our demos, would need a surface made of triangles.
- A particle tied to a moving body: not in FORCE.
- FORCE uses no three.js where it simulates ([decision 072](../decisions/072-no-three-js-where-we-simulate.md)). A builder from a mesh would take arrays of positions and indices, the ones a `BufferGeometry` holds.

## Sources

- Jolt: [SoftBodySharedSettings.h](https://github.com/jrouwe/JoltPhysics/blob/master/Jolt/Physics/SoftBody/SoftBodySharedSettings.h) (the declarations) and [SoftBodyCreator.cpp](https://github.com/jrouwe/JoltPhysics/blob/master/Samples/Utils/SoftBodyCreator.cpp) (all of it).
- PhysX 5.6.1: [particle system](https://nvidia-omniverse.github.io/PhysX/physx/5.6.1/docs/ParticleSystem.html) (the cloth and the cooking), [deformable bodies](https://nvidia-omniverse.github.io/PhysX/physx/5.6.1/docs/DeformableBodyOverview.html); the [SnippetPBDCloth](https://github.com/NVIDIA-Omniverse/PhysX/blob/106.0-physx-5.4.1/physx/snippets/snippetpbdcloth/SnippetPBDCloth.cpp) of 5.4.1.
- Bullet: [btSoftBodyHelpers.h](https://github.com/bulletphysics/bullet3/blob/master/src/BulletSoftBody/btSoftBodyHelpers.h) and its [.cpp](https://github.com/bulletphysics/bullet3/blob/master/src/BulletSoftBody/btSoftBodyHelpers.cpp) (the rope and the patch); three.js, [physics_ammo_cloth](https://github.com/mrdoob/three.js/blob/dev/examples/physics_ammo_cloth.html) and [physics_ammo_rope](https://github.com/mrdoob/three.js/blob/dev/examples/physics_ammo_rope.html).
- Godot: [SoftBody3D](https://docs.godotengine.org/en/stable/classes/class_softbody3d.html).
- Unity: [Cloth](https://docs.unity3d.com/Manual/class-Cloth.html) and [ClothSkinningCoefficient](https://docs.unity3d.com/ScriptReference/ClothSkinningCoefficient.html).
- MuJoCo: [flexcomp](https://mujoco.readthedocs.io/en/latest/XMLreference.html#body-flexcomp) (the types and the pins).
- three-avbd at 615bfc6: [CLOTH_DESIGN.md](https://github.com/sbobyn/three-avbd/blob/main/docs/CLOTH_DESIGN.md) (its API), [cloth.ts](https://github.com/sbobyn/three-avbd/blob/main/src/lib/cloth.ts) and [rope-field-scene.ts](https://github.com/sbobyn/three-avbd/blob/main/examples/rope-field-scene.ts) (their opening lines).

## Next step

The decision: how a rope, a cloth and a net are said to the world, with what we found here.
