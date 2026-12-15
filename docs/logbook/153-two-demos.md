# 153 · Two Demos

*December 15, 2026 · 2 min read*

**In short:** The demo of the hills had grown to nine settings and four buttons, and showed two subjects at once. Now it is two: a ground that stays, whose size, fineness and heights are set and which can be an image, and a ground that waves, written by a shader. A third, for passes of one's own, waits.

## The story

**One demo, two subjects.** The page "Sand on hills" began with particles on a ground of heights ([chapter 146](./146-sand-on-hills.md)), and took everything that came after: rigid bodies, a ground whose heights change while the world runs, an image loaded as the ground, waves. Its panel had become a long list. The user asked for it to be split: one with a ground that stays, one with a ground that moves, and later a third, for a ground written by compute shaders of one's own ([chapter 152](./152-passes-of-ones-own.md)), where what to show is still to find.

**Sand on hills.** The ground that stays. Six settings: how many particles, how many rigid bodies, how wide the ground is, how fine, as the points of its grid along a side, how high, and the friction of the sand. Three buttons for what the ground is: an image of one's own, an island of ours, the hills again. Changing how fine or how high it is does not start the scene again: the ground is given its new heights where it is, with `ground.update`, and the sand and the bodies stay on it.

**A ground that waves.** New. The ground is a few lines of WGSL, the language of WebGPU's shaders, given once with `ground.animate`, which runs them on the GPU before each step: a swell that travels, rings that leave the middle, a dome that breathes. The three are one function, and a number says which: so the panel changes the shape, the height and the pace through `ground.values`, eight numbers the function can read, and no shader is compiled again. Sand in the middle, crates, balls and capsules around it, all carried up and down ([chapter 151](./151-a-ground-that-carries.md)). Five settings: those three, and how many particles and bodies.

**What they share.** Drawing a ground is the same in both: a plane of three.js with a vertex for each height. It is now in `examples/kit`, where the demos keep what is not physics, with the yellow ball that follows the pointer and pushes things, its center kept on the ground. Each demo keeps its own scene and its own panel, as every demo does ([decision 077](../decisions/077-demos-as-a-user-would-write-them.md)).

Both ran in Chrome with no window and in Safari, for ten seconds of simulated time: every particle and every body still at a place that is a number, and no error.

## What we take away

- A demo is for one thing. When its panel is a long list, it is two demos.
- What two demos share and is not physics goes in the kit; what they show stays in each.

## Next step

With the user: which of the two ways of chapter 152 to keep, and the third demo.
