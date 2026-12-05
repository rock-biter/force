# 093 · Grains and Crates

*December 5, 2026 · 4 min read*

**In short:** Our particles and the rigid crates are in one page: grains pile on a crate, a crate rests on grains, and each pushes the other. On the way the page broke one start in two, and Claude looked for the cause the wrong way before finding it.

## The story

**Two solvers, one substep.** [Decision 053](../decisions/053-rigid-bodies-as-blocks-after-the-particles.md) had the order from a trial on the CPU: everything moves, the particles push each other and the crates, then AVBD, the solver of the crates ([chapter 088](./088-crates-on-the-gpu.md)), puts the crates right. On the GPU that means the passes of the two take turns inside each substep, so the crates became a module the page of the particles can load, which records its passes where the page asks.

**A particle finds its crates.** A particle must know which crates are near it. The crates already have a grid, with cells of 2.2 m, made for crates looking for crates. For particles of a few centimeters we added a second one, with cells of 60 cm: each crate writes itself in every cell its box reaches into, up to 8 crates a cell, and a particle reads one cell only, its own. In the first slice the push went one way: a particle in a crate was moved out by the shortest way, and the crate felt nothing, like a wall.

**The crate feels them.** Then both ways. The two share the overlap by *lightness*, 1 ÷ mass: the lighter moves more. A crate's lightness at a point also counts how easily a push there turns it. But a crate under a heap is touched by hundreds of particles in the same substep, and each, alone, would push it as if it were the only one: all together, far too much. So a first pass only counts: each particle adds 1 to the crates it touches. In the second, a crate touched by N particles meets each as a copy of itself N times lighter (*mass splitting*, [chapter 017](./017-taking-turns.md)). Many threads add to the same crate at once, which WGSL allows only on whole numbers ([guide](../guides/atomics.md)): a push is summed in units of a hundred-thousandth.

**The page that would not start.** The user opened it: "Device lost", and from the Mac's graphics layer, "Metal command buffer failed: Insufficient Memory". About one start in two. Claude changed one thing, ran once, saw it start, and named a cause: the mouse, then particles under the floor, then a limit on a push. Each "fix" was a lucky start. What worked was counting: 4 to 6 starts for each state of the code, whole features switched off, and comparing rates. The cause was the GPU's clock ([guide](../guides/timestamp-queries.md)) that times a step: it starts in one pass and stops in another, and with the passes of the crates between the two the device was lost. Without the clock, never in 12 starts. Why Metal fails there, we do not know. A page with crates now shows no GPU time for its step.

**Waking, and the ball.** The user saw two more things. A crate asleep on grains ([decision 060](../decisions/060-what-is-at-rest-sleeps.md)) stayed in the air when the grains left. Now a particle that touches a crate and moved faster than 10 cm/s in the substep tells it, and the crate is not calm; faster than 50 cm/s, it counts as one that moves for real, and wakes those around ([decision 062](../decisions/062-a-particle-that-moves-wakes-a-crate.md)). With the ball sweeping the heap for 25 s: no crate left in the air in 3 runs, 2 in one run of two before. And the ball of the page pushed only the grains: now the crates take the same ball, and with the pointer held among them none stays in it, where before one or two sat 90 cm inside.

## What we take away

- Two solvers can share a substep if each records its passes where the other asks.
- A body pushed by many at once must be split among them, or it takes every push whole.
- A failure that comes one time in two is not found by one run: only rates tell a fix from luck.
- What sleeps must be woken by everything that can move it, not only by its own kind.

## Open questions

- Fewer crates sleep: about half of 60 on a heap, and a crate on grains not quite at rest never does.
- No friction between a grain and a crate. The crates ignore the walls of the particles' box.
- The crates get the ball once a frame, the grains at each substep.
- Not compared with the table of [chapter 086](./086-who-moves-whom.md), and no cost measured. Not tried in Safari or on a phone.

## Sources

- None new.

## Next step

Friction between grains and crates, then a sleep for the particles too, as the user asked.
