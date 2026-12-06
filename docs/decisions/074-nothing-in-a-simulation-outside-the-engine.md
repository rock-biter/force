# 074 · Nothing in a simulation outside the engine

*Accepted · December 6, 2026 · The user, while the ball of the pointer was taken out of the shaders ([chapter 110](../logbook/110-nothing-outside-the-engine.md))*

**Decision:** we will let nothing act on a simulation that is not a thing the engine knows: a particle, a rigid body, a wall, or something else the engine itself handles. What a page wants to push with, it adds as one of those.

## Why

The yellow ball under the pointer was written into the shaders twice, once for the rigid bodies and once for the particles, with its own buffer, its own lines and its own rules for who wakes. Someone who installs the package could not have made it: it was not in the API, it was in the engine's code. As a kinematic body ([decision 069](./069-three-kinds-of-bodies.md)) it is three lines of a page, and it meets particles and bodies by the rules every body follows.

## Not chosen

- **A pointer as a feature of the engine:** one shape, one use, and every other thing a user wants to push with would ask for the same.
- **Keeping the ball for the particles only:** cheaper, since a page with particles alone would need no pass of the bodies; but two ways to push, and one of them outside the API.

## Consequences

- Every page with particles runs the passes of the bodies, even for one body. What that costs is not measured yet.
- The particles' shaders lost the ball: a buffer, a struct and a block of lines in each of three.
- The grid where particles find bodies had to take a large body, and one that moves fast.
- A demo can only show what the API can do: a missing feature shows as a missing demo, not as a line in a shader.

## Still open

The hand that drags a cloth, which holds particles through a buffer the page writes: it must become something the engine handles. Skipping the passes of the bodies that have nothing to do when no body is dynamic.

## Revisit if

The cost of the bodies' passes on a page of particles alone is too much for a phone.
