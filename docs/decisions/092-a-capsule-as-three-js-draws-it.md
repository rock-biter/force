# 092 · A capsule as three.js draws it

*Accepted · December 7, 2026 · The user, on Claude's plan for the first new shape of [decision 091](./091-the-order-of-new-shapes.md)*

**Decision:** we will let a body be a capsule given as `{ capsule: [radius, length] }`, the two numbers three.js's `CapsuleGeometry(radius, height)` takes: the length of the straight part between the two half balls, three.js's `height`, along the body's own y axis. Inside, the engine keeps its half sizes as `(radius, length / 2 + radius, radius)`.

## Why

A box is given as `BoxGeometry` takes it, whole sizes, and a ball as `SphereGeometry`, by its radius ([decision 066](./066-a-body-says-its-shape.md)): a capsule given as `CapsuleGeometry` is drawn by the same two numbers, with no conversion. Its half sizes are those of the box around it, so the grid of the bodies, the quick test of whether two bodies are near and the grid where particles find bodies see it right with no change. The half length of its segment is the second minus the first.

## Not chosen

- **An object, `{ capsule: { radius, length } }`:** clearer to read, but unlike the box and the ball, which take a plain value.
- **The whole length, ends included:** what a capsule measures from end to end, but three.js does not take it, and a length smaller than twice the radius would make no capsule.
- **The word `height`, as three.js now names it:** a capsule lies as often as it stands, and the shape is given as two numbers with no names.
- **The axis along z or x:** three.js draws its capsule along y.

## Consequences

- A capsule is drawn with `CapsuleGeometry(radius, length)` and placed as the body is: no turn to add.
- The shaders read the radius from `half.x` and the half segment from `half.y - half.x`, for capsules only.
- A `length` of 0 is a ball that turns as a capsule does; it is allowed.
