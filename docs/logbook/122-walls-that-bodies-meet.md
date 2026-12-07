# 122 · Walls That Bodies Meet

*December 7, 2026 · 4 min read*

**In short:** A wall is now a thing one adds to a world, written as three.js writes a plane, and the ground is one of them. Rigid bodies meet walls, not only particles: in a box of four walls, crates thrown at 12 m/s go no more than 3 mm into a wall. But a wall that moves sinks into a pile it presses, since it pushes without a speed.

## The story

**Where we were.** The world holds *particles*, small spheres, and *rigid bodies*, the solids that do not bend, such as crates. Particles knew walls, planes with no end; rigid bodies knew only a level floor at height 0. The user wanted walls as things, the ground among them, and bodies that meet them too ([decision 084](../decisions/084-walls-as-things-met-by-bodies-and-particles.md)).

**What the user writes now.** A wall is a normal, the way out of it, and a constant, as in a three.js `Plane`: a point p is on the wall where normal · p + constant = 0. So a wall at x = −12 that faces +x has a constant of 12.

```ts
const left = new Wall({ normal: [1, 0, 0], constant: 12 })
world.add(left)
left.normal = [0.985, 0.174, 0] // 10° turned: the world reads it before its next step
```

A normal of any length is made of length 1. A world has 6 walls at most, the ground among them: the shaders of the particles had room for six, and the bodies now have the same. The `Ground` class stays, since later it will hold ground that is not flat, with hills; for now it is a wall facing up. The demo of a box that tilts has no ground: its floor and four sides are five walls, and it turns them by changing their numbers.

**Inside.** The shader that solves the bodies kept, for each body, a *set of contacts* with the floor: the points where it touches it, with one normal. Now it keeps one set for each wall, six in place of one. The ground is wall 0, in the memory slot the floor had, and its numbers are the same: a normal of exactly (0, 1, 0) and a constant of 0. So we expected the demos with a ground to give the very same numbers as before, and they do. Fourteen demos have a test with no screen, which runs 180 steps of 1/60 s, 3 s in all, and sends where everything is to a program of ours ([chapter 121](./121-a-world-that-fills-then-starts.md)). Five of them give the same numbers from one run to the next, and they gave the numbers they gave before this change, to the last digit. Among them is the box that tilts, whose walls now turn as things of the world. The other nine never repeat exactly, since the GPU does not always do its work in the same order, and they stayed within the gaps they always have.

**A bug the test caught.** The first run reported nothing at all, from any page. Opened as a user would, a page said why: the shader would not compile, because a variable that the code of the floor declared was used further down, by the code that finds where two bodies touch. One line put it back.

**Do bodies stay out?** A page made for the purpose, not kept, measured how far any corner of any body went into any wall. In a box of four walls on the ground, 60 crates and balls thrown at up to 12 m/s: 3 mm at most, then all at rest. In a channel 2 m wide: 3 mm. On a ramp 20° from level, with a wall at its foot: 2 mm.

**A wall that moves.** Then a wall that closes in on 30 crates, pressing them against another. It sank into them, 67 cm at 1.2 m/s, and 16 cm were still in, 50 steps or almost a second after it had stopped. At 30 cm/s it reached 20 cm, and even at 12 cm/s 5 cm, once the pile was squeezed. The cause is in the decision itself. We move a wall by putting it somewhere else at each step, and tell the engine no speed for it; so at each step the crates find the wall already inside them, and get out of it only a little at a time. A *kinematic* body, one the user moves, is told the speed it moves at, and pushes with it. A slab, a flat kinematic box, moved the same way went at most 3 mm into the crates at 30 cm/s, and 26 mm at 60 cm/s. The slab is narrower than the wall, and some crates slipped around it, so the two cases are not quite the same. The decision had said such a wall "may throw" the crates it meets, at speed: that was written before measuring, and it is corrected now.

## What we take away

- A change that keeps the same numbers in the same places can be checked to the last digit, on the demos that repeat by themselves.
- A test that reports nothing is a result too: open the page and read why.
- A wall moved with no speed sinks into what it presses; a body moved with one, much less.

## Open questions

- Walls that move at their speed, as kinematic bodies: what the squeeze asks for.
- More than 6 walls; ground with hills.
- Not tried in Safari nor on a phone.

## Next step

The second of the three steps that build decision 081: particles that enter and leave a world while it runs, and `world.remove`.
