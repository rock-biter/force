# 098 · A Contact Made in Advance

*December 5, 2026 · 3 min read*

**In short:** We read how three-avbd, another engine on WebGPU, lets particles hit particles and stops fast bodies. One idea does both: a contact made before the two things touch, that pushes only if the step would make them overlap. We wrote nothing in the engine.

## The story

**Why now.** We watch [three-avbd](https://github.com/sbobyn/three-avbd), one developer's engine on WebGPU built on AVBD (Augmented Vertex Block Descent), the method our crates use ([chapter 085](./085-two-engines-on-webgpu.md)). In one day it gained 135 commits. Two of the new things are where we are heading: particles that hit other particles, which for a cloth is hitting itself, and fast bodies that do not go through walls. Our next step is cloth on cloth ([chapter 097](./097-a-cloth-that-holds-a-crate.md)), so the user asked how they do it.

**The same wall we hit.** Like us, they look for contacts once at the start of a step, and a step is a photo: what is apart in one and past each other in the next was never seen touching. Their numbers say what ours said in [chapter 081](./081-a-t-shirt-shows-the-limits.md): a cloth folding at 60 steps a second ended with the centers of two particles 7 to 11 mm apart where they allow 14 at the least. At 120 it held.

**One idea.** Inside a step their solver, the part that moves the bodies until nothing overlaps, goes over the contacts several times, the *rounds*, and asks each one how deep the overlap is now. So a contact can exist between two things still apart, if it remembers the gap: it stays silent until the gap is gone. This is a *speculative contact*, which we met in two other engines, Box2D and Jolt ([chapter 027](./027-the-stored-nudge.md)). For particles they compute how far a pair closes in this step, from the last speeds. Under half a radius, nothing changes. Over it, the pair is looked for from as far as it will close, and one found that early is kept only if the two are closing.

**The surprise.** We expected a cost. The pile of 64 cloths got cheaper: 13.6 ms a step from 18.5. A pile that does not tangle has half the pairs of one that does, and pairs are what the solve pays for.

**What it broke.** Each particle keeps 8 of these early pairs at most, the first it finds. On a GPU each particle is worked by its own thread, all at once, and which pairs come first depends on the order the threads ran in, so the same scene now differs from one run to the next. And when the early contacts were also made between a cloth and the things on it, a tablecloth pulled fast took 420 things of 480 with it, from 372: it gripped what it used to slip under. They added a setting for particle against particle only.

**Fast bodies.** The same early contact for a body above a chosen speed, against what does not move by physics, floors, walls and moved platforms. Two repairs came after. A body stopped by an impact was thrown back at the next step, because the contact began from the impact's push: now it begins from zero. And a box that stops tilted turns during the step, a turn the early contact did not count, and a corner ended through a thin wall: a pass after the solve moves such corners back out.

**A fix on our map.** Our entry for three-avbd said its particles do not touch each other. True on December 3, not today.

The details are in the [reading notes](../topics/three-avbd-contacts-in-advance.md).

## What we take away

- One mechanism for cloth on cloth and for fast bodies: find the pair early, push only if needed.
- A threshold on travel leaves slow and resting pairs exactly as they were.
- Fewer tangles is fewer pairs: preventing can cost less than repairing.
- A cap on what a particle keeps, taken in the order threads ran, costs repeatability.
- An early contact makes a cloth grip: it is not free of side effects.

## Open questions

- Their solver has contacts that are asked again at each round. Our particles get pushes on positions: what is the same idea there? Probably the predictive contact of [chapter 072](./072-read-to-the-end.md).
- All their numbers come from one fast machine. Nothing says what a phone does.

## Sources

- [three-avbd](https://github.com/sbobyn/three-avbd) at commit `54a0fce`: `wgsl-self-collision.ts`, `wgsl-particle-ccd.ts`, part of `wgsl-ccd.ts`, and parts of its design notes and findings. What we read is listed in the reading notes.

## Next step

The user tries the switches of the two trial pages; then cloth on cloth, with these notes at hand.
