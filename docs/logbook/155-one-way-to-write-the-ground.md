# 155 · One Way to Write the Ground

*December 17, 2026 · 3 min read*

**In short:** Two ways to write the ground with compute passes of one's own had been kept side by side. Now there is one, `ground.compute`, and the function one gives it can answer "nothing to write in this step": then the bodies on the ground sleep, as on a ground nobody writes.

## The story

**Two ways, kept.** Our ground with hills is a grid of heights, kept on the GPU in a texture. Since [chapter 152](./152-passes-of-ones-own.md) one can write those heights with compute shaders of one's own, programs that run on the GPU and draw nothing; one run of such a program over the grid is a *pass*. Two ways were built. In the first, `ground.compute(write)`, one gives the ground a function, and the ground calls it before each *step*, a sixtieth of a second of simulated time. In the second, one was handed the texture, `ground.texture`, with the heights of one step ago in `ground.before`, wrote it whenever one liked, and told the ground with `ground.wrote()`. The second gave rigid bodies the wrong speed when a frame runs two steps, as on a screen at 30 frames a second. The user kept both anyway, to choose after using them ([decision 111](../decisions/111-passes-of-ones-own-for-the-ground.md)).

**What the second was still good for.** Before choosing, we read how the engine runs the first, and found the one case in which the second was better. A rigid body that has been at rest for a while *sleeps*: the engine skips its work until something wakes it. But with a function given to `compute`, the engine took every step for one in which the ground moved. It woke every body, worked out again a second texture it derives from the heights, and sent that step to the GPU by itself, where the steps of a frame otherwise go together. Think of a crater that appears once, when something explodes: with `compute` one paid at every step for a ground that changed in one, and nothing on it ever slept. With the texture one paid only in the step one wrote.

**One answer more.** So the proposal was not to choose one as it was, but to give the first what it lacked. The function may now give `false`: "in this step I write nothing".

```ts
ground.compute((encoder, at) => {
  if (!boom) return false // nothing to write: the ground stays
  boom = false
  // ... the pass that digs
})
```

The function is given an `encoder`, the list where commands for the GPU are put, and in `at` the textures of the ground and the time of the step. A step in which it gives `false` runs as on a ground nobody writes. The user said yes ([decision 113](../decisions/113-one-way-to-write-the-ground-with-passes.md)), and `ground.texture`, `ground.before` and `ground.wrote()` are gone. Nobody loses anything: the version on npm, 0.2.2, is older than the ground with hills.

**Tried.** A ball of 40 cm of radius and a crate, set on a level ground 1 m high, in Chrome on the Mac, for 10 seconds of simulated time:

| The passes | At the end | A step |
| --- | --- | --- |
| none | both asleep | 0.29 ms |
| always give `false` | both asleep | 0.29 ms |
| always write, the same heights again | both awake | 0.68 ms |
| a crater 0.5 m deep under the ball after 5 s, then `false` | the ball at 0.900 m, both asleep | 0.32 ms |

The bottom of the crater is at 0.5 m and the ball has 0.4 m of radius: 0.9 m is where its center should be. And the check of chapter 152 again, a pass that lifts the whole ground 0.3 m/s: after 2 seconds the ground, which began at 1 m, is at 1.600 m, and the ball and the crate go up at 0.300 m/s, at one step a frame and at two. The times are of a single run with two bodies: they say that a step of a ground that stays costs less, not how much less on a full scene.

## What we take away

- Between two ways, before choosing, ask what the one that is right more often lacks: here, one word, `false`.
- "It works" hid a cost. A ground with passes kept every body awake, and no number showed it, because we had never looked at sleep on it.
- The engine cannot know for free whether a pass wrote: it would have to compare two textures. The one who wrote the pass knows, so the engine asks.
- A thing not yet published can be taken away at no cost. After a release it would have been a break.

## Open questions

- A step in which the passes write wakes all the bodies, also those far from the crater.
- What a step costs on a full scene, with passes that write and with passes that do not.
- A helper for the common case, that from a shader makes its *pipeline*, the shader made ready to run, and its *bind group*, the list of what it reads and writes.

## Next step

With the user: go on with the ground (digging in one part, a ground that moves sideways, its costs), or back to the order agreed before the ground, the next shape for rigid bodies after boxes, balls and capsules.
