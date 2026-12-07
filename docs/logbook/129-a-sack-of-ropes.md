# 129 · A Sack of Ropes

*December 7, 2026 · 4 min read*

**In short:** A new demo, a net of ropes hung as a sack, with wooden balls inside. To make it, the engine got the two pieces of decision 089: `SoftBody`, a body of particles and springs given by the page, and `world.tie`. On the way we found why some balls went through the net: a grid that holds 8 bodies a cell. It now holds 16.

## The story

**What the user asked.** A net of ropes that forms a sack, with rigid balls inside, larger than its holes; ropes drawn as cylinders; a ball of one's own to push both; the stiffness of the ropes in the panel. A rigid body is one that never bends, as our crates and balls.

**First try: ropes tied where they cross.** No rope could be joined to another, so the engine got `world.tie(one, i, other, j)`: a spring between particle `i` of one thing and particle `j` of another. The page laid 16 ropes along x and 16 along z, of particles 5 cm in radius, a crossing every 40 cm. The ropes along z lay one diameter above the others, and a tie joined the two at each crossing. The page held the net flat by its four corners, 4.5 m up, and dropped 12 balls on it, 70 cm wide and 72 kg each. All 12 ended on the floor, and the net too.

A step of the engine is cut into *substeps*, and in each it goes over the springs a few times, the *passes*. Each pass brings every spring a little closer to its length. *Give* is how much a spring stretches when pulled, in millimeters per newton. After 300 steps:

| substeps | passes | give | balls on the floor | lowest point of the net |
|---|---|---|---|---|
| 2 | 6 | 0.5 | 12 of 12 | 0.05 m |
| 2 | 6 | 0 | 9 | 0.15 m |
| 3 | 10 | 0 | 0 | 1.59 m |
| 3 | 10 | 0.005 | 0 | 0.70 m |
| 3 | 10 | 0.01 | 9 | 0.15 m |

A net of ropes that do not stretch, held flat by its corners, cannot sag: its edges are as long as the distance between the corners. With 3 substeps and 10 passes ours sagged 3 m, so its ropes stretched. We measured it: with the balls in, the edges ended 12% longer, and the most stretched spring 43%. A few passes cannot keep a rope of 61 particles taut under almost three tons of net and balls: 1 kg a particle, 72 kg a ball. And where it stretches, the holes open and the balls go through.

**The sack the user wanted.** The user asked for knots shared by the two ropes, not one rope over the other, and for the corners closer together. Neither can be done with ropes. Each rope has particles of its own, so no particle can be in two. And a held particle stays where it starts, so a sack has to start as a sack. That needs the other piece of 089, `SoftBody`, built ahead of the next version on npm because this demo asked for it. The page gives the particles, and pairs of particle numbers for the springs, as the index of a three.js `LineSegments`. Each spring rests at the distance its two particles have at the start. The engine sorts the springs into groups that share no particle: the springs of a group are solved at once, the groups one after the other ([decision 037](../decisions/037-springs-one-by-one-in-groups.md)). Until now there was room for 12 groups, the number a cloth uses; now there are as many as the springs need.

Before the world starts, the page works out in JavaScript how a net of 16 × 16 knots hangs from corners 3 m apart. Over and over, it moves every knot down a little, then puts every two neighbours back at 40 cm. The knots end within 0.2% of 40 cm. Particles fill the line between two knots, and the net starts at rest, as a sack about 5 m deep.

**Balls through the net.** The user saw a ball, by now 1 m wide, pass through some ropes. Particles find each other in a grid of small cells. They find the rigid bodies in a second grid, of cells 60 cm a side: each body writes itself in every cell its box reaches into, a particle's diameter wider, and a particle reads only the cell it is in. Each cell had room for 8 bodies. In a sack of twelve balls 1 m wide, a cell can be reached by more: the ninth was not written, and the particles there went through it. We counted, at every step of 300, the particles inside a ball: 7 times in all with 12 balls, 65 with 20. A ball that falls fast can move farther than that margin in a step, so we first tried a wider box around a moving ball: worse, 14 and 126, since a wider box reaches more cells and fills them. With 16 places: none. [Decision 090](../decisions/090-the-grid-where-particles-find-bodies.md) keeps 16. After the next version on npm, the user said, the engine will choose the side of a cell itself, and later a cell will hold a list with no fixed room.

**The panel.** The radius of the particles of the net can be chosen, from 2 to 10 cm. A world keeps the radius it was made with. An option to change it before the world starts again would have been one more thing in the engine; the user chose that the page makes another world. The first time, WebGPU complained: the old world freed its buffers while three.js was still drawing from them. Now the page takes the old drawing out of the scene first. The cylinders are as thick as the particles. The net bounces the balls back up, and with particles of 5 cm it threw one out over the rim, so the demo starts at 2.5 cm, where none left in 1200 steps. Why smaller particles throw less, we have not looked into. Damping did nothing against it: it slows only springs that give.

## What we take away

- A held particle stays where it starts: a shape is given at the start, not pulled into later.
- A few passes over long ropes leave them stretchy: more passes or substeps make them stiffer.
- A limit that drops things in silence shows up as physics gone wrong: count before guessing.

## Next step

The hand that grabs, which takes hold of a net or a cloth under the pointer and pulls it: first on the sack, then on the curtains, the next demo to move to the package.
