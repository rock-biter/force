# 133 · The time left over is public, and the renderer draws ahead

*Accepted · December 29, 2026 · The user, who had asked for the number after two showcases read it from a private field; the name and the way to draw with it were proposed by Claude ([chapter 200](../logbook/200-the-half-step-that-waits.md))*

**Decision:** we will give the share of a step not simulated yet as `world.alpha`, and leave to the renderer to draw things ahead by their speed × `world.alpha × world.step`.

## Why

A [fixed step](./005-fixed-timestep.md) and a screen at 120 Hz do not beat together: every other frame runs no step, and what moves stutters ([the theory](../topics/fixed-timestep.md#render-interpolation)). Decision 005 left open who cures it. Two showcases already did, with the engine's speeds, reading `world.clock.alpha`, a private field, through a cast: a change inside the engine would have broken them with no error.

Measured: at 120 Hz a crate at 1 m/s is drawn 0 or 2 mm on for each mm it should; drawn ahead, 1.

## Not chosen

- **A blend of the last two steps, made by the engine.** It never goes past a surface. But it is a step late, wants every buffer twice, and the particles change row at each substep: each would have to find its row of before.
- **The clock itself, `world.clock`.** It has `advance`, which would let a page move the time without the world. One number is enough.
- **The seconds, `world.ahead`,** in place of the share: one product less to write. `alpha` is the name it has in Fiedler's article, and it serves who blends too.

## Consequences

- What is about to hit is drawn past the surface for a frame: 28 mm for a ball that lands at 4.3 m/s.
- `world.particles.set` has an `alpha` too, about masses. The manual says so in both places.
- Whoever draws has to write it: the demos do not yet.

## Still open

- Soft bodies given as a `shape`: `world.softBuffer` has no speeds, so they cannot be drawn ahead.
