# 160 · Hull Against Hull

*December 17, 2026 · 5 min read*

**In short:** The third piece: two convex hulls, or a hull and a box, find their contacts on the GPU. Towers, a cone on a cylinder and two bars crossed edge on edge rest where arithmetic says. On the way: cones that flew apart, neighbours that did not fit, a limit Safari keeps and Chrome does not, and a cost of up to 4 times a box, which leaving loops early did not lower and trying fewer edges did.

## The story

**The method.** As studied in [chapter 156](./156-a-film-around-points.md): try the two solids along the normals of their faces and along one direction for each pair of their edges; the direction along which they are least far in is how they meet. Then cut a face of one along the outline of a face of the other, or take the point where two edges pass nearest. A box that meets a hull is taken for a hull too: the texture of the hulls begins with a cube of half side 1, stretched to the box's half sizes.

**Which pairs of edges.** Two cylinders of 16 sides have 48 edges each: 2304 pairs. Most cannot be what touches. Picture each face of a solid as a point on a ball, where its normal points; an edge is then the arc between its two faces. An edge of A and an edge of B can touch only if the arc of one crosses the arc of the other turned about. That is the test from a talk by Dirk Gregorius (GDC 2013), which three-avbd, another engine on WebGPU, uses. We checked it against trying every pair, in JavaScript, on 4000 random poses of five shapes: in the 3057 where the two overlapped, the same answer every time.

**Right at the first run, then not.**

| Scene | Result | Arithmetic |
| --- | --- | --- |
| a tower of 6 cubes as hulls, beside one of 6 boxes | the same heights to 0.1 mm | |
| a cylinder standing on a cube | 1.9999 m | 1 + 1 |
| a pyramid on a box, a cone on a cylinder | 1.3333 m, 2.5000 m | 1 + 1/3, 2 + 0.5 |
| two bars 20 cm thick, each turned an edge to the other, crossed; the lower held at 1 m | 1.2828 m | 1 + 0.1414 + 0.1414, half a diagonal each |
| three cylinders lying, one in the groove of two | at rest, asleep in 2 s | |

Then a heap of 120 cones: after 20 seconds they flew at 3 m/s.

**Cones that flew apart.** A cone has 16 faces as narrow as a blade. When the face that is cut along one of them lies a little to its side, nothing of it is left, and two cones with no point of contact go into each other, then burst. First cure: always keep the deepest vertex. The heap calmed, and was wrong: that vertex can lie past the rim of the face below, where the two do not touch, and it held bodies up on air. Second cure, as three-avbd does: cut a face that *has* the deepest vertex; add the vertices that are under the plane and inside the outline; the deepest alone only when nothing else is left.

**Neighbours that did not fit.** A body has 20 places for neighbours. A body is at its center of mass, a quarter of the way up a cone, so the box around a cone 2 m high, measured from there, is 3 m high. In the heap, 95 cones of 120 had all 20 places full, and real contacts were left out. Now a hull keeps the box that holds it tightly, and a neighbour that lies whole past one of its faces is not one: none had more than 18.

**Still creeping.** A body at rest *sleeps*: the engine skips its work. Heaps of cones and cylinders went on moving at a few cm/s and did not sleep. So did a heap of 120 capsules, which have nothing to do with hulls: deep heaps of round things creep in this engine. Up to 32 cylinders sleep; a heap of mixed hulls slept in some runs and not in others.

**The cost, and why early exits saved nothing.** Per step, 120 bodies falling in a heap, Chrome with no window on the Mac, one run each:

| boxes | capsules | cubes as hulls | pyramids | cones | cylinders |
| --- | --- | --- | --- | --- | --- |
| 4.0 ms | 3.1 ms | 5.3 ms | 5.8 ms | 14.1 ms | 17.0 ms |

The table is of the code as it is now. Before, on 32 cylinders: we made the loop over pairs of edges leave early, with what it needs worked out once, and 11.9 ms a step became 11.6. On a GPU the threads of a group go together, as the pixels of a fragment shader do: a thread that leaves a loop early waits for those that do not. What counts is how many times the loop goes round. So the edges are sifted first, into a short list of those with a face that looks at the other solid: 9.2 ms. That sifting does change the answer: on 6000 more poses, in 38 of the 4096 that overlapped, all deeper than 10 cm.

**Safari.** Chrome ran all this. Safari refused it: "the combined byte size of all variables in this function exceeds 8192 bytes". The rule is in the language, and Chrome does not keep it. The code is now three functions.

## What we take away

- A check against the slow, sure way, off the GPU, told apart "the test is wrong" from "the contacts are wrong" in a minute.
- A cure that makes the numbers calm can be wrong: the heap stopped flying because bodies stood on air.
- On a GPU, count the rounds of a loop, not the work in the rounds one skips.
- Safari before the end, not after: it keeps rules Chrome lets pass.

## Open questions

- The cost: a pass of their own for pairs with a hull, one thread a pair ([decision 116](../decisions/116-how-a-hull-meets-things.md), which the user accepted but for the hull as a box against what is not built yet: that is next).
- Heaps of round things that creep, hulls and capsules alike.
- Not run on a phone. Hulls against balls, capsules, particles and a ground with hills.

## Sources

- three-avbd at `40e4db8`, `src/avbd3d/gpu/wgsl-hull.ts`, read by an agent for chapter 156: the method, written here our own way.
- Dirk Gregorius, "The Separating Axis Test between Convex Polyhedra", GDC 2013: known through three-avbd, not opened.
- [WGSL, limits](https://www.w3.org/TR/WGSL/#limits): "Maximum combined byte-size of all variables instantiated in the function address space that are declared in a single function: 8192".

## Next step

A hull against balls and capsules, then particles, then a ground with hills. With the user: whether hull pairs get a pass of their own, for their cost.
