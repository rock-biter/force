# Collider shapes

*Theory · 6 min read · Updated December 7, 2026 · [Topic map](./README.md)*

**In short:** a rigid body collides with a simple shape of its own, not with the mesh that is drawn. Every 3D engine we read offers spheres, boxes and convex hulls, and all but one capsules; most add cylinders, groups of shapes, triangle meshes and terrains. Each new shape costs a way to find its contacts with every other one.

## The idea

A chair in a game is drawn with thousands of triangles, but it collides as a few boxes. The shape a body collides with, its *collider*, is chosen to be cheap to test, as a three.js `Box3` or `Sphere` is cheaper to test than the mesh it bounds. A ball collides as a sphere, a crate as a box, a character as a *capsule*: a cylinder with half a sphere at each end, the shape of a pill.

Shapes come in two families. A shape is *convex* when the straight line between any two of its points stays inside it: a sphere, a box, a capsule, a cylinder, a cone, and any *convex hull*, the shape a sheet of plastic would take if shrunk around a set of points. A shape that is not convex, a cup or a letter C, is *concave*. Engines test pairs of convex shapes; a concave one is broken into convex pieces, or into triangles.

## How it works

**Special pairs.** Some pairs have an exact answer in a few lines. Two spheres touch when their centers are closer than the sum of their radii, along the line between them. A sphere and a box: the point of the box nearest the sphere's center. A capsule is a segment with a radius, so two capsules are the two nearest points of two segments.

**Separating axes.** Two convex shapes with flat faces do not touch if some direction exists along which their shadows do not overlap. For two boxes there are 15 directions to try: the 3 face normals of each and the 9 cross products of their edges. If none separates them, the one with the least overlap gives the normal of the contact, and the face of one box is cut against the sides of the other, *clipping*, to get up to 8 points.

**GJK and EPA.** A shape can be described by one function only: give it a direction, and it returns its farthest point that way, its *support point*. GJK (Gilbert, Johnson, Keerthi) finds the distance between two convex shapes using nothing but their support points; when they overlap, EPA (the expanding polytope algorithm) finds how deep, and along which direction. Then the faces of the two shapes that face each other along that direction give the contact points. One piece of code serves every convex shape. Jolt does exactly this, in `ConvexShape.cpp`: GJK first, EPA only when GJK cannot tell the depth, then the "supporting face" of each shape.

**A rounded skin.** Jolt, Box2D and Rapier let a shape be a smaller shape grown by a radius: a box with rounded edges. Jolt does it to every convex shape, its *convex radius*: "A larger convex radius results in better performance but a less accurate simulation." The tests then run on the smaller, sharper shape, and the radius is added after.

**Concave shapes.** A *triangle mesh* is a list of triangles, with a tree that tells which are near a body. A *heightfield* is a grid of heights, cheaper than a mesh for terrain. A *compound* glues several convex shapes into one body, with one mass and one inertia. Engines advise against meshes on moving bodies: Rapier "discouraged", Jolt "fairly expensive", Babylon's Havok "a great choice for static bodies". PhysX 5.4 needs a *signed distance field*, a grid of how far each point is from the surface, for a dynamic triangle mesh.

## Choices and trade-offs

| | sphere | box | capsule | cylinder | cone | convex hull | compound | triangle mesh | heightfield |
|---|---|---|---|---|---|---|---|---|---|
| Rapier | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Jolt | ✓ | ✓ | ✓ tapered too | ✓ tapered too | | ✓ | ✓ | ✓ | ✓ static |
| PhysX 5.4 | ✓ | ✓ | ✓ | | | ✓ ≤ 255 vertices | not read | ✓ | ✓ |
| Bullet | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| cannon-es | ✓ | ✓ | | as a hull | | ✓ | ✓ | ✓ | ✓ |
| Havok (Babylon) | ✓ | ✓ | ✓ | ✓ | | ✓ | ✓ container | ✓ | ✓ |
| three-avbd | ✓ | ✓ | ✓ | | | ✓ ≤ 32 vertices | ✓ ≤ 16 parts | ✓ static or moved | ✓ |

Rapier, Jolt, PhysX, Bullet and cannon-es also have an infinite plane, and Box2D, in 2D, has circles, capsules, polygons of up to 8 sides, segments and chains. Three things stand out. Jolt warns that "cylinders are the least stable of all shapes"; cannon-es makes a cylinder as a hull of many flat sides. Cones are rare: Rapier and Bullet. And how contacts are found splits engines: special pairs and separating axes (Box2D, three-avbd, our boxes), or GJK and EPA for any convex pair (Jolt).

## On the GPU

Special pairs are short and branch little: every thread does about the same work. Separating axes over a hull cost one test for each face of the two shapes and each pair of their edges; three-avbd measured its edge tests at 70-75% of the time of hull collisions. GJK and EPA loop a number of times that changes from pair to pair, so threads of a group wait for the slowest. A hull or a mesh needs its vertices somewhere: three-avbd keeps them in one shared buffer. Its hulls keep at most 32 vertices, and its edge tests skip the pairs of edges that cannot touch, after Gregorius (GDC 2013). A hull body needs a ninth storage buffer, so on devices with 8 it collides as its box; a hull inside a compound goes by another path with fewer buffers and collides as a hull everywhere. Its meshes keep their triangles in a BVH, a tree of boxes inside boxes, built on the CPU and walked on the GPU, and a body tests at most 64 triangles of a mesh in a step. Capsules and hulls do not collide with each other there.

## In FORCE

Convex hulls are next, with a page of their own: [convex hull](./convex-hull.md), [decision 114](../decisions/114-how-a-hull-is-kept.md).

Today, boxes, balls and capsules ([decision 066](../decisions/066-a-body-says-its-shape.md), [decision 092](../decisions/092-a-capsule-as-three-js-draws-it.md)): two boxes by separating axes and clipping; a ball or a capsule as a *core*, a point or a segment, with a radius around it, so two of them by the nearest points of their cores, and one and a box by the point of the core deepest in the box, found by a search by the golden ratio; a capsule along a face or beside another capsule gets two contacts ([bodies.wgsl](../../src/shaders/bodies.wgsl), `roundPair`, `roundBox`; [chapter 132](../logbook/132-capsules.md)). A particle meets a body by its distance to a box, or to the core of a ball or a capsule ([meeting.wgsl](../../src/shaders/meeting.wgsl)). Every new shape needs its contacts with each shape there is: with 3 shapes, 6 pairs, a shape with itself included; with 5, 15. It also needs its distance to a particle, its mass and inertia, its reach in the grids, and a way to be drawn. The order is [decision 091](../decisions/091-the-order-of-new-shapes.md): capsules, convex hulls (cylinders and cones as hulls), compounds, then meshes and heightfields that do not move, each with all its pairs, by hand or by separating axes.

## Check yourself

1. Why can GJK serve every convex shape with one piece of code, when separating axes need the faces and edges of each?
2. A barrel rolls down a slope. Which shapes could stand for it, and what does each cost or risk?
3. Why do engines discourage triangle meshes on bodies that move?

## Sources

- [Rapier, colliders (JavaScript)](https://rapier.rs/docs/user_guides/javascript/colliders) and [Parry's shapes](https://docs.rs/parry3d/latest/parry3d/shape/index.html) and [queries](https://docs.rs/parry3d/latest/parry3d/query/index.html): the shapes, round shapes, the advice on meshes, the names of the contact functions.
- [Jolt Physics](https://jrouwe.github.io/JoltPhysics/index.html), the Shapes section, and [`ConvexShape.cpp`](https://github.com/jrouwe/JoltPhysics/blob/master/Jolt/Physics/Collision/Shape/ConvexShape.cpp): the shapes, the convex radius, GJK then EPA then supporting faces.
- [PhysX 5.4.1, geometry](https://nvidia-omniverse.github.io/PhysX/physx/5.4.1/docs/Geometry.html): the geometries, the 255-vertex limit, the distance field for dynamic meshes.
- [Bullet, `btBroadphaseProxy.h`](https://github.com/bulletphysics/bullet3/blob/master/src/BulletCollision/BroadphaseCollision/btBroadphaseProxy.h): the list of shape types.
- [cannon-es, `src/shapes`](https://github.com/pmndrs/cannon-es/tree/master/src/shapes): the shapes, the cylinder as a convex polyhedron.
- [Box2D v3, collision](https://box2d.org/documentation/md_collision.html): 2D shapes, rounded polygons.
- [Babylon.js, physics shapes](https://doc.babylonjs.com/features/featuresDeepDive/physics/shapes): Havok's shapes, and which to prefer.
- [three-avbd, `WORLD_COLLIDERS_DESIGN.md`](https://github.com/sbobyn/three-avbd/blob/main/docs/WORLD_COLLIDERS_DESIGN.md): the cost of hulls, the design of meshes, heightfields and compounds on the GPU.
- three-avbd's code at `615bfc6`: [`hull.ts`](https://github.com/sbobyn/three-avbd/blob/615bfc6/src/avbd3d/hull.ts) and [`wgsl-hull.ts`](https://github.com/sbobyn/three-avbd/blob/615bfc6/src/avbd3d/gpu/wgsl-hull.ts) for hulls, [`wgsl-geometry.ts`](https://github.com/sbobyn/three-avbd/blob/615bfc6/src/avbd3d/gpu/wgsl-geometry.ts) and [`static-mesh.ts`](https://github.com/sbobyn/three-avbd/blob/615bfc6/src/lib/static-mesh.ts) for meshes, and [`MESH_INGEST_DESIGN.md`](https://github.com/sbobyn/three-avbd/blob/615bfc6/docs/MESH_INGEST_DESIGN.md) for what it offers and what it refuses.
