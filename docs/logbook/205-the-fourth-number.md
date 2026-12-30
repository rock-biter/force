# 205 · The Fourth Number

*December 30, 2026 · 3 min read*

**In short:** The ball thrown away at 300 km/s, which the last chapter called an old fault of the engine, was a mistake in our own test: its particles had three numbers each, and the engine wants four. The engine had taken them without a word. Now it refuses them, and says what is wrong.

## The story

**What we had.** 60 small bodies dropped on 4000 particles, and in more than half of the starts, the same scene run again from the beginning, one round body gone in a single step. We had changed one setting of the engine at a time, five of them, and nothing cured it but 4 substeps in place of 2. A substep is a slice of a step. It looked like a fault deep in the solver, the part that works out how bodies push each other.

**A copy after every launch.** A step on the GPU is a row of small programs, launched one after the other, and from outside we see only what the last one leaves. So we wrote a test page that copies all the bodies after each launch, and stops at the first copy with a body more than 30 m away. It was not the solver. It was `shove`, the launch where a body takes what the particles pushed it by, before the solver begins. Pushes are summed there as whole numbers of 32 bits, and this one was the largest such number there is.

**Who pushed.** We copied the particles too. Of 3000, 2949 had no position any more: *not a number*, what a computer writes for the result of a sum that makes no sense, such as infinity less infinity. Ask if it is larger or smaller than another, and the answer is always no: so the check that should have turned these particles away, "is it clear of the body?", let them all through. And there were 3000, not 4000.

**The fourth number.** `Particles` takes four numbers for each particle: x, y, z, and 1 / its mass, which saves the GPU a division at every push, and lets 0 stand for a particle too heavy to move. The test gave three, the position alone. 4000 times 3 is 12 000, which is also 3000 times 4, so the length was right and nobody complained. But read in fours they are other numbers: the first particle got the x of the second as its 1 / mass, the second the y of the third, and so on. Many of them are below 0. A mass below 0 moves *toward* what pushes it, so each push made things worse, until the numbers broke.

**The test, right.** With the fourth number, 80 starts with balls, capsules and crates, together and one kind at a time: no body thrown. Particles from 10 g to 10 kg: 32 more starts, none. With three numbers again: 9 of 16.

**What the engine did wrong.** A soft body made of particles has always checked these numbers; `Particles` checked only how many they were. Now it looks at each one, and for the test that fooled us it says:

```
particle 0 has -0.9089999794960022 as its 1 / mass: positions are four numbers
for each particle, x, y, z and 1 / mass, 0 or more
```

It takes 15 ms for a million particles, once, when `new Particles` runs. It cannot catch everything: three numbers each, all above 0, still look like masses.

## What we take away

- Before blaming the engine, check that the test says what we think it says. We had written in five places that the engine had a fault, and the version on npm with it.
- A wrong input that fits is worse than one that does not. Refuse it at the door, with the reason.
- To find where a number breaks, copy it after every launch. Changing one setting at a time told us only what it was not.

## Open questions

- Why only half of the starts, and never with crates alone: we did not look. In the two throws we copied, one particle with a real position touched the body too, and from the code a body takes no push without one.
- Numbers changed in the array after `new Particles` are not checked again.

## Sources

- The code: [`particles.ts`](../../src/particles.ts), where the check is, and [`meeting.wgsl`](../../src/shaders/meeting.wgsl), where particles push bodies.
- [Particles](../manual/api-particles.md) in the manual, with the four numbers.

## Next step

To choose with the user.
