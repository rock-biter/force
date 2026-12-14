# 140 · A Marble on a Floor

*December 14, 2026 · 4 min read*

**In short:** Particles now bounce off walls, the ground and rigid bodies, by the bounce of the two materials that touch, and never off each other. A bounce comes back 3 to 8% short of its height. It took no new program on the GPU and no new buffer, a heap still comes to rest, and a step costs the same.

## The story

**Where we were.** A *material* is an object with two numbers: a friction, how much it grips, written µ, and a *restitution*, how much it bounces, from 0 to 1: the share of the speed two things meet with that they part with. Rigid bodies bounce since [chapter 136](./136-a-heap-that-would-not-rest.md). Particles, the small balls that make sand, ropes and cloths, read the friction of their material since chapters [138](./138-sand-and-silk.md) and [139](./139-sand-on-a-crate.md), and not its bounce. This is the last of three steps on the materials of particles: their friction, their friction against bodies, their bounce. [Decision 096](../decisions/096-particles-bounce-off-walls-and-bodies-only.md) had said what: off walls and bodies, not between two particles, where, in our trials on the CPU, the particles of a pile that had landed went on bouncing off each other and the pile never came to rest.

**Why nothing bounces by itself.** Our particles are moved, not pushed, by a few small programs that run on the GPU one after the other, the *passes*. At each *substep*, a slice of a step of time, every particle goes where its speed takes it; then the overlaps are undone, a particle in the floor is put back on it; last, its speed is read from how far it went. One that fell on a floor ends on the floor, so its speed down is gone, and none comes back up.

**Off a wall.** The pass that reads the speeds still has the old one, from before the substep. So there a particle that would have gone into a wall, faster than a *threshold*, gets a speed of its own: the one it met the wall with, turned around, times e, the bounce of the pair. Three rules come from the bodies (decisions 095 and 099). The speed of meeting is the one at the wall, not at the start of the substep: the particle began a little above it, a gap, and gravity sped it up on the way. Friction, in the hit, takes at most µ times what the bounce gave. And the threshold is twice the speed gravity adds in a substep, for the meeting and for what the bounce gives back: or a thing at rest would hop.

**Off a body, with no speeds.** Particles and bodies push each other in a pass of their own, which reads positions only, and seven *storage buffers*, the large arrays a shader reads, of the eight a phone may allow (chapter 139). The speeds would be the eighth, and we keep room to spare in every shader for what comes next. But a speed is a distance in a substep: so the pass puts a particle that bounces where its new speed would have taken it from where the substep began, and the last pass reads that speed as it reads any other. The body gets back what the particle got, turned around.

**Three centimeters too high.** A particle let go from 1 m, with e 0.8, should come back to e² × 1 m, 0.640. Off the floor: 0.614. Off a fixed slab: 0.668. The speed was right and the place was not: the particle began the substep above the slab, and to say its new speed it was put higher still, when it should be just off the slab. So the pass leaves a mark: how much of the substep had gone by at the hit. It writes it where a particle's mass is kept, which the last pass takes from another buffer. The last pass then puts the particle where it really went: down at the old speed until the hit, up at the new one after. Then 0.623. Every bounce is still short, by 3 to 4% with e 0.8 and 4 to 8% with 0.3, as those of bodies are.

| from 1 m | e 0.8 | e 0.3 |
| --- | --- | --- |
| asked | 0.640 m | 0.090 m |
| off the floor | 0.614 | 0.083 |
| off a fixed slab | 0.623 | 0.086 |
| off the floor, 4 substeps | 0.627 | 0.086 |

With no gravity, a particle of 1 kg at 2 m/s into a ball that floats: If the ball is of 1 kg and e is 1, the particle stops and the ball leaves at 2.000 m/s. If the ball is of 3 kg and e is 0.5, the particle comes back at 0.250 m/s and the ball leaves at 0.750: what the formula of two balls gives.

**The heap, and a count that lied.** The fear of decision 096 was a pile that never rests. We dropped 2048 grains with a bounce of 0.5 and of 1, and counted those that moved in a second. The count said about 50, with no bounce too, and one of them by 1.6 m in that second. The count was wrong, and no grain had moved: the GPU keeps the particles sorted by where they are, so a row of the buffer is not the same particle in two reads. Counted by the nearest particle of the read before: none moved 1 mm, 8 and 16 s after the fall, with any bounce. The heap with a bounce of 0.5 is 0.65 m high, and 0.79 with none: it bounced when it landed, and spread.

**The cost.** 65 536 particles: 8.31 ms a step before, 8.30 after, 8.30 with a bounce of 0.5. With 49 crates under the heap: 8.99, 8.99, 8.98.

## What we take away

- Where speed is read from positions, a bounce can be given as a place to be: no pass more, no buffer more.
- A trick on positions leaves the thing in the wrong place: say where it is too.
- Before counting what moves, ask whether a row is still the same thing.
- The threshold of bodies held a heap of particles as it was: nothing at rest hops.

## Open questions

- By the default rule the larger bounce counts: sand bounces off a rubber ball, unless the pair is told not to.
- A bounce comes back 3 to 8% short: why, and whether it matters.
- By the code, ropes and cloths bounce off walls as loose particles do: we have not measured it. A cloth with a thickness does not bounce off a body.
- Whether two particles should ever bounce off each other.
- Still open from before: a crate on particles stops 30% too soon, a cloth on a floor has half its friction. Not tried on Safari or on a phone.

## Sources

- Decisions [095](../decisions/095-bodies-bounce-in-a-pass-on-speeds.md), [096](../decisions/096-particles-bounce-off-walls-and-bodies-only.md), [099](../decisions/099-a-bounce-only-if-it-parts-fast-enough.md) and [103](../decisions/103-how-particles-bounce.md); only 103 is of this step.
- `examples/bounce/?measure=particles-bounce` runs the scenes again, `?measure=particles-cost&kind=plain&e=0.5` the cost.

## Next step

For the user to choose: the faults these steps found, or the next thing on the road, sleep for particles.
