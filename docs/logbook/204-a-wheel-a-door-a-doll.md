# 204 · A Wheel, a Door, a Doll

*December 30, 2026 · 5 min read*

**In short:** The joints studied in the last chapter are built: links, rods, hinges, sliders and welds, with motors, springs and ends, and ropes and cloths tied to a crate. One demo shows them all together. On the way, a chain that made energy from nothing, and a ball thrown away at 300 km/s, which looked like an old fault and was not.

## The story

**What was asked.** The user accepted [the plan](../decisions/136-one-joint-with-six-directions.md), one joint with six directions inside and a few names on top, and asked for the joints and for a single demo with every type. The plan was one type a step. They share the same code, so we built all five at once, in a copy of the engine, and checked each against something we could work out by hand. A beam of 10 kg and 1 m, welded by one end, must pull on its weld with 98.1 newtons and twist it with 49.05 newton meters: it does.

**A chain that swings higher than it fell.** The trial of the last chapter, on the CPU, said how fast a joint should mend its *gap*, how far its two halves have come apart: 10% of it in each substep, a slice of a step. Our *contacts*, the places where two bodies touch, mend 1%. So we did, and a chain with a load 100 times a link, let go from level, came up on the other side higher than it had started, with half as much energy again. A joint also remembers the force it ended the last substep with, so as not to learn it from the start, and forgets a little of it each time. It still forgot 1%, as a contact does. So the gap closed, and the force was still the one for the wide gap. With 10% for both, nothing is made. And the gaps of a chain of twenty, added up at the worst moment, are:

| the last body weighs | 1 kg | 100 kg | 1000 kg |
| --- | --- | --- | --- |
| the links alone | 60 mm | 174 mm | 724 mm |
| with a *tether*, one joint from the hook to the load | 50 mm | 60 mm | 70 mm |

**Small things that shook.** A door sagged at its hinge, because we had asked how hard it is to turn about its middle, not about its edge. A motor sent to a place went past it and back: now it slows down on the last bit of the way. A door held by friction crept: friction now holds it at the place where it stopped.

**Code that is not run.** With the joints in the shader that solves bodies, that shader took twice as long, also for a crate with no joint. The GPU keeps room for all a shader could do, not for what it does: this is our guess, not something we could see. So there are two shaders now, one for bodies with joints. The price is more launches, one for each group of bodies in every round, whatever the number of joints: with a single one in it, a world of 4400 loose boxes goes from 4.8 to 6.2 ms a step. With no joint it pays nothing.

**Two at once.** Bodies are solved in groups, the *colors*, a group at a time, and two that touch should not be in one group. Two touching crates that land in one group still work. Two joined links do not: each closes the whole gap, and together they open it on the other side. So in a world with joints a body keeps its color from step to step, and changes it only when one near it, or joined to it, has the same. *(It was not enough: two could change at once and take the same. [Chapter 206](./206-ask-then-change.md) cures it.)*

**A crate on a rope.** A rope is particles, solved by springs, so its end is tied there: the last particle sits on the crate, the springs pull at it, and the crate takes the sum of the pulls, as a move and a turn. Our trial of the last chapter had said a rope of 1 kg cannot hold 100 kg, and it could not: the box went 20 meters away. A tether from one end to the other, which the engine now makes by itself, stops the box within 0.3 mm of where it should be, with 1 kg and with 1000. The particles in between still stretch while it swings, 12 cm in 2 meters, as in the trial. At rest they do not.

**The demo.** A chain with a weight breaks a wall; a motor turns a wheel with six baskets; a lift goes up and down; two doors shut by themselves; three weights hang from a rod, a rope and a spring; a seat swings on two ropes; a shelf of four welded boards breaks under the crates; dolls fall. And the pointer holds what it takes with a joint too, a spring to a body nobody sees. Our first wheel had the baskets between its spokes, and the spokes went through the passengers: they hang in front now, as on a real one.

**A ball at 300 km/s.** To be sure nothing old had changed, we ran old scenes many times with and without the new code. One gave different results from run to run also without it: 60 small bodies, balls and capsules among crates, dropped on 4000 particles. In more than half of the starts one round body is gone, thrown away in a single step at 300 kilometers a *second*. The version already on npm does it too. With crates alone it never happens, nor with 4 substeps in place of 2. *Corrected the same day: it was a mistake in that scene, not a fault of the engine. The [next chapter](./205-the-fourth-number.md) tells it.*

**A reader who checks.** Each chapter is read by an agent that knows nothing of it and compares it with the code. This time it found three faults in the engine: a joint held by a spring never broke, and said it held 0 newtons; a rod that was given a spring while the world ran stayed a rod; and a line of the manual threw an error if it ran at every frame, as it must. All three are cured.

## What we take away

- If two numbers describe one thing, a gap and the force that closes it, they must fade at the same pace.
- Check against what a pencil can give: a weight on a beam, a pendulum's height.
- Code that is not run can still cost.
- Run old scenes many times, before and after.

## Decisions

- [137 · The words of a joint](../decisions/137-the-words-of-a-joint.md), accepted by the user: how a joint is told, springs by their swings, who makes the tether.

## Open questions

- The ball thrown away: answered in the [next chapter](./205-the-fourth-number.md).
- A cloth has no tether, and stretches 30 cm under a box of 50 kg.
- Nothing of this ran on a phone. *(Later the same day the user opened the demo on their iPhone: it works well.)* In Safari the numbers are those of Chrome.

## Sources

- [Joint](../topics/joint.md), the theory, now with what building it taught.
- The code: [`joint.ts`](../../src/joint.ts), [`bodies-joints.wgsl`](../../src/shaders/bodies-joints.wgsl), [`ties.wgsl`](../../src/shaders/particles/ties.wgsl). The demo: [`examples/joints`](../../examples/joints/main.ts). The page of the manual: [Joints](../manual/joints.md).

## Next step

The ball thrown away at 300 km/s: finding out why.
