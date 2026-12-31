# 069 · Three kinds of bodies, and a kinematic one is a row

*Accepted · December 6, 2026 · The user, on Claude's proposal, after trying the ball of the pointer as a kinematic body ([chapter 105](../logbook/105-a-hand-that-is-a-body.md))*

**Decision:** we will tell three kinds of bodies apart, fixed, dynamic and kinematic, and keep a kinematic body as a row among the others, with a mass of 0 and a mark: who uses the engine says where it must be after the next steps, the engine writes where it is and the speed that takes it there, and the passes move it by that speed and by nothing else.

## Why

The engines we opened, Rapier and Box2D, tell the three apart, and whoever comes from one expects them. A *fixed* body never moves. A *dynamic* one is moved by the simulation. A *kinematic* one is moved by the user, and the others feel it. Our ball under the pointer was a kinematic body written as a special case: four numbers among the parameters and lines of its own in three passes. As a row it took three changes in the shaders, and none in the solver: a mass of 0 already meant that nothing moves a body, and a contact already reads how far the other has moved in the substep. In a pile of 200 crates it cleared its path as the old ball did, 3 crates left against 6, with no number that is not finite.

## Not chosen

- **The ball as a special case:** one more for each thing the user moves, in every pass.
- **A place alone, with no speed:** a teleport. The crate finds the ball inside it, and is not pushed by how fast it came. Box2D warns against it.
- **Reading the body back to know where it is:** it waits for the GPU, and is not needed: only the user moves it.
- **A speed alone, given by the user** (Rapier's second kind of kinematic body): the place on the GPU would drift from the one the user means. It may be added.

## Consequences

- A kinematic body takes a row, a place in the grid and up to 20 neighbours, as any body.
- Its name is the one other engines use. We called it *guided* at first, on the same day; the user chose *kinematic*, in the code and in the API to come.
- It never sleeps, and has no contact with the floor.
- It gives way to nothing: a fast one throws what it meets. The gentle push of the old ball, 6 m/s at most, is gone, and a page that wants it must move the body slowly.
- The engine keeps, in JavaScript, where each kinematic body is.

## Still open

A body that changes size, whose growth is not a speed to its contacts. Kinematic bodies among particles. A kinematic body that turns ([decision 138](./138-a-kinematic-body-turns.md)). How bodies are taken away. How the API names a body and adds it is [decision 070](./070-a-body-as-who-uses-the-engine-says-it.md).

## Revisit if

A kinematic body must be stopped by something, as a character by a wall, or the fast blow of [chapter 104](../logbook/104-a-wall-and-a-ball.md) turns out to make energy here too.
