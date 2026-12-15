# 151 · A Ground That Carries

*December 15, 2026 · 3 min read*

**In short:** A ground that moves now carries the rigid bodies on it. Each contact with the ground is told how far the ground under it goes in the step, as a contact with a body moved by hand already was. On a ground that rises 1 m/s a ball, a crate and a capsule stay at their place on it to a fifth of a millimeter, and rise at 1 m/s themselves; when the ground stops, they fly on and land. Under the waves of the demo no body sinks any more. Particles follow the ground less exactly, within millimeters.

## The story

**Where we were.** [Chapter 150](./150-a-ground-that-waves.md) let a shader write the ground at every frame, and showed the limit: under a swell, a slow wave, rising 0.3 m/s, four rigid bodies of sixty had their center under the ground, the lowest by 4 cm. The engine knew where the ground was, and not that it moved.

**Why a body sank.** A step of our simulation, a sixtieth of a second, is cut into two or three smaller ones, the *substeps*. Our rigid bodies are solved so that nothing explodes when two things start inside each other: an overlap that is already there when a substep begins is let out slowly, a hundredth of it at a time. That is right for a crate made by mistake inside a wall. A ground that rises 5 mm between two steps looked the same: an overlap of 5 mm that was there already. Let out slowly, while the next 5 mm arrive.

**Something the engine had.** One thing in the engine moves without being moved by anything: a *kinematic* body, one the page puts where it wants, as the yellow ball under the pointer. Each contact with it counts how far it travels during the substep, so that it pushes what it meets at its own speed. And for a rigid body a slope of the ground is a wall ([decision 107](../decisions/107-the-slopes-of-the-ground-are-walls-to-a-body.md)). So we gave that wall what the kinematic body has: a *lift*, how far the ground under the body goes in this step, measured along the direction the slope pushes in ([decision 110](../decisions/110-a-ground-that-moves-carries.md), accepted by the user).

Where does the lift come from? Nobody has to give it. The engine keeps the heights of before in one more texture, each time new ones are written: the lift is what the ground is now, less what it was. The contact is found where the ground was, and its point on the ground goes on by a share of the lift at each substep, until it is where the ground is.

One thing had to change for it. A step in which the ground moves needs its own before and after. So such a step is now sent to the GPU by itself, where the steps of a frame used to go together, and the shader that writes the ground runs before each step, with the time of that step: not once for all the steps of a frame, as it did in chapter 150.

**One body at a time.** A level ground that rises from the first second on, under a ball, a crate, a capsule (a stick with round ends) lying down, and 100 particles. How far over the ground the center of each is, after 2.5 s of rise; in brackets, how far it should be:

| The ground | Ball (0.25) | Crate (0.2) | Capsule (0.2) | The speed of the three, m/s | Particles (0.1) |
| --- | --- | --- | --- | --- | --- |
| rises 0.3 m/s | 0.2498 | 0.2000 | 0.2000 | 0.300 | 0.102 |
| rises 1 m/s | 0.2498 | 0.2000 | 0.2000 | 1.000 | 0.108 |
| sinks 0.5 m/s | 0.2498 | 0.2000 | 0.2000 | −0.500 | 0.100 |

The speed of the three should be the ground's, and is. The same numbers in Safari.

- **It stops.** The ground rises 1 m/s for a second, and stops dead. The ball and the crate go on up, as a thing thrown at 1 m/s does, which rises 5 cm: we read them 4 cm up, a moment before the top. Then they come down, and come to rest where they should.
- **From numbers too.** A rise of 0.3 m/s given as numbers from JavaScript, 5 mm more at each step, in place of a shader: the same as the first line of the table.
- **The waves.** The swell of chapter 150, ten seconds, sixty bodies: the lowest center was 11 cm over the ground, where the lowest had been 4 cm under it.

**Particles.** They are not given the lift. The last shader of each substep already puts every particle out of the ground whole, so they follow it: 2 mm high on a ground rising 0.3 m/s, 8 mm at 1 m/s, with a speed 5% short, since the ground jumps for them at the first substep of a step and stays for the others. Good enough to ride a wave; not exact.

**What did not change.** The contacts of a body with one slope, or one wall, are kept together with a few numbers of their own, and the lift is one more, in four bytes that were empty. We ran the demos of before on this code and on the code of the last commit: those that give the same result at every run gave the same numbers.

## What we take away

- Before writing something new, look for what in the engine already does it. A ground that moves is a kinematic thing: the shaders that solve a contact were not rewritten, they were told one number.
- A rule made for a mistake, an overlap let out slowly, treats everything that looks like the mistake the same way. A ground that moved had to say that it had moved.
- A speed nobody gives can be worked out from two places and a time: keep the place of before.

## Open questions

- Particles on a ground that moves, to the millimeter: the ground of each small step, a blend of the two textures.
- A ground that moves sideways, as a belt: the lift is up and down only.
- A compute shader of one's own that writes the ground, set up from start to end, beside the function of chapter 150: the user asked for it.

## Next step

A compute shader of one's own that writes the heights, as an option beside the function.
