# 092 · A Hand on the Pile

*December 4, 2026 · 2 min read*

**In short:** The crates sleep when at rest, and nothing from outside could wake them. Now a ball follows the pointer over the floor, pushes the crates it meets and wakes those asleep: the pile can be touched.

## The story

**What was missing.** [Chapter 090](./090-what-a-step-costs.md) put crates at rest to sleep: a crate asleep is not solved, and to its neighbours it is like the ground. It wakes when a crate near it stirs. But a pile all asleep has no crate that stirs, and a page one cannot touch is half a page. The pages of the particles have a yellow ball under the pointer ([chapter 031](./031-the-yellow-ball.md)): the crates now have it too.

**The ball.** Its center is on the floor, under the pointer, while the mouse hovers with no button down; dragging still turns the camera. As for the particles, it does not jump to the pointer: at each step it covers a fifth of the way, at 8 m/s at most, and it grows from nothing, so that it pushes and does not throw.

**The push.** The ball is not a body the solver knows. At the start of each substep a crate finds the point of itself nearest to the ball's center; if that point is inside the ball, the crate gets a push there, straight out of the ball, as large as it takes to leave in 6 substeps, 6 m/s at most. A push at a point, away from the crate's center, also turns it: a crate caught by a corner spins away. The contacts between crates do the rest.

**Waking.** A crate the ball touches, or is within 10 cm of, counts as one that moves for real: it is awake, and so are the crates within 7 neighbours of it, as [decision 060](../decisions/060-what-is-at-rest-sleeps.md) has it. Tried with no screen: a pile of 400 all asleep, a ball put in its middle: one step later 325 crates are awake, and the pile closes again around it with no pair more than 1 cm into another. A tower of 30 asleep with the ball at its foot: all awake, and down.

## What we take away

- What sleeps needs something that wakes it from outside, or it sleeps for good.
- A push at a point moves a body and turns it: the same push, two effects.
- A hand need not be a body of the solver: a push before the solve is enough, and the solver settles the rest.

## Open questions

- The ball is not solved with the crates: a crate can be seen a little way into it while it is pushed out, and nothing pushes the ball back.
- A mouse only: a finger on a phone turns the camera.
- Seen in pictures taken with no screen and a pointer moved by script, not by hand: the user's eye is the test.

## Sources

- None new.

## Next step

Our particles and the crates together, as [decision 053](../decisions/053-rigid-bodies-as-blocks-after-the-particles.md) wants: grains on a crate, a crate on grains.
