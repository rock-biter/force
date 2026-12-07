# 125 · Particles That Come and Go

*December 7, 2026 · 5 min read*

**In short:** A world that runs can now let sets of particles in and out, and bodies out, as decision 087 says: the particles in the world are kept first in its buffers, and those out after them, where the GPU's work does not go. 50 000 particles prepared and never in cost no time. Two bugs were found on the way: a uniform that Chrome read at another place than we wrote it, and a test of ours that did not see WebGPU's errors at all.

## The story

**What was missing.** Since [chapter 121](./121-a-world-that-fills-then-starts.md) bodies could be prepared and enter later, but particles could not, and nothing could leave. The user accepted the way we proposed ([decision 087](../decisions/087-present-particles-first.md)). A *set* of particles, `new Particles(…)`, can be prepared before the world starts, and added later; `world.remove(set)` takes it out, and it can come back. A body that leaves leaves a *hole*: its row in the table of bodies the world keeps on the GPU, made a body with no size, far above the scene, which the next body to enter takes.

**First and last.** The world moves on by *steps* of 1/60 s, each cut into a few *slices*, and in each slice the GPU runs a series of *passes*, programs that work on every particle at once. At every slice the particles are sorted by the cell of space they are in: a *counting sort*, which counts the particles of each cell, adds the counts up to find where each cell begins, and moves every particle there. We gave the count one more cell, after all the others, for the particles that are out. Whatever is out ends after whatever is in, and every pass runs over those in alone, since the JavaScript side knows how many there are. Two things still look at all of them: the small pass below, and the sort, in the steps right after a set came or left, so that it puts them in their place. A particle is found by its *name*, a number it keeps while its row changes at every slice, which now travels with it when a world has two sets or more. A small pass marks the names of a set as in or out, and gives those that come in their starting place and speed as their set holds them at that moment. One set alone needs no names: it leaves with none in, and comes back by having every row written again.

**Did the old numbers change?** In a world with one set, which is every demo we have, nothing should change. The four demos of rigid bodies that give the same numbers at every run gave their old numbers to the last digit. For particles we made a page for the purpose, not kept: 20 000 particles in a box of five walls, 180 steps. We ran it three times on the old code and three on the new. We read back all their places, sorted them, and made of them one *fingerprint*, a number that changes if a single bit does. All six fingerprints were the same.

**In and out.** Then the new things. Two sets, A of 10 000 particles in and B of 5 000 prepared, told apart by their masses. B came in: 15 000. A left: 5 000, all of B's mass. A came back, from where its set still said it began: 15 000 again. A world where particles have different radii, two sets of different sizes: after A left, every particle in had B's radius. Bodies: two crates removed left their rows as holes, 5 000 m up and of no size; two prepared balls took exactly those rows.

**What room costs.** The *room* is the memory the world keeps for particles that are not in. 50 000 particles alone took 5.96 ms a step; with 50 000 more prepared and never in, 5.80. The room costs memory, and no time we can measure.

**The uniform that moved.** The first try of the pass that lets sets in and out changed nothing, and gave no error. We read back from the GPU the mark of every particle, and saw that the pass had marked none. Its list of sets was a `uniform` buffer, read only by the shader: a number, how many sets, then an array of small structs of four numbers each. We wrote the array from byte 16, where the old rules of WGSL want an array in a uniform to begin; the shader read it from byte 4, right after the number, and found every set empty. Chrome 158 has `uniform_buffer_standard_layout`, a language extension that lays out a uniform as any other buffer, with no such rule. On a browser without it, the old rule holds, and a shader whose array would begin at byte 4 is refused. An array of `vec4u` starts at byte 16 under both rules: we use that now, and the [guide on uniform buffers](../guides/uniform-buffers.md) says so.

**The test that did not see.** Our test opens a page as a user would, and reads the errors the page writes. But WebGPU's errors are not written by the page: they go to the device, and in a Chrome with no window its error event never came, even after 2 s. So the test now opens an *error scope* on every device a page makes, a net that catches the errors of what follows, and empties it every 0.3 s. We showed it first a page made to fail, a buffer made with no use: it saw the error. Then we opened again all the pages of the demos, 26 of them: no WebGPU error on any.

## What we take away

- To change a part that everything passes through, first find a run that repeats to the last bit, then compare to the last bit.
- A buffer the shader reads at another place than the page writes is silent: check what the shader sees, not only what the page sent.
- A test that sees no error has to be shown an error first.

## Open questions

- A set that comes back where others now lie overlaps them, and they part hard: the highest particle went to 9.9 m.
- Not tried in Safari nor on a phone.

## Next step

The last of the three steps that build decision 081: room the user keeps for things nobody announced, and `world.tryAdd`, which puts one in if there is room and says whether it did.
