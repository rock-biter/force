# 162 · All Together

*December 17, 2026 · 2 min read*

**In short:** A demo with every rigid body the engine has and loose particles in one world: crates, balls, capsules and convex hulls fall on a heap of particles, and each meets all the others. The first version had ropes, a cloth and a soft body too, which the user had not asked for.

## The story

**What was asked.** Now that a *convex hull*, the shape a film takes around a set of points, meets every other thing ([chapter 161](./161-a-hull-against-the-rest.md)), the user asked for one demo with all the kinds of rigid bodies and particles together. A rigid body keeps its shape: a crate, a ball, a capsule, which is a cylinder with half a ball at each end, or a hull. Particles are small balls, here loose, as sand.

**Too much, at first.** Claude read "everything" and added what else is made of particles: six ropes, a cloth, a cube of particles tied by springs. The user had meant rigid bodies and loose particles, and said so. They came out again.

**The scene.** [All together](../../examples/all-together/main.ts): 48 rigid bodies, a quarter of each shape, fall in layers on a block of 6000 loose particles. The hulls are a cylinder and a cone of 12 sides and a solid of twelve faces, made once each from a three.js geometry and shared by the bodies that have them. So the scene has every pair there is: the four shapes against each other, and each of them against the particles. A ball under the pointer pushes them.

**Run with no window,** for 10 seconds of simulated time, in Chrome and in Safari on the Mac: no body and no particle ends under the floor, none has a place that is not a number, which is what a simulation gone wrong gives, and a step, a sixtieth of a second of simulated time, takes about 10 ms to work out. After those 10 seconds the fastest particle goes at 0.3 m/s.

**A thing seen and not understood.** In the first version some particle still moved at about 2 m/s after 40 seconds. Leaving out one kind of thing at a time, rigid bodies, ropes, cloth, soft cube, it was still there each time, and Claude took it to be in the loose particles. It is not: with only loose particles and rigid bodies, nothing goes that fast. So it was in what was taken out, in more than one of the three, and it is not looked into.

## What we take away

- "Everything" is asked of someone: ask which things, before building five where two were wanted.
- Leaving out one thing at a time finds a cause only if there is one cause. When it stays each time, the answer is not "what is left": it may be two of the things, each enough.
- A demo that mixes all pairs says that they hold together, not that each is right: that, only a scene with one thing in it, checked against arithmetic, says.

## Open questions

- Ropes, a cloth and a soft cube in one world with loose particles: something there moves at 2 m/s for ever.

## Next step

Tests on what a hull costs, to choose how to lower it.
