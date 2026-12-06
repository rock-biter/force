# 109 · One Hand

*December 6, 2026 · 2 min read*

**In short:** The shader of the rigid bodies, the crates and balls that pile up without bending, is cleaned of what its first trials left. Every "crate" in it is now a "body". And the yellow ball under the pointer, the hand that pushes the bodies, is no longer a special case of the shader: on every page it is a body like the others, one that the user moves. A cut went too wide on the way, and the first run found it.

## The story

**Where we want to go.** The user said the aim: every demo should use `force-gpu`, the package this project publishes, as someone who installs it would, and then the website gets pages of documentation. Chapters [107](./107-a-world-of-bodies.md) and [108](./108-the-particles-move-in.md) moved the code into the package as it was, with the names of the trials still in it, and their switches: parts that a demo turns on, often by a word in its address. Cleaning starts with the shader of the rigid bodies, the program the GPU runs for each of them.

**Names.** The first rigid bodies were crates, and the shader called everything a crate, more than 200 times: the struct that says what one is, the table that holds them all, a row each, and the comments. Now there are balls too, and slabs, so a crate is a *body*. Only text changed. The wall of bricks and the tower of crates stand as before.

**Two ways for one hand.** The shader knew the yellow ball in two ways. The old one: its center and its radius among the parameters, and lines of its own in two *passes*, the parts of the shader run one after the other at each step. One pushed a body out of the ball when the two overlapped. One kept awake the bodies near the ball, since a body at rest *sleeps*, left out of the work until something wakes it. The new way, tried in [chapter 105](./105-a-hand-that-is-a-body.md): the ball is a row in the table of bodies, a *kinematic* body, one that the user moves and that nothing in the simulation can move ([decision 069](../decisions/069-three-kinds-of-bodies.md)). It was behind a switch. Now it is the only way the bodies know: the old one went, 60 lines of shader, with the command that told the shader where the ball was.

**Not yet for the particles.** Particles are pushed by the ball in their own shaders, which this step did not touch. So on the pages where particles and crates are together the hand is still two things in the same place: a ball for the particles, a kinematic body for the crates.

**A cut too wide.** To take out the function of the old ball, we cut from its first line to the next thing we knew by name. Between the two were three passes that have nothing to do with the ball: they fill a grid of small cells where a particle finds the bodies near it. The shader no longer compiled, and the first page run in a browser with no window said so. We put them back, and then compared the whole shader with the one of the last commit, line by line: the only differences left are the ones we meant.

**What stays.** Four switches of the shader are used by demos: gravity toward a point, a brake on balls that roll, the distance at which a particle touches a body, and a *soft landing*. The last was born as a trial, for crates that fall on a net made of particles: the push of the particles stops the crate, and does not throw it back up. The user chose to keep it, as an option that is off unless asked for ([decision 073](../decisions/073-a-soft-landing-as-an-option.md)).

**Checked how.** In a browser with no window, on the page of the crates: the hand crossed a pile of 200 crates and cleared its path of all but 2; the wall and the tower stayed at rest; on a page with particles and crates no position stopped being a number. The pointer itself only a person can try: the user did, on a pile, on particles with crates and on a net with crates, and it works.

## What we take away

- One way to do a thing: when the new one works, the old one goes, with its switch.
- A cut in a long file ends where the thing ends, not at the next name we know.
- After a clean-up, compare the whole file with the last one that worked: the differences must be only those meant.

## Open questions

- The hand as one thing for particles and bodies. The user asked for it while this chapter was written: the ball as the particles know it must go, on the pages with particles alone too. Everything in a simulation is to be a particle, a rigid body, a wall, or something else the engine itself handles.
- A body the hand stops near, without touching, is no longer kept awake by it.
- Another page, the one of chapter 107 with a slab: after the hand crossed it, 2 bodies of 200 were under the slab. Rolled there or gone through, we did not look.
- Not tried in Safari or on a phone.

## Sources

- None new.

## Next step

The hand as a rigid body for the particles too; then cleaning their shaders.
