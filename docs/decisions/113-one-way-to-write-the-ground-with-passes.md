# 113 · One way to write the ground with passes

*Accepted · December 17, 2026 · The user, on Claude's proposal, settling what [decision 111](./111-passes-of-ones-own-for-the-ground.md) left open: which of its two ways to keep ([chapter 155](../logbook/155-one-way-to-write-the-ground.md))*

**Decision:** we will keep `ground.compute(write)` as the only way to write the ground with passes of one's own, and let `write` give `false` for a step in which it writes nothing; `ground.texture`, `ground.before` and `ground.wrote()` are taken away.

## Why

Decision 111 kept two ways. The texture handed out, with `wrote`, had one thing the other had not: it cost something only when one wrote. With `compute`, the engine took every step for one in which the ground moved: it woke every rigid body, worked out again what it derives from the heights, and sent the step alone. A crater once a minute paid for a ground that moves always, and no body on it ever slept.

With `false`, a step in which nothing is written runs as on a ground nobody writes. So `compute` covers both cases, a ground that moves always and a change now and then, and it cannot give bodies the wrong speed at two steps a frame, as the texture did (decision 111). One way to learn, and the one that cannot be used wrongly. Nothing published changes: version 0.2.2 has no ground with hills.

Tried in Chrome on the Mac, a ball of 40 cm of radius and a crate on a level ground 1 m high:

| The passes | After 10 s | A step |
| --- | --- | --- |
| none | both asleep | 0.29 ms |
| always give `false` | both asleep | 0.29 ms |
| always write, the same heights | both awake | 0.68 ms |
| a crater 0.5 m deep under the ball at 5 s, then `false` | ball at 0.900 m, on the bottom, both asleep | 0.32 ms |

A ground that rises 0.3 m/s still carries both at 0.300 m/s, at one step a frame and at two. The times are of one run with two bodies: they say which is more, not how much on a full scene.

## Not chosen

- **Both ways, as before:** two things to learn, one of which is wrong for a ground that moves.
- **`compute` alone, without `false`:** bodies never sleep on a ground with passes.
- **The engine finding out by itself that nothing was written:** it would have to compare the two textures at every step, which is the cost one wants to save.

## Consequences

- Who gives `false` after adding passes to the encoder loses them: that encoder is not sent.

## Still open

A helper that makes the pipeline and the bind group from a shader. A step in which the passes write wakes all the bodies, also those far from what changed: waking only the near ones.

## Revisit if

A renderer can write a texture of ours ([decision 012](./012-renderers-read-the-gpu-buffer.md)): then handing the texture out has a use again.
