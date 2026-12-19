# 185 · Five Questions a Substep

*December 18, 2026 · 3 min read*

**In short:** Each shader of a step of particles on a mesh, timed by itself on the GPU's clock. Most of what a mesh costs is in the rounds of pushes, and the reason is plain once seen: a particle asks the mesh the same question five times in a substep. A cure is proposed, not built.

## The story

**Where we were.** [Chapter 184](./184-the-grid-against-the-tree.md) ended with a doubt: finding the triangles near a particle is not most of what a *mesh*, the triangles of a level, costs it. What is?

**The clock.** A step of particles is thirty runs of a shader, called passes, fifteen for each of its two substeps: move each particle on, sort them by where they are (eight passes), say how deep each is in the pile (the *levels*), push apart those that overlap three times over (the *rounds*), set the speeds (*finish*). WebGPU can read the GPU's own clock when a pass begins and when it ends (a *timestamp query*), and the engine can already run each pass alone between two readings. So: 100 000 particles of 5 cm dropped between four walls, as in chapter 184, and after 120 steps each pass timed for 20 steps.

| ms a step | all | rounds | levels | finish | the rest |
| --- | --- | --- | --- | --- | --- |
| a `Wall`, no mesh | 15.1 | 9.8 | 3.4 | 0.1 | 1.8 |
| a mesh of two triangles | 22.3 | 14.1 | 4.0 | 0.7 | 3.5 |
| a ground with hills, squares of 19 cm | 27.9 | 20.6 | 3.9 | 1.0 | 2.5 |
| a mesh, the same terrain, 200 000 triangles | 35.9 | 25.6 | 5.5 | 1.8 | 3.0 |
| a knot of 96 000 small triangles on a floor | 121.0 | 76.8 | 20.0 | 16.6 | 7.7 |

A second reading 120 steps later gave the same shares, with the fine mesh at 53 ms and its rounds at 41: the heap had spread, and more particles lay on the terrain.

**What it says.** Sorting and moving cost little on anything. The mesh is in three places, the three that ask "what does a sphere here touch": the levels once, each of the three rounds once, finish once. Five times a substep, ten a step, and each time the particle walks the tree of boxes and tries the triangles again, as if it had never asked. On the fine terrain that is 16 of the 21 ms over a wall in the rounds alone. The hills pay the same way, with no tree to walk: 11 ms more than a wall in their rounds.

And few particles pay it. The terrain is 30 cm high and the heap 2 m: only the particles of its lowest layers are inside the box around the mesh, and the others leave at the first line. By the heights, a quarter of them or so: not counted.

**A cure, proposed.** Between the five questions of a substep a particle moves by a fraction of its radius. The answers hardly change: the same faces, nearly the same depths. So ask once, when the substep begins, with a little more reach; keep the answer as at most four planes, a normal and a point each, which is what a touch on a face is; and let the levels, the rounds and finish read the planes, at the price of a wall. Engines that solve by positions find their contacts once a substep, or once a step. It would take a pass more and a place to keep four planes a particle, in a texture, since those passes have no storage buffer to spare. What it changes: a touch on an edge keeps for a substep the direction it had when asked. If the five questions cost alike it would take away four fifths of what a mesh, or the hills, cost over a wall. They do not quite, by the table, and even two triangles cost 7 ms over a wall: so less than that, and arithmetic, not a measure.

## What we take away

- The cost was not in how the question is answered, but in how many times it is asked.
- A clock on each pass says in one run what two ways of searching, built and compared, only hinted at.
- "No memory between rounds" was a choice made for the hills, where an answer is cheap. On a mesh it is the bill.

## Open questions

- Whether planes kept for a substep hold a heap as well as touches asked again: to be seen on the scenes of chapters 178 and 182.
- Safari has no such clock: these are Chrome's numbers alone.

## Next step

With the user: build the planes kept for a substep, or not. Meanwhile, bodies of several parts on the edges of a mesh.
