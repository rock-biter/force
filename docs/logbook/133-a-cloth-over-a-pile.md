# 133 · A Cloth over a Pile

*December 7, 2026 · 4 min read*

**In short:** A new demo: a cloth falls on a pile of crates, capsules and balls, covers it, and the pointer drags it. For it the `World` learned to grab a cloth and to give a cloth a thickness. And a ball that lost its contacts with the cloth led to a mistake as old as the grids where bodies are found: around the middle of every scene, cells shared their places in fours.

## The story

**What the user asked.** A pile of crates, capsules and balls, a cloth that falls on it and covers it, and a way to drag the cloth. Then, seeing the first version: no yellow ball to push with, only the hand on the cloth; a thinner cloth; and collisions solved with the cloth's *blended normal*, its normal averaged over neighbouring particles.

**Two trials become the World's.** Both existed, but only in the older demo pages of curtains and nets, which use the engine's insides directly. One is a pass that drags a cloth, `grab.wgsl`. The other is the cloth's surface. A cloth is a net of small spheres, and what touches it is pushed along the line from the sphere it touches, so it can slip between two. With the surface it is pushed along the cloth's blended normal, as a normal is blended across a face when it is drawn ([decision 047](../decisions/047-pushed-by-the-surface.md)). The user chose to add both to the `World`:
- `await world.grab(origin, direction)` takes the ray of the pointer, as three.js's `Raycaster` gives it, and returns a grip, with `moveTo` and `release` ([decision 093](../decisions/093-a-hand-that-grabs-a-cloth.md));
- `new Cloth({ thickness })` makes bodies and loose particles meet the cloth as a surface that thick ([decision 094](../decisions/094-a-cloth-with-a-thickness.md)).

The demo moves the hand on the plane that faces the camera; pressing beside the cloth turns the camera.

**The scene.** 60 bodies, each a crate, a capsule or a ball by chance, fall from a grid of layers. The cloth is 6 m square: 14 400 particles of 2.5 cm of radius, 5 cm apart; in the first version they were twice as large. It starts flat, 9 m up, and the air slows it, so it lands after the pile.

**A ball that lost its contacts.** The user saw a ball sink into the cloth, and a script found it: 51 particles of the cloth inside one ball, 10 cm deep. At step 250 there were none; by step 400 they had sunk in, with the ball still. A particle finds the bodies near it in a grid of cells 60 cm wide, kept in a table: each cell has a place there, worked out from its three coordinates (a *hash*), with room for 16 bodies. A seventeenth is not written, and the particles of that cell do not see it. The place of the cell above the ball held 26 bodies, and the ball came seventeenth.

Four cells shared that place: (1, 1, 1), (−1, −1, 1), (−1, 1, −1) and (1, −1, −1). Those just under the floor hold bodies too, since a body is written in every cell its box reaches, a particle wider. The hash multiplied each coordinate by a large odd number and joined the three with XOR, as the usual spatial hash does, and changing the sign of two odd products leaves their XOR as it was. So the cells around the middle of every scene, where piles are, shared places. Now the three products are added. In a block of 7 × 7 × 7 cells, XOR put two cells or more in 120 places of the table; added, none share a place, nor up to a block 17 wide, in a table of 16 384. The grid where bodies find their neighbours had the same hash, and changed too. The particles' own table has such pairs as well, but it lists particles with no limit, and each is checked for its cell: two cells in one place cost time there, not contacts. Left for now. It touched other demos too. Counted on where their bodies end, the grid where bodies find their neighbours, with 63 places, never filled. The grid of the particles did, in the demo of [chapter 132](./132-capsules.md): 20 bodies in one place, two places past 16, so a particle there could miss a capsule; with the sum, 7 at most. Only the ends of the scenes were counted, not every step. The balls that went through the net of ropes in [chapter 129](./129-a-sack-of-ropes.md) were in the middle of a scene too: probably the same cause, a guess.

**How thick.** With the table fixed, nothing sinks in any more. Bodies whose top pokes out of the cloth, after 10 seconds:

| cloth of particles of 2.5 cm | bodies that poke out |
| --- | --- |
| spheres, as before | 5 |
| a surface 1 cm thick | 4 |
| a surface 5 cm thick, as its particles | 0 |

Thinner than its particles, the surface still lets corners through between two of them. Particles of 2 or 1.5 cm of radius, with a surface as thick as their diameter, had one body poking out each, at 20 and 28 ms a step against 10. So the demo's cloth is 5 cm thick, half of before, and drawn as a slab that thick.

**The hand, tried.** In Chrome with no window, a script pressed on the cloth and dragged up: the cloth rose from that point and showed the pile; let go, it fell back. Where it folds, it seems to pass through itself in places. Two particles of one cloth push each other along the line they are on now, not from the side they came from, so that a fold that crossed another can cross back ([decision 088](../decisions/088-ropes-and-cloths-choose-the-shaders-for-sizes.md)): pressed hard, folds can also cross. Not measured here. The demo ran in Safari on the Mac too, and 12 other demos opened with no error.

## What we take away

- The middle of a scene is where a hash table must spread cells best, and where ours did worst.
- A surface stops corners only when it is about as thick as the particles under it, and smaller particles cost more than they gave.
- One ball the user saw, counted particle by particle, led to the table.

## Next step

Convex hulls, studied together before they are built.
