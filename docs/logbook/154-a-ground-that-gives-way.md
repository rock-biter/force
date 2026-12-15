# 154 · A Ground That Gives Way

*December 15, 2026 · 4 min read*

**In short:** The third demo of the ground: soft as snow, it sinks under the bodies that press it, written by a compute shader that the demo's page brings, not the engine, and that reads them. Building it showed two faults of the engine on a ground that is rough at the scale of its grid: bodies floated over narrow pits, and capsules and crates fell through. Both are cured.

## The story

**The demo.** A slope of 24 m, and balls, capsules and crates let go at its top. The ground is a grid of heights, cut into triangles. Here they are written before every step by a compute pass that the page itself brings and hands to the engine with `ground.compute` ([chapter 152](./152-passes-of-ones-own.md)). For each point of the grid it asks of each rigid body, read from the buffer of the world: is its underside at the ground here? Then the point goes down a little, never more than 25 cm under where it rests, and everywhere it comes slowly back. Bodies that roll leave tracks; one that stops digs its own hole. Three settings: how fast the ground gives way, how deep, how fast it comes back.

**A number that did not come.** On a flat ground a ball left to rest should sink to the full depth. It sank 10 cm, then *rose again* to where the ground had been, and stayed there, over a pit. The first pictures had looked right, and were wrong: the bodies were floating a few centimeters over their tracks, too little to see.

**The first fault: a plane carried too far.** A ball touches a triangle of the ground at the point of the triangle nearest to it. When that point is on an edge, the push is along the normal of the face, not from the edge, unless the ground folds there as a ridge, the two triangles meeting at more than 5°: this is what cures ghost collisions, the bumps a ball gets from the seam of two triangles lying flat ([decision 106](../decisions/106-how-things-meet-a-ground-with-hills.md)). But "along the normal of the face" means the plane of that triangle, carried on past its edge. Past a flat neighbour there may be a pit: and the plane of the flat triangles around a pit covers it like a lid. On the hills of the demos, wide and smooth, the lid is millimeters above the ground. On a pit two squares of the grid wide, 38 cm here, it holds the ball up.

**A cure that was worse.** The first try dropped such a touch when the ball was far past the edge, trusting that a nearer triangle would give a touch of its own. In a pit of many small faces every triangle left it to another, none gave one, and a capsule went through the ground end first. A rule that drops touches can leave a hole.

**The cure.** No touch is dropped. The shader reads the ground right under the center of the sphere: if it lies below the plane of the triangle by more than a slope of 5° from the edge would take it, the plane is not the ground there, and the touch is the true one, from the nearest point. On a flat seam the ground under the sphere is on the plane, and nothing changes. A ball now rests in a pit that does not move with its underside 2 cm over the bottom of the pit: where a ball that wide fits between its sides.

**The second fault: places.** With no lid to hold them, capsules and crates fell through the pits they dug, and through a fixed ground with bumps of 10 cm. A body has room for its contacts with 4 slopes of the ground, 4 places ([decision 107](../decisions/107-the-slopes-of-the-ground-are-walls-to-a-body.md)): a slope is the touches whose normals are within 5° of each other, and to the body it is a tilted wall. A capsule is tried at a few points along its length, a crate at its corners, and each can touch several triangles. The touches took the places in the order they were found: on rough ground the first point of a capsule, or the first corner of a crate, took all four with its own, and the last point, the very one that was under the ground, was left with none. Now all the touches are found first. Then each point names the slope it is deepest in, and those are kept before any other; each kept slope has one place, and touches within 5° of it go there.

**Checked.** Ball, capsule and crate on a fixed rough ground, in dishes a meter wide and in the pits they dig: none under the ground. Every scene of chapters 146 to 152 again, in Chrome and Safari: the same numbers, to the digit shown (a ball rolls 4.788 m down the slope, a tower of crates ends at 4.7491 m, piles of 200 balls and capsules and of 240 crates with none under the ground).

## What we take away

- A demo that does something new is a test. The hills were smooth, and these two faults need a ground rough at the scale of its grid.
- A plane is the ground only near its triangle. Before trusting it past an edge, ask the ground itself.
- A rule that drops a touch must be sure another keeps it. One that changes how the touch is made cannot leave a hole.
- A picture that looks right proved nothing: the number against arithmetic did.

## Open questions

- A crate also touches the ridges of the ground under its faces: those still take the places its corners leave, in the order found.
- A crate presses the ground as the cylinder around it, not as a box.
- The cost of finding the touches before placing them is not measured.
- Not seen on a phone.

## Next step

The two cures are [decision 112](../decisions/112-a-plane-only-where-it-is-the-ground.md), accepted by the user. With the user: which of the two ways of handing passes to the ground ([chapter 152](./152-passes-of-ones-own.md)) to keep.
