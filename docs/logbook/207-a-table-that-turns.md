# 207 · A Table That Turns

*December 31, 2026 · 4 min read*

**In short:** A body that the page moves can now turn too, and what lies on it goes round with it. The first example threw its crates off too soon. The fault was old and had nothing to do with turning: on most screens, everything the page moved went by jerks. Both are done.

## The story

**What was asked.** The user sent [a video](https://x.com/1w7g0/status/2138094573557780555) of a character whose soft parts sway as the chest moves and leans, and asked if FORCE can do that. The soft parts, yes: two jelly balls held by a box swing when the box moves, flatten against a plate, and come back to within 0.2 mm of where they were. But the box could not lean. A *kinematic* body, one that the page moves and nothing else does, had only `moveTo`, a place. There was no way to say how it is turned.

**A small change.** The engine takes a kinematic body where the page says by giving it a speed. Now there is `turnTo`, which gives it a *spin* as well, how fast it turns and around which line. Most of the engine was ready: particles, soft bodies and joints already read the spin of what they touch, because a falling crate has one. Four places in the shaders took for granted that a kinematic body has none, and those we changed.

**Against a pencil.** What a turning thing does is in school books, so we could check it:

| | on paper | in the engine |
| --- | --- | --- |
| the fastest a table can turn and keep a crate 1 m from its middle, friction 0.5 | 2.21 rad/s | holds at 2.1, loses it at 2.3 |
| a weight hung 1 m under the end of an arm 1 m long, at 2 rad/s: how far from the middle it swings | 1.529 m | 1.530 m |
| a table that tips slowly: when a crate starts to slide | 26.6° | at 28.4° it has slid 2 cm |
| a ball hit by a blade at 9 m/s, bounce 0.5 | 13.5 m/s | 13.4 m/s |

(A *radian* a second, rad/s, is a turn in 6.3 seconds. Friction 0.5: the table can pull a crate sideways with half its weight at most. Bounce 0.5: the two part at half the speed they met at.) A blade that turns in sand stays out of the grains as well as one that stands still, and a rope's end and a jelly's foot stay where they are on the body that turns.

**A crate left asleep.** One more old fault came out on the way. A platform slower than 3 cm/s slid away under its crate: the engine stops working on what moves less than that, it lets it *sleep*, and it took the platform itself for a thing at rest. A body that the page moves is now never at rest while it is on its way.

**The crates that fell.** Then we made the example for the manual, a round table with eighteen crates, turning at 1.5 rad/s. By the pencil the outer ones, 1.3 m from the middle, hold up to 1.9. At least six of the nine outer ones were on the floor.

**Frames and steps.** The world moves in steps of 1/60 of a second, and a screen draws frames when it can. The two never keep quite the same pace. On a screen at 90 frames a second a frame runs one step, or none; at 50, one or two; at 60, mostly one, but when a frame comes a little early it runs none, and the next runs two. `moveTo` said: be there at the end of the steps of this frame. So at 90 a platform told to go at 2 meters a second covered the way of two frames in one step, then that of one frame in the next:

| frames a second | the platform went at | the crate on it, after 8 s |
| --- | --- | --- |
| in step with the world | 2.00 m/s | in its place |
| 60, each up to 2 ms early or late | 1.0 to 4.0 | 2.5 cm off |
| 50 | 1.2 to 2.4 | fell off the front |
| 90 | 1.3 to 2.7 | fell off the back |
| 144 | 1.7 to 2.5 | at the back edge, 1.4 m behind |

Friction can only pull so hard, so at each jerk the crate slips. And it does not even out: friction brings the crate to the speed the platform has most of the time, not to the mean of its speeds. Our tests never saw it, because they run one step at a time.

**Where it must be now.** The page says where the body is at the moment of the frame. The steps end a little before that moment, by the piece of time that waits for the next step. So the body goes only the part of the way that the steps cover, and the rest later. If the page asks for a steady speed, the speed is steady: 2.00 at every rate in the table, and the crate stays. So do the eighteen on the table. A page that [draws ahead](./200-the-half-step-that-waits.md) by that same piece of time sees the platform where it put it.

## What we take away

- Tests that run one step at a time do not see what happens between frames. Try with frames that come late.
- An example for the manual is a test too: this one found the fault that our checks had missed.
- When the result is wrong by the pencil, stop there, also if the picture looks good.
- One number that is not a number, given once to `moveTo`, would have stayed in the body for good. Whoever read this chapter first found it; now it is refused.

## Decisions

- [138 · A kinematic body turns, and goes at one speed](../decisions/138-a-kinematic-body-turns.md), accepted.

## Open questions

- A tower of 14 crates on a platform at 1 cm/s: the lower ones follow, those from the eighth up sleep, because what moves keeps awake only the seven nearest, and it leans back.
- A ground whose heights the page changes at every frame may go by jerks in the same way. We have not looked.
- For the character of the video three things are missing: the bones of a model as bodies, the skin where soft and hard meet, and a soft part that starts already hanging.

## Sources

- The code: [`bodies.ts`](../../src/bodies.ts), `prepare`, and [`bodies.wgsl`](../../src/shaders/bodies.wgsl), `begin`.
- [A table that turns](../../examples/docs/live/turntable/), the example. [Rigid bodies](../manual/rigid-bodies.md#turning-it) in the manual.
- [The post with the video](https://x.com/1w7g0/status/2138094573557780555): "FEM soft tissue sims for my characters. Offline for now".

## Next step

A character with soft parts that moves its head, or another demo: to choose with the user.
