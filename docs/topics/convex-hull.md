# Convex hull

*Theory · 5 min read · Updated December 17, 2026 · [Topic map](./README.md)*

**In short:** the shape a film takes when stretched around a set of points. One shape for everything convex that is not a box, a ball or a capsule; two of them are tested along a list of directions, which also gives where to push them apart and by how much.

## The idea

Drive nails into a board and pass a rubber band around them: it touches the outer nails, and those inside do not count. In 3D it is a balloon let down around the points. A shape is *convex* when the segment between any two of its points stays inside it; a cup or a letter C is not. In three.js, `ConvexGeometry` (an addon) takes an array of `Vector3` and gives this shape. Given the 10 corners of a five-pointed star, the hull is a pentagon: the 5 corners that point inward are inside it.

## How it works

**Three lists.** A hull is its *vertices*, its *faces*, each a plane with a normal that looks out, as three.js's `Plane`, and its *edges*, where two faces meet. `ConvexGeometry` gives triangles, for drawing; physics wants whole faces, so triangles on one plane are merged: the lid of a box is one square. A coin with five sides has 10 vertices, 7 faces and 15 edges.

**Whether two touch.** If a sheet of paper fits between two convex shapes, they do not touch. Light them from the side and look at their two shadows on a wall: one direction in which the shadows are apart is enough to say they are apart. To say they touch, the shadows must overlap in every direction tried. A shadow is a `dot`: each vertex onto the direction, the least and the most kept. The direction is a *separating axis*, the test the *separating axis test*, SAT.

**Which directions.** In 2D, the normals of the sides of the two polygons: 10 for two pentagons. In 3D, three groups: the normals of the faces of A, those of B, and one `cross` for each pair of an edge of A and an edge of B, because two shapes can meet edge against edge, as two pencils held crossed, and the sheet between them is parallel to both. Parallel faces and parallel edges give one direction: a box has 3 and 3, so two boxes are tried along 3 + 3 + 3 × 3 = 15. Two coins with five sides: 6 + 6 + 36 = 48.

**Which way to push, and how far.** Along each direction, how far must one shape slide for the shadows to part? It is the smaller of two slides, out one side or out the other. The direction in which that is least is the *normal* of the contact, and the slide is its *depth*. A coin sunk 1 mm into a table: 1 mm up, against centimeters sideways. Not the length the shadows share: a coin on its rim has a shadow 1.5 mm wide, all within the table's, yet to part them sideways it must slide to the table's edge.

**Where.** A table on one leg falls, on four it stands: a contact needs its points. Take the face of each shape that looks most along the normal, and trim one with scissors along the outline of the other: the corners left are the points, the *manifold*. The trimming is *clipping*, as `clippingPlanes` on a three.js material. A coin lying over a table's edge with 2 of its 5 corners out keeps 3 corners and gains 2 where the edge cuts it: 5 points.

## Choices and trade-offs

- **The least slide is the nearest way out, not the way in.** A coin 1.5 mm thick, lying flat, that in one step sinks until its upper face is 19 mm under the top of a table top 20 mm thick: its lower face is 20.5 mm under the top, so it is 20.5 mm from coming out above and 1 mm from coming out below. It is pushed through. This is *tunnelling*, and it is true of every test that looks only at where shapes are now.
- **Edges are where the cost is.** Faces grow as a sum, pairs of edges as a product. A cylinder of 16 sides has 32 vertices, 18 faces and 48 edges: two of them make 18 + 18 + 48 × 48 = 2340 directions, or 99 with parallel ones counted once. three-avbd, a physics engine on WebGPU, measured its edge tests at 70 to 75% of the time of hull collisions.
- **Skipping pairs of edges.** Each face is a point on a ball, where its normal points, and an edge the arc between its two faces: two edges can be what touches only if the arc of one crosses that of the other turned about (a talk by Dirk Gregorius at the Game Developers Conference of 2013; three-avbd does it, and so do we). The talk itself we have not opened.
- **A cap on size,** in other physics engines. Box2D, in 2D, 8 vertices; three-avbd 32; PhysX 64 on the GPU and 255 off it; Jolt 256.
- **GJK and EPA,** two algorithms named after their authors that together are the other way to test two convex shapes ([collider shapes](./collider-shape.md)), loop a different number of times for each pair: not chosen for the GPU ([decision 091](../decisions/091-the-order-of-new-shapes.md)).

## On the GPU

A compute shader runs one thread for each body, in groups, and the threads of a group wait for the slowest, as the pixels of a fragment shader do: a pair of intricate hulls slows the boxes beside it. The lists need a place: one more *storage buffer*, an array a shader reads on the GPU, where a shader may count on 8, or a texture, which is not one of them. three-avbd binds its hulls as a ninth buffer, and where a device gives 8 its hulls collide as boxes.

## In FORCE

Built: the shape on the CPU, [hull.ts](../../src/hull.ts) ([chapter 158](../logbook/158-a-hull-from-points.md), [decision 115](../decisions/115-a-hull-from-points.md)); a hull against walls ([chapter 159](../logbook/159-a-hull-on-the-floor.md)) and against a hull or a box, [bodies-hulls.wgsl](../../src/shaders/bodies-hulls.wgsl) ([chapter 160](../logbook/160-hull-against-hull.md), [decision 116](../decisions/116-how-a-hull-meets-things.md)). Against balls and capsules, particles and a ground with hills: [chapter 161](../logbook/161-a-hull-against-the-rest.md), [decision 117](../decisions/117-a-hull-against-the-rest.md). As decided ([decision 114](../decisions/114-how-a-hull-is-kept.md)): a hull is made once and shared by bodies, kept on the GPU in a texture; 32 vertices at most, so 60 faces and 90 edges at most; its pairs in the pass that finds the contacts of boxes, compiled only in a world that has a hull. Two boxes already go by separating axes and clipping ([bodies.wgsl](../../src/shaders/bodies.wgsl), `meet`, `trim`).

## Check yourself

1. Two shapes whose shadows overlap along one direction: do they touch? How many directions for two boxes, and why not 6 + 6 + 144?
2. A coin half over the edge of a table: how are its points of contact found, and how many are they?
3. When does the rule of the least slide push a body out the wrong side?

## Sources

- [three-avbd](https://github.com/sbobyn/three-avbd/tree/40e4db8) at `40e4db8`: `src/avbd3d/hull.ts`, `src/avbd3d/gpu/wgsl-hull.ts`, `docs/FINDINGS.md`. Read for us by an agent, in the code.
- Caps: [Jolt, `ConvexHullShape.h`](https://github.com/jrouwe/JoltPhysics/blob/master/Jolt/Physics/Collision/Shape/ConvexHullShape.h), [PhysX, `PxConvexMeshDesc.h`](https://github.com/NVIDIA-Omniverse/PhysX/blob/main/physx/include/cooking/PxConvexMeshDesc.h), [Box2D, `base.h`](https://github.com/erincatto/box2d/blob/main/include/box2d/base.h), opened by the same agent.
- [The story of this study](../logbook/156-a-film-around-points.md), and [collider shapes](./collider-shape.md) for the other shapes.
