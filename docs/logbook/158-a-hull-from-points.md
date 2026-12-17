# 158 · A Hull From Points

*December 17, 2026 · 4 min read*

**In short:** The first piece of convex hulls: a class `Hull` that takes points and works out, on the CPU, the film around them, its flat faces and its edges, its volume, where its center of mass is and which way its axes lie. No GPU yet. It was checked on shapes whose numbers can be worked out by hand, and on the geometries of three.js.

## The story

**Three pieces.** A *convex hull* is the shape a film takes when stretched around a set of points; it will be the fourth shape of our rigid bodies, after boxes, balls and capsules ([chapter 156](./156-a-film-around-points.md)). Building it against walls, boxes and other hulls was too much for one step, so it became three: the shape on the CPU, then the shape on the GPU falling on a floor, then hull against hull. This is the first. The user also chose how a hull is written by who makes a scene ([decision 115](../decisions/115-a-hull-from-points.md)):

```ts
const stone = new Hull(geometry.attributes.position.array)
world.add(new Body({ shape: { hull: stone }, position: [0, 3, 0] }))
```

The second line does not work yet: only `new Hull` does.

**The film, a point at a time.** Start from four points that make a pyramid of three sides. Then take the point farthest outside one of its triangles, and look from it: the triangles it can see go, and new ones are drawn from the rim of the hole to the point, as a tent goes up around a pole. Again, until no point is left outside. This is the method known as *Quickhull*. One rule had to be chosen for a point that lies exactly on the plane of a triangle: it counts as seeing it, so that triangle goes too. Otherwise a point on the line of an edge would be joined to that edge by a triangle with no area.

**Faces, not triangles.** The film comes out as triangles. Those that lie on one plane are joined into one face, whose corners are the rim of the group: the lid of a cube is one square. And a corner where fewer than three faces meet is no corner, only a point along a straight edge: it goes.

**Where a body is.** A rigid body, one that keeps its shape, is at its *center of mass*, the point it balances on. How hard it is to turn, its *inertia*, is three numbers only along three special axes of its own; along any others it is a table of nine. Our shaders count on both. So the hull finds them. It cuts itself into pyramids from the origin to each triangle and sums their volumes and where their weight is. Then it finds the three axes by turning two at a time until the table has numbers only on its diagonal, the method of *Jacobi*. Last, it writes its vertices as measured from the center along those axes, and keeps where that center and those axes are among the points given: `center`, a place, and `turn`, a rotation.

**Too many vertices.** A hull keeps 32 at most ([decision 114](../decisions/114-how-a-hull-is-kept.md)). With more, it keeps the 32 that lie farthest from one another: at each turn, the one whose nearest taken vertex is farthest. Then it wraps those again. The shape that is left is inside the first.

**Checked by hand.**

| Points given | Vertices, faces, edges | Checked against |
| --- | --- | --- |
| a cube of side 2, with points inside it, on a face, on an edge | 8, 6, 12 | volume 8 m³; inertia of a box of 1 kg around an axis, the squares of its two other sides over 12: (2² + 2²) / 12 = 0.667 |
| a coin with five sides | 10, 7, 15 | the area of a pentagon times its height |
| a star of ten corners, as a slab | 10, 7, 15 | the ten corners that look in, five on each side of the slab, are gone |
| a pyramid on a square, 3 m high | 5, 5, 8 | volume 4 m³, a third of base times height; center of mass at 0.75 m, a quarter of the way up |
| a box of 1 × 2 × 3 m, turned and moved | 8, 6, 12 | `center` and `turn` put every vertex back on a point given |
| three.js: a box cut 3 × 3 × 3, a cylinder and a cone of 16 sides | 8, 6, 12; 32, 18, 48; 17, 17, 32 | |
| three.js: a solid of 20 faces, one of 12 faces of five sides | 12, 20, 30; 20, 12, 30 | each face of the second has 5 corners |

Every hull is also checked to be a solid with no hole, for which vertices less edges plus faces is 2, and to have no vertex beyond the plane of a face. All passed at the first run, which is rare enough to say.

**What simplifying costs.** A ball is the worst case, all of it corners. Of a ball of 8385 points, the 32 kept hold 81% of its volume; 16 would hold 66%, 8 only 38%. A cylinder of 64 sides becomes one of 16, and holds 97% of the volume of a round one. Building takes 14 ms for 561 points and 148 ms for 8385, once.

## What we take away

- A step too big splits where something can be checked alone: a hull on the CPU is checked by arithmetic, with no shader.
- A body's place is its center of mass, not the origin of its mesh. Boxes and balls hid this, because the two are the same for them.
- Points that lie exactly on a plane or a line are the common case, not the rare one: every geometry of three.js has them. The rule for them has to be chosen, not left to rounding.
- A shape made simpler is always inside the first: what collides is smaller than what is drawn, by a fifth of its volume for a ball.

## Open questions

- A simplification that loses less than keeping the farthest vertices.
- A hull that is a thin splinter, or of points almost on a plane: not tried.
- The page of the manual for hulls waits for the piece in which a body can have one.

## Sources

- three-avbd, `src/avbd3d/hull.ts` at `40e4db8`, read by an agent for [chapter 156](./156-a-film-around-points.md): the method studied there, the code here written our own way.
- Barber, Dobkin and Huhdanpaa, "The Quickhull Algorithm for Convex Hulls", 1996: named for the method, not opened.

## Next step

The second piece: the lists of the hull kept on the GPU, in a texture, and a body with a hull that falls on a floor and on walls.
