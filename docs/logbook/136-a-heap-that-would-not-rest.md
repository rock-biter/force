# 136 · A Heap That Would Not Rest

*December 14, 2026 · 4 min read*

**In short:** Rigid bodies now bounce on the GPU, by one number given to the world, with a demo of balls and crates; on small scenes the numbers are those of the CPU. But a heap of 4096 crates never came to rest, even with almost no bounce, and looking for what the bounce cost in time is how we found it.

## The story

**Where we were.** A world has a *restitution* now, from 0 to 1: the share of the speed two bodies meet with that they part with. FORCE cuts each step of 1/60 s into three *substeps*; in each, a solver moves the bodies until they no longer overlap, and a last *pass*, a function the GPU runs once for every body, reads each body's speed from how far it moved. That pass is `finish`. A *contact* is a point where two bodies touch, with its *normal*, the direction that parts them. Chapter 135 chose how to add the bounce: after the substep, a body that hit something goes back to the speed it had when the substep began, since what the solver leaves after a hit is not to be trusted, and takes a *kick*, a sudden change of speed, from each contact that hit: along the normal for the bounce, across it for friction. Only contacts that met faster than a *threshold*, 0.11 m/s, bounce, so that nothing at rest hops ([decision 095](../decisions/095-bodies-bounce-in-a-pass-on-speeds.md)).

**What we built.** Two passes after `finish`, in the bodies' shader: one to mark the contacts that bounce, one, `bounce`, to give the kicks. On a GPU every body is worked on at the same moment, by a thread of its own, and none may read what another is writing. So the two bodies of a contact each work out the same kick for themselves, from numbers nobody changes in that pass, the speeds from before the substep, and each takes its side of it. No kick is ever sent from one body to the other.

**A word that was taken.** The first run did not start: we had called a field `move`, and WGSL, the language of WebGPU's shaders, keeps that word for itself. The browser said so, line by line.

**The numbers.** [The page of the demo](../../examples/bounce/), with `?measure` in its address, runs the scenes of chapter 135 on the GPU and reads the bodies back after every step. "Should be" is what the formulas of a bounce give; the CPU is the script of chapter 135, a small copy of the solver.

| | should be | CPU | GPU |
| --- | --- | --- | --- |
| a ball dropped from 1 m, restitution 0.5: how high it comes back | 0.250 m | 0.242 m | 0.242 m |
| a box dropped flat from 1 m, 0.5: how high, and whether it spins | 0.250 m, no | 0.254 m, no | 0.253 m, no |
| a tower of 5 boxes at rest, 0.8: its fastest speed | as with no bounce | 0.07 mm/s, as with none | 0.21 mm/s, as with none |
| a ball thrown level at 3 m/s, 0.6, friction 0.5: after its first bounce it should roll | 2.14 m/s forward, turning at 21.4 rad/s | the same | the same |
| a ball at 2 m/s hits one at rest, ten times heavier, 0.5: the two speeds after | −0.727 and 0.273 m/s | the same | the same |
| 196 cubes thrown at random, restitution 1, no friction: the cube whose energy grew most | none should grow | by 2% | by 26%; 4 cubes by over 1% |

The last row is worse on the GPU: the engine finds where two boxes touch with more care than the script did, along their edges too, and a perfect bounce is where energy is made most easily. With 0.8 no cube gained.

**What it costs, and what that showed.** We timed a heap of 4096 crates: 17 ms a step with no bounce, 24 with one. Two passes could not cost that. We took work out of them, a piece at a time, and the 7 ms stayed. Then we set the restitution to 0.000001, a bounce of nothing: still 24 ms. And we counted the crates still moving after 25 s: 11 with no bounce, 2183 with a bounce of nothing. The passes were not slow. The heap never came to rest, and for bodies that move the engine must find their contacts again at every step, which is what cost.

Inside a heap, contacts meet faster than 0.11 m/s all the time, and every one of them bounced. Its body went back to the speed it had before. And the contact lost what it remembers: our contacts keep, from substep to substep, the force they pushed with, so as not to learn it again, and in a heap that force is the weight of everything above. All that for a bounce of nothing. So the rule changed ([decision 099](../decisions/099-a-bounce-only-if-it-parts-fast-enough.md)): a contact bounces only if the speed it would *part* with, the restitution times the speed of meeting, is over the threshold. With 0.5 the heap comes to rest as it does with no bounce, between 3 and 21 crates still moving, and a step costs what it costs with none.

**One pass, not two.** The timing taught one thing more: on this heap a pass that goes to every body and its neighbours costs about 1 ms, whatever it does there. So the marking moved into `finish`, which goes there already, and `bounce`, for a body none of whose contacts bounces, reads one number and stops.

## What we take away

- Two bodies can share a kick on a GPU without sending it: each works it out from what nobody writes.
- A time that does not fit is a measure of something else. Here, of a heap that did not rest.
- Try a new rule at its smallest setting: almost nothing must behave as nothing.
- Towers of five said all was well. It took 4096 crates to say it was not.

## Open questions

- With a restitution of 0.8 the heap was still moving after 25 s in two runs of four.
- With 1, a few boxes gain energy: a perfect bounce is not safe.
- One restitution for all bodies, until materials have their table (decision 097). Particles do not bounce yet (decision 096).
- Not tried on Safari or on a phone.

## Sources

- [Chapter 135](./135-a-bounce-worked-out-from-before-the-hit.md) and its script, [restitution.mjs](../topics/restitution.mjs), which now has the rule of this chapter too, under the name `engine`.

## Next step

The user decides on decision 099; then the table for pairs of materials, or the bounce of particles against walls and bodies.
