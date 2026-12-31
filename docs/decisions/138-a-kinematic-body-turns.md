# 138 · A kinematic body turns, and goes at one speed

*Accepted · December 31, 2026 · The user, on Claude's proposal, after [chapter 207](../logbook/207-a-table-that-turns.md)*

**Decision:** we will turn a kinematic body with `body.turnTo(turn)`, a method of its own beside `moveTo`, and take both as where the body must be *now*, at the moment of the frame, not at the end of the steps the frame runs.

## Why

[Decision 069](./069-three-kinds-of-bodies.md) left open a kinematic body that turns. Without it there is no turntable, no mill, no door moved by hand, and no character whose chest leans forward.

The second half cures a fault. A frame runs 0, 1 or 2 steps of 1/60 s. `moveTo` covered the whole way since the last step in the steps of its own frame, so a platform told to go at 2 m/s went at 1.3 or 2.7 on a screen at 90 Hz, and at 1 to 4 on one at 60 Hz whose frames are 2 ms early or late. At 90 Hz a crate on it fell off the back, at 50 off the front. Now the body covers only the part of the way the steps cover, and the rest with the next: 2.00 at every rate, and the crate stays where it is.

## Not chosen

- **One call for the place and the turn,** as Jolt and Box2D have; Rapier has two. With one, a table that only turns must say its place again at every frame. All three ask for where the body is after a time step, and leave it to the caller to deal with frames and steps that do not keep one pace *(read in their code, not run)*.
- **`spinAt(speed)`,** a speed in place of a turn: the page and the GPU would drift apart, as decision 069 says of a move.
- **The kinematic body ahead of the others,** at the moment of the frame, while they wait for the next step: what lies on it would see it jump.

## Consequences

- It turns about its center, the short way, so it must have less than half a turn to go: at 30 frames a second or more, under 10 turns a second is safe.
- What is not a number is refused, in `moveTo` and `place` too: the place is now worked out from the one before, and one bad number would stay for good.
- After `update`, the body in the buffer is up to a step behind where it was told, as all the others are. A page that draws ahead with [`world.alpha`](./133-the-time-left-over-is-public.md) sees it where it said, in a frame that ran a step; in one that ran none, as near as its last speed says.
- `world.run(n)` ends at the moment of its last step, so there nothing changes.
- A kinematic body on its way never counts as at rest, however slow. Under 3 cm/s it used to slide away from under a crate that slept.

## Still open

- A turn about a point that is not the center, a door about its hinges: the page works out both the place and the turn, and between two frames the body goes straight and not along the arc.
- On a platform slower than 3 cm/s a tower of more than about seven crates still leans back: the top ones sleep.
