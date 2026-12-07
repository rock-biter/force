# 131 · The Shapes of Other Engines

*December 7, 2026 · 5 min read*

**In short:** Before giving FORCE more rigid shapes than boxes and balls, we read which shapes eight physics engines offer and how they find where two shapes touch: a few lines for each pair of shapes, or one method for any two. Spheres, boxes, capsules and convex hulls are nearly everywhere; cylinders are less stable, and meshes are kept for what does not move.

## The story

**The question.** The user wants *rigid bodies*, bodies that never bend, of more shapes: cylinders, capsules, meshes, and any other useful one. Which shapes do other engines offer, how do they find the contacts between them, and which are worth it for FORCE?

**What we read.** The documentation of Rapier and of Parry, its geometry library; of Jolt, with its source file for contacts between convex shapes; of PhysX 5.4; of Box2D v3; of Babylon.js with Havok. The source of Bullet and cannon-es, for their lists of shapes. And the design notes of three-avbd, the engine on WebGPU we follow, with the same solver as ours, for the cost of shapes on a GPU. The whole comparison is a theory page: [collider shapes](../topics/collider-shape.md).

**What every engine has.** A *collider* is the simple shape a body collides with, not the mesh that is drawn, as a three.js `Box3` stands for a model when testing. Of the seven in 3D, all have spheres and boxes. The *capsule*, a cylinder with half a sphere at each end, is in all but cannon-es: the shape of a character, round and smooth to slide. A *convex hull* is in all seven. It is the shape a sheet of plastic takes when shrunk around a set of points; *convex* means that the line between any two of its points stays inside. Babylon's page calls the hull the best trade between speed and a close fit. Box2D, in 2D, has circles, capsules and polygons.

**What is rarer, and why.** Cylinders are in Rapier, Jolt, Bullet and Havok, but Jolt warns: "cylinders are the least stable of all shapes, so use another shape if possible". cannon-es makes its cylinder as a hull of many flat sides. Cones are in Rapier and Bullet only. Shapes that are not convex, *concave*, such as a cup or a letter C, come two ways:
- as *triangle meshes*, which Rapier, Jolt and Havok advise for bodies that do not move; PhysX lets a moving body have one only together with a *signed distance field*, a grid of how far each point is from the surface;
- as *compounds*, several convex shapes glued into one body with one mass, which is what Rapier advises for a concave body that moves.

*Heightfields*, grids of heights, are the cheap way to a terrain.

**Two ways to find contacts.** Some engines write each pair of shapes by hand: two spheres by their centers, a sphere and a box by the point of the box nearest the center. For shapes with flat faces they test *separating axes*: if the shadows of two shapes do not overlap along some direction, they do not touch. FORCE's boxes work this way today. Jolt instead describes every convex shape by one function, its farthest point in a given direction, and runs the same two algorithms on any pair:
- GJK, after its authors Gilbert, Johnson and Keerthi, for the distance between two shapes;
- EPA, the expanding polytope algorithm, for how deep they overlap.

It then finds the contact points on the two faces that meet. We read this in its source, `ConvexShape.cpp`. Jolt, Box2D and Rapier also round shapes, a smaller shape grown by a radius: in Jolt's words, "better performance but a less accurate simulation".

**On a GPU.** Pairs written by hand are short and alike, which suits thousands of *threads*, the copies of a shader that run at once. Separating axes over a hull cost one test for each face of the two shapes and each pair of their edges: three-avbd measured the edges at 70-75% of the time of its hull collisions. GJK and EPA loop a different number of times for each pair, and threads wait for the slowest. A hull or a mesh also needs its points in a *buffer*, a block of GPU memory, and WebGPU promises a shader only 8 *storage* buffers, the kind it can also write to: FORCE keeps under that limit.

**three-avbd, in its code.** The user then asked how three-avbd does it, and we read its code at commit `615bfc6`:
- Its shapes are boxes, spheres, capsules and convex hulls, compounds of up to 16 of these, and triangle meshes and heightfields. No cylinders, no cones.
- A hull is built once, on the CPU, from a set of points, and keeps at most 32 corners: a bigger one becomes the hull of 32 of its points, spread out. Its contacts are found by separating axes, one thread a pair, testing only the pairs of edges that can really touch, after a talk by Dirk Gregorius at GDC 2013, the game developers' conference, which we did not open.
- A body that is a hull needs a ninth storage buffer, so on a device that gives a shader only 8 it collides as the box around it. A hull inside a compound goes by another path, with fewer buffers, and collides as a hull on every device.
- The contact between a capsule and a hull is not written: a world that holds hulls refuses capsules, and the reverse.
- A mesh never falls or tumbles: it stays put, or goes only where the program moves it. Its triangles sit in a tree of boxes inside boxes, a *bounding volume hierarchy* (BVH), built on the CPU and walked on the GPU; a body tests at most 64 triangles of it at each step of the simulation. A concave body that moves is a compound, or, as a setting of the whole world, a signed distance field.
- From a drawn mesh, one function fits a collider, a box, a sphere, a capsule or a hull, and reports how far its surface strays from the mesh. Splitting a mesh into convex pieces automatically is proposed, not built.

**What a new shape costs FORCE.** For each one:
- its contacts with every shape there is: with 3 shapes, 6 pairs, a shape with itself included; with 5, 15;
- its distance to a particle, since particles collide with bodies too;
- its mass and how hard it is to turn;
- how far it reaches in the grids that tell which bodies are near;
- how it is drawn.

## What we take away

- Spheres, boxes and capsules are the shapes every engine starts from; the convex hull covers most of the rest.
- A cylinder can be a hull of many sides, as in cannon-es, before it is a shape of its own.
- Meshes are advised for what does not move; a body that moves and is not convex is best a group of convex pieces.
- three-avbd, the engine closest to ours, has no cylinders, keeps hulls to 32 corners, and never lets a mesh fall.
- Each shape added must meet every other: one general method is worth weighing against writing every pair.

## Sources

The eight engines above, listed with what each gave on the theory page [collider shapes](../topics/collider-shape.md#sources).

## Next step

Decided after this chapter ([decision 091](../decisions/091-the-order-of-new-shapes.md)): capsules, convex hulls, compounds, then meshes that do not move. Next, studying convex hulls together.
