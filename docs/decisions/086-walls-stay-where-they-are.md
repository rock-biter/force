# 086 · Walls stay where they are

*Accepted · December 7, 2026 · The user, after a wall that moved sank into the crates it pressed ([chapter 122](../logbook/122-walls-that-bodies-meet.md)), in place of [decision 085](./085-a-wall-travels-where-it-is-told.md)*

**Decision:** we will keep walls still: a wall is made where it will stay, its normal and its constant are read once, when the world starts, and they cannot be changed after. Walls are there to keep a simulation inside an area, not to move what is in it: what moves is a body. The ground is the one thing of this kind that will change, when it holds heights. The demo of the box that tilts, whose walls turned, goes.

## Why

A wall that moved had no speed, and sank into the crates it pressed ([chapter 122](../logbook/122-walls-that-bodies-meet.md)); making it travel with a speed, as a kinematic body does, was proposed ([decision 085](./085-a-wall-travels-where-it-is-told.md)). The user saw that walls are not for that: they set the limits of a scene. Something that pushes is a kinematic body, which already pushes at its speed. The box that tilts served to test walls that turn, in the days of the particles; with walls still, it has nothing left to show that the heap does not.

## Not chosen

- **Walls that travel where they are told** ([decision 085](./085-a-wall-travels-where-it-is-told.md)): a second kind of thing that moves, beside the kinematic body.
- **Walls that jump, as in [decision 084](./084-walls-as-things-met-by-bodies-and-particles.md):** what sank into the crates.

## Consequences

- The fields of `Wall` are read only. The world writes the walls on the GPU when it starts, and no more: it no longer compares them before every step, and the shader no longer finds the contacts with them again when they move.
- A box that turns is made of fixed or kinematic bodies, not of walls.
- The page `examples/tilted-box` and its card on the site go; the chapters that told it stay.

## Still open

A wall that moves will be made of rigid bodies. A long one, longer than a body can be, perhaps as a group of bodies joined together: to see when a scene needs it.

## Revisit if

A game needs a limit that moves: then a kinematic body, or this decision again.
