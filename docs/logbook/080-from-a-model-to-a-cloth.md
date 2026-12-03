# 080 · From a Model to a Cloth

*December 3, 2026 · 3 min read*

**In short:** What a 3D model of a garment needs before our engine can simulate it, measured on five meshes, one a T-shirt we made. A model made for rendering must be joined at its seams, made one layer thick and given even triangles. One made for simulation brings its flat pattern, the shape it rests in.

## The story

**What we wanted.** Before going back to cloths that tangle, the user wanted to know how a 3D model of a garment becomes a cloth for FORCE, and what problems come up. We had no models, so we looked for free ones.

**What a cloth is for us.** A grid of particles, spheres one diameter apart, joined by springs to their neighbours along the rows, the columns and the diagonals. Each spring has a *rest length*, the length at which it neither pulls nor pushes. More springs, from each particle to the one two places further, resist folding. On the GPU the springs are split by hand into 12 groups that share no particle, so a whole group can be solved at once, in one *dispatch*, without two threads writing the same particle. Two particles of one cloth also push each other when closer than a diameter. Now put a particle on every vertex of a model: where two vertices are much closer than a diameter, push and spring fight; where they are far apart, a loose particle, a *grain*, gets through the hole.

**The models.** SheenCloth, from the Khronos glTF samples, a fabric draped in Maya. Poly Haven's Fisherman's Hat, made for rendering. The two short-sleeved T-shirts of the UC Berkeley Garment Library, one coarse and one with even triangles, made for simulation. And, at the user's request, a T-shirt of our own: [a script](../topics/tshirt-pattern.mjs) cuts a front and a back from a pattern, fills them with even triangles and sews them at the shoulders, sleeves and sides.

**By script.** [One script](../topics/mesh-to-cloth.mjs) reads them all. The diameter *d* is the typical edge, the median.

| | SheenCloth | Hat | Berkeley, coarse | Berkeley, even | Ours |
| --- | --- | --- | --- | --- | --- |
| vertices | 58 081 | 6 696 | 330 | 3 546 | 1 491 |
| a vertex twice in one place | 0 | 23% | 0 | 0 | 0 |
| two layers | no | yes, 0.6 *d* apart | no | no | no |
| longest edge ÷ shortest | 3.8 | 128 | 20 | 9 | 6 |
| edges under ¾ *d* | 1.7% | 31% | 37% | 12% | 0.4% |
| edges over 2 *d* | 0% | 10% | 22% | 0% | 0% |
| groups for the edge springs | 9 | 19 | 12 | 10 | 10 |

The hat has every problem of a model made for rendering. In three.js and glTF a vertex with two texture coordinates is stored twice, so along its *UV seams* the hat is cut: 50 pieces, 2 once *welded*, one vertex kept for each place (what `mergeVertices` does). It has a thickness, two surfaces 4 mm apart, so the spheres of one layer push on the other. And no diameter fits edges from 0.26 mm to 33 mm. SheenCloth is the opposite: already a regular grid, 241 by 241, but only 7 cm wide. It needs scaling and fewer vertices.

On a mesh that is not a grid the groups must be found by the computer. The last row counts them for the springs along the edges only, giving each spring the first group where both its particles are free: 9 to 19, where our grid fits its own, along rows, columns and diagonals, in 8 made by hand. That way of choosing uses more groups than the fewest possible, which is why SheenCloth needs 9.

**What others do.** [Obi](https://obi.virtualmethodstudio.com/manual/7.0/clothsetup.html), a particle physics plugin for Unity, welds the vertices closer than a distance (a larger one turns two layers into one) and collapses short edges until every pair of particles is at least a minimum apart. Then it puts a particle on each vertex and a spring on each edge, and sorts the springs into batches, its name for our groups. The model drawn [follows the particles](https://obi.virtualmethodstudio.com/manual/7.0/clothrenderingmodes.html): each vertex is tied to its nearest ones, with weights by distance, like a `SkinnedMesh` with particles for bones. [Houdini](https://www.sidefx.com/docs/houdini/vellum/lowreshighres.html) warns that long, thin triangles bend badly and asks for even edges. In Matthias Müller's [Ten Minute Physics](https://matthias-research.github.io/pages/tenMinutePhysics/14-cloth.html) the spring against folding joins the far corners of two triangles that share an edge: our spring "two places further", on any mesh. There, and in [Vellum](https://www.sidefx.com/docs/houdini/vellum/vellumtips.html), Houdini's cloth solver, two particles that start closer than a diameter are pushed apart only as far as they were at the start.

Collapsing edges only sets a *minimum*: the hat's long edges stay long. A model made for rendering needs a *remesh*, a new net of even triangles laid on its surface.

**The shape it rests in.** Each spring takes its rest length from the mesh as it is, so the model's shape is the one the cloth goes back to. Dropped on a table, SheenCloth would keep its folds, as [Houdini](https://www.sidefx.com/docs/houdini/vellum/clothsimulation.html) says of draped cloth. The hat's brim, we want kept. The Berkeley T-shirts come with their flat pattern, in meters like the 3D shape: OBJ stores pattern coordinates apart from vertices, so a vertex on a seam has one place in 3D and one on each piece it joins. Their README says the pattern sets the rest shape, since in 3D a garment may be stretched over the figure. On the coarse T-shirt the typical edge is as long in 3D as on the pattern, but 10% are at least 2.8 times longer. Ours, puffed apart by the script, has edges up to 14% longer near the seams. This was not obvious, and an elastic band made it click: stretched, it pulls back to its length. So with rest lengths from the pattern our T-shirt would go flat, and with rest lengths from the 3D shape it would stay puffed. We reasoned this; we have not run it.

**A new problem: scale.** A T-shirt model at real size has triangles of 1.5 to 2.5 cm; the particles of our demos are 20 cm across.

### What is proven, and what is not

Measured by script: the table and the stretch. Read: the pages linked, and Ten Minute Physics' code. Not tried: any of it in the engine, or any remeshing. Not read: Unreal's cloth pages, which need a browser.

## What we take away

- A particle per vertex works only where edges are about one diameter long, and a model made for rendering is not like that.
- Weld the seams, keep one layer, remesh to even edges: collapsing short edges alone leaves the long ones.
- Simulate an even net laid over the model, draw the model: its vertices follow the particles as a skinned mesh follows its bones.
- The rest lengths decide the shape a cloth goes back to: from the pattern it lies flat, from the 3D it keeps the model's shape.
- A mesh that is not a grid needs its groups found by the computer, and more of them.

## Open questions

- Small particles, or a giant T-shirt?
- A spring against folding across a seam joins two pieces of the pattern: from which shape does it take its rest length?
- What holds a T-shirt up: a body that wears it, or pinned particles?

## Sources

- Obi manual, [cloth setup](https://obi.virtualmethodstudio.com/manual/7.0/clothsetup.html) and [cloth rendering](https://obi.virtualmethodstudio.com/manual/7.0/clothrenderingmodes.html).
- Houdini, [low and high res cloth](https://www.sidefx.com/docs/houdini/vellum/lowreshighres.html), [cloth simulation](https://www.sidefx.com/docs/houdini/vellum/clothsimulation.html), [Vellum tips](https://www.sidefx.com/docs/houdini/vellum/vellumtips.html).
- Ten Minute Physics, [cloth](https://matthias-research.github.io/pages/tenMinutePhysics/14-cloth.html) and [self-collision](https://matthias-research.github.io/pages/tenMinutePhysics/15-selfCollision.html): the code.
- Models: [SheenCloth](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/SheenCloth) (CC0), [Fisherman's Hat](https://polyhaven.com/a/fishermans_hat) (CC0), and the T-shirts of the [UC Berkeley Garment Library](http://graphics.berkeley.edu/resources/GarmentLibrary/): the clothing models were obtained from the UC Berkeley Garment Library.

## Next step

A T-shirt turned into particles, springs along its edges, springs against folding and groups, and dropped in the engine, once the scale is chosen.
