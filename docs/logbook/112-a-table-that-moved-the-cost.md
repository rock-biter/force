# 112 · A Table That Moved the Cost

*December 6, 2026 · 3 min read*

**In short:** The user proposed a table of sizes, each particle pointing to a row, in place of a radius kept for every particle. We tried it on the heap of 50 000: it saves time in two places and loses as much in a third. So the shaders that exist in two copies, one for equal particles and one for sizes, stay two; the first is the default, and who uses the engine asks for the other at the start.

## The story

**Where we were.** Two shaders of the particles exist twice ([chapter 111](./111-what-the-trials-left.md)): the one that pushes apart two particles that overlap, and the one that works out the *levels*, how many particles lie under each, which says how hard to push. A copy knows one radius for all, among the parameters of the simulation. The other reads a radius for each particle from a buffer, a block of memory on the GPU, with four numbers per particle. On a heap of equal particles the second cost 5% more. One copy or two?

**The user's idea.** Different sizes need not mean a size for each particle. A heap of sand and gravel has two sizes, not 50 000. So: a small table with a row for each size, and each particle says its row. We already chose this shape for materials, wood or ice, which say how much a particle rubs ([decision 055](../decisions/055-a-row-for-each-material.md)).

**Why it could be faster.** The 5% had two causes we had measured. To find who touches whom, space is cut into cells, and the particles are kept in memory in the order of their cells, so that neighbours are near each other; the buffer of the radii has to be moved along with them, several times in a step. And the shaders read that buffer for every neighbour of every particle. A table of a few rows, 16 in the trial, is too small to need moving, and the number of the row can travel in a place the shaders read anyway: the fourth number of a particle's position, which a shader reads together with the other three. Our guess: the 5% would go.

**The trial.** A heap of 50 000 equal particles, 300 steps to let it fall and then 120 steps timed. Three ways, two runs of each, one after the other in turns, on a Mac. The rows are the parts of a step that change; the rest of the step is in the total:

| ms for a step | one radius | a radius each | a table |
| --- | --- | --- | --- |
| the pushes | 4.87, 4.80 | 4.91, 4.91 | 5.09, 5.13 |
| the levels | 1.03, 1.03 | 1.15, 1.15 | 1.06, 1.07 |
| putting the particles in order | 0.19, 0.20 | 0.34, 0.31 | 0.19, 0.18 |
| **the whole step** | **6.81, 6.73** | **7.10, 7.06** | **7.02, 7.08** |

**It moved.** The table saves where we thought: putting the particles in order costs what it costs with one radius, since no radii move with them, and the levels are almost as cheap. But the pushes got slower: 0.2 ms more than with a radius each, 0.27 more than with one radius. Our guess is that looking up a row of the table for every neighbour costs more than reading the radius from the buffer; we did not look into it. The whole step is the same as with a radius each. The first guess was wrong: in this trial the 5% did not go, it changed place.

**What the trial was not.** Two runs each, one Mac, and a table whose 16 rows all held the same radius. It is enough to say the table is not clearly faster; not enough to say why.

**The choice.** The user decided ([decision 075](../decisions/075-one-radius-unless-sizes-are-asked-for.md)): two copies stay, and no table for now; it may come back as a way to say kinds of particles in the API, sand and gravel, each a row. The copy for equal particles is the default.

**Who chooses, and when.** The user's first word was that the engine should take the other copy by itself, when a scene has particles of other sizes. We built that. But the shaders are compiled before the scene is known, so both copies had to be compiled, always: two to four shaders that a page never runs. The user saw it and chose again: who writes with the engine says at the start whether the particles are of one size or of many, and only that copy is compiled. It is the option the code already had. What is new is a check: if the choice and the scene disagree, the engine stops with an error that says what to change. We did not try what happened before in that case.

**Checked.** A page can run in a browser with no window and send where its particles are and how fast they go, after 60 and 120 steps. The ropes and the cloth, which have sizes and give the same numbers at every run, gave the same as before the change. Four more pages, a heap of equal particles, one of mixed sizes and two with nets of springs, were only run: no position that is not a number, and nothing more looked at.

## What we take away

- A cost can lose one cause and keep its size: the table took away the moving, and the pushes got slower by as much.
- Different sizes are not the same as a size each. The table did not win on speed, and is not lost as an idea: it may still be how the API says kinds of particles.
- Choosing by itself has a price when the choice comes late: the engine would compile both copies to be ready for either.
- A guess written down before the trial is what lets the trial say "wrong".

## Open questions

- Why the pushes are slower with the table: the lookup is a guess. And the trial again, with more runs and rows that differ.
- Not tried in Safari or on a phone.

## Sources

- None new.

## Next step

One piece of the package that runs rigid bodies and particles together.
