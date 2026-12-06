# 111 · What the Trials Left

*December 6, 2026 · 3 min read*

**In short:** The shaders of the particles are cleaned of eight switches kept from studies that are closed, which nothing but a word in the address of a page could turn on. Three shaders went with them, and one of the launches the GPU makes at every part of a step. Then a measure for the next choice: on a heap of 50 000 particles, the shaders that know a radius for each particle cost 5% more than those that know one radius for all.

## The story

**Two kinds of switches.** The code of the particles, the small spheres that heaps, ropes and cloths are made of, came into the package `force-gpu` as it was ([chapter 108](./108-the-particles-move-in.md)), with every switch of a year of trials. We listed them, with who uses each. Some are what a demo is made of: sizes, springs, the surface of a cloth, a gravity toward a point. They stay, as options. Others no page ever set: they were words to write in the address of a page, to measure one thing against another, in studies that ended with a decision. The user said: those go, all of them.

**What went.** Eight switches. Each had its chapter, and the chapter stays.

- To find who touches whom, space is cut into cells, and the cells are kept in a table that scatters them in memory ([decision 024](../decisions/024-cells-in-a-hashed-table.md)). One switch chose among three other ways to scatter them. Another chose a grid with a place for every cell, in place of the table.
- One left the particles in any order in memory: they are kept in the order of their cells ([decision 033](../decisions/033-particles-in-order-by-default.md)).
- Two were about the push that parts two particles that overlap. One gave the push as it was before [decision 046](../decisions/046-the-side-kept.md), by which a particle that got past another is sent back to the side it came from. One rewrote single lines of the push, four ways.
- One chose among three other ways for the surface of a cloth to push what lies on it: the way of [decision 048](../decisions/048-spheres-between-cloths.md) stays.
- One made a particle meet a rigid body, a crate or a ball, with the particle's own radius and not the largest of the page: in its trial it made things worse.
- The last was not in the address: a question that 10 shaders asked before working, "must the list be made again?", left from when each particle kept a list of its neighbours. For a long time the answer had been "yes", always.

**A pass less.** A step of the simulation, 1/60 of a second, is cut into equal parts, the *substeps*, and each substep is a row of *passes*: a pass is a shader launched on every particle, or on every cell. One of the 10 shaders had a pass to itself. It emptied the counts of the cells, and it was a shader only because it had to ask the question first. With the answer always yes, one command that clears a buffer, a block of memory on the GPU, does the same with no shader. Of the other nine, seven read the parameters of the simulation for nothing but that question: now they read none. Three files went: the grid, the question, and the shader that emptied the counts.

**The benchmark does not move.** Three older pages read some of these shaders: one is the benchmark that people run on their devices, whose numbers we keep. A cleaner shader there would be another thing measured. Each of the three now has its own copies, as the shaders were, and the engine can change without them.

**Checked how.** After each of three rounds of cuts, the pages ran in a browser with no window, where a page sends what it measures to a small program of ours. The ropes and the cloth, which give the same numbers at every run, gave the same as before any cut. The others, which differ from run to run, stayed in their range. Then the user tried twenty pages by hand.

**One radius, or one each?** Two shaders exist twice: the one that pushes particles apart and the one that works out the *levels*, how many particles lie under each. A copy for pages where all particles are equal, with the radius among the parameters, and a copy where each particle has its own, read from a buffer. Particles of different sizes stay in the engine: the user said so. The question is whether the copy for equal particles is worth keeping, since the other does its work too. What would that cost? The same heap, 50 000 particles of one size, run with each copy: 300 steps to let the heap fall, then 120 steps timed, three times each, taking turns:

| | one radius | a radius each |
| --- | --- | --- |
| a step, ms | 6.76, 6.71, 6.65 | 7.02, 7.07, 7.07 |
| mean | 6.71 | 7.05 |

A third of a millisecond, 5% more, shared about evenly by the pushes, the levels, and moving what each particle is along with it when the particles are put in the order of their cells. The first time we measured, a little earlier, the numbers said nothing: the same page went from 6.5 to 12.4 ms from run to run, on a Mac busy with other work.

## What we take away

- A switch for a study is paid for until someone takes it out: in lines, in variants to compile, and here in a pass that a single command could replace.
- What a closed study found is in its chapter. The switch need not stay to prove it.
- A page that measures needs its own frozen copy of what it measures.
- A measure taken on a busy machine is not a rough measure: it is none. The noise was more than ten times the difference.

## Open questions

- One copy or two of the pushes and the levels: 5% on a Mac for a heap of equal particles. On a phone, not measured.
- The parameters of the simulation still hold numbers that nothing reads, from the grid and from an old kind of spring.
- On the page where gravity pulls toward a point, one run showed a body 3 m farther from the point than the other runs did: not looked into.
- Not tried in Safari or on a phone.

## Sources

- None new.

## Next step

The user chooses: one copy of the shaders or two. Then one piece of the package that runs rigid bodies and particles together.
