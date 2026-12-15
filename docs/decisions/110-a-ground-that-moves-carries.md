# 110 · A ground that moves carries what lies on it

*Accepted · December 15, 2026 · The user, on Claude's proposal, after it was built and explained: the speed of the ground, which the user chose as the next thing ([chapter 151](../logbook/151-a-ground-that-carries.md)). It settles what decisions [108](./108-a-ground-given-other-heights.md) and [109](./109-a-ground-written-by-a-shader.md) left open*

**Decision:** we will take a ground that is given other heights, the same grid and size, for the same ground gone from where it was to where it is, over the step that follows; and tell each contact of a rigid body with it how far the ground under it goes in that step, so that the body is carried.

## Why

A ground given other heights was, to the engine, somewhere else all at once, with no speed. A rigid body on a ground that rose was found inside it at each step, and a body found inside something is let out slowly, so that nothing is thrown: under a swell rising 0.3 m/s, 4 bodies of 60 had their center under the ground ([chapter 150](../logbook/150-a-ground-that-waves.md)).

The engine has had, since [decision 069](./069-three-kinds-of-bodies.md), a thing that moves and is not moved: a kinematic body. Each contact with one counts how far it goes in a substep. A slope of the ground is a wall to a body ([decision 107](./107-the-slopes-of-the-ground-are-walls-to-a-body.md)): we give that wall the same, a *lift*, how far the ground under the body goes along the slope's normal in this step. It comes from a third texture, the heights of before, kept each time new ones are written: what it is now, less what it was. The contact is found where the ground was, and its point goes on by a part of the lift at each substep, to where the ground is.

Then a ground rising 0.3 m/s, 1 m/s, or sinking 0.5 m/s has a ball, a crate and a capsule on it at their distance from it to 0.2 mm, at its speed to the last digit read; when it stops they go on, as far as that speed throws them, and land; and under the swell no center is under the ground.

## Not chosen

- **A speed given by who moves the ground:** one more thing to say, and to get wrong. The engine has both grounds, and the difference is the speed.
- **Letting an overlap with the ground out at once,** in place of slowly: the body would be put on the ground with the speed of one substep, three times the ground's, and thrown.
- **The same for particles, now:** they are already put out of the ground whole at the end of each substep, and follow it within 2 to 8 mm, with a speed 5% short. Giving them the ground of each substep, a blend of the two textures, would double what they read of it.

## Consequences

- A step in which the ground moves is sent to the GPU alone, with its own ground: the shader of [decision 109](./109-a-ground-written-by-a-shader.md) now runs before each step, with the time of that step, not once for each `update`.
- A ground of another grid or another size is another ground: it carries nothing to where it is, as before.
- The ground moves up and down only: a wave that travels does not drag what lies on it sideways, as water does not.
- One texture more for a ground with hills: 12 bytes a point in place of 8.
- Every set of contacts has one number more, in a place that was empty: no more memory.

## Still open

Particles on a ground that moves, to the millimeter. A ground that moves sideways, as a belt.

## Revisit if

Sand hops on a ground that moves fast, or something on it must be dragged along.
