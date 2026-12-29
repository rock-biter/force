# 200 · The Half Step That Waits

*December 29, 2026 · 3 min read*

**In short:** On a screen at 120 Hz, half the frames show nothing new, and what moves stutters. Two showcases cured it with a number they took from inside the engine. That number is now public, `world.alpha`, and the manual says what to do with it.

## The story

**Where it came from.** The showcases made with version 0.2 are being brought to the new one. Two of them, the wooden toys and the dominoes, reached into the engine for a private field, the clock, to read one number. TypeScript had been told to look away. The user asked for the number to be part of the engine, and explained.

**What it is.** The world moves in steps of 1/60 s. A screen at 120 Hz asks for a picture every 1/120. So the first frame brings half a step: nothing to run yet, the half waits. The second brings the other half, and a step runs. The share of a step that waits is *alpha*: 0.5, then 0, then 0.5.

**What it is for.** A ball that rolls at a steady speed is somewhere new at every other frame: it stands, jumps, stands, jumps. The simulation is right and the picture is not. But we know how late the picture is, `alpha × step` seconds, and how fast the ball goes. So we draw it that much further on. It is like a clock with no hand for the seconds: if you know half a minute has gone by, you can say the time better than it shows.

**Measured.** A page gave the world frames of chosen lengths and read back where a crate and a particle at 1 m/s were. How far the picture moves for each millimeter it should:

| Frames a second | as the buffers say | drawn ahead |
| --- | --- | --- |
| 60, even | 1 | 1 |
| 60, 2 ms early and late in turn | 0 to 1.8 | 1 |
| 50 | 0.8 to 1.7 | 1 |
| 120 | 0 to 2 | 1 |
| 144 | 0 to 2.4 | 1 |

A crate that spins turns as evenly. A thousand particles left on the floor for ten seconds have no speed at all, so nothing trembles.

**The price.** Drawing ahead is a guess. A ball that fell 1 m landed at 4.3 m/s, and for a frame it was drawn 28 mm into the floor, where the simulation had it 1.4 mm in. The other way, a blend of the last two steps, never does that: it shows only what happened. But it shows it a step late, and needs the step before, which we do not keep, and our particles change row as they move. The theory page of [chapter 4](./004-the-detour.md) had only the blend.

**Something else we saw.** Until the first step runs, the row of a body on the GPU is all zeros. At 60 Hz nobody can tell; at 120 the first frame draws no body.

## What we take away

- A right simulation can look wrong: the picture has a clock of its own.
- When someone reaches into the private parts of a library, something is missing from the public ones.

## Decisions

- [133 · The time left over is public, and the renderer draws ahead](../decisions/133-the-time-left-over-is-public.md), accepted by the user.

## Open questions

- Soft bodies given as a shape have no speeds in the buffer a renderer reads: they cannot be drawn ahead.
- The demos do not use it yet. Not looked at on a real screen at 120 Hz, nor in Safari.

## Sources

- [Glenn Fiedler, Fix Your Timestep!](https://gafferongames.com/post/fix_your_timestep/), for the name `alpha` and the blend, studied in chapter 4.

## Next step

The showcases read `world.alpha` in place of the private clock, once it is in a release.
