# 105 · A Hand That Is a Body

*December 6, 2026 · 3 min read*

**In short:** The first step toward the engine's own code and its API. An inventory of what the examples hold, a first shape for how a scene is described, and a trial of it: the yellow ball under the pointer is now a body among the others, one that the user guides. Three small changes in the shaders were enough.

## The story

**Where the engine is.** The package `force-gpu` still holds the world of the first chapters, particles that fall on a floor. The engine we built since lives in the examples. Particles, ropes and cloths are about 900 lines of a page of 4200, with 28 shaders from 9 folders, mixed with three.js and the panel. Crates and balls are apart from what draws them already. And much is there twice, once for particles and once for crates: the grid, the parameters, gravity, how a step is cut.

**What a body is, to who uses the engine.** No decision said it. The user pointed at the engines that exist: most tell apart a body that stands still, one the simulation moves, and one the user moves. We opened the guides of two, Rapier and Box2D, and both do. A body is *fixed* (*static* in Box2D): it never moves, as if its mass had no end. Or *dynamic*: gravity, contacts and pushes move it. Or *kinematic*, which we call **guided**: the user moves it, nothing in the simulation does, and the other bodies feel it. For a guided body Rapier lets the user give the place it must be in next, and works out its speed from that.

**The trial.** The yellow ball of our demos is such a body, and was a special case: four numbers among the parameters, and its own lines in the passes that push a crate, wake it and count it calm. With `?hand=body` it is one row more among the bodies, a ball with a mass of 0, which already meant "nothing moves it", and a mark, `guided`, in one of the two numbers [decision 066](../decisions/066-a-body-says-its-shape.md) left free. The page says where the ball must be after the next steps. The simulation writes where it is and the speed that takes it there. Three changes in the shaders: a guided body goes on by its speed alone, never sleeps, and has no contact with the floor. The rest is what was there: the grid finds its neighbours, a contact sees a body that moves and does not give way, and a crate asleep wakes because a neighbour moves.

**Does it need to read where the body is?** The user asked. No: only we move it, so JavaScript knows where it is, the last place it was sent to. We write that place again at every frame, with the speed, so that the small errors of the GPU do not add up. The speed is what a crate is pushed by: with a place alone the ball would be found inside the crate, with no warning.

**The numbers.** 200 crates dropped in a pile and left 900 steps, then a ball of 1 m swept through them for 12 m, in Chrome with no screen. Crates left on its path: 16 with no sweep, 6 with the old ball and 3 with the guided body at 6 m/s. No number that is not finite. And under the pointer, said the user, it works well.

**The hand was gentle.** The old ball pushed a crate out of itself at 6 m/s at most. A guided body gives way to nothing: at 12 m/s it sent 19 crates farther than 15 m, where the old ball sent 5; at 60 m/s, 117 of 200. For a body of endless mass that is plausible. We have not checked that it makes no energy: the open question of [chapter 104](./104-a-wall-and-a-ball.md).

**On the way: same color, same moment.** The day began with a new commit of three-avbd, the engine of [chapter 085](./085-two-engines-on-webgpu.md), about bodies its coloring leaves in the color of a neighbour. Ours has the case too, written in chapter 104's open questions, and the user chose not to solve it now.

## What we take away

- Three kinds of bodies, as the engines we opened have: fixed, dynamic, guided ([decision 069](../decisions/069-three-kinds-of-bodies.md)).
- A guided body is a body with a mass of 0 and a speed that is given: the solver did not change.
- What only the user moves need not be read back from the GPU.
- A special case in every pass became a row of data.
- A demo's manners, a push of 6 m/s at most, were in the special case: a body has none.

## Open questions

- The ball grows from nothing, and its growth reaches the contacts as a larger ball, not as a speed.
- The pages with particles still have the old ball: particles must meet a guided body too.
- Not tried in Safari or on a phone.
- The API is a sketch: a world with room for so many bodies, `world.body(...)` that gives back a handle, commands gathered and applied at the next step. Nothing of it is decided but the three kinds.

## Sources

- [Rapier, JavaScript guide: Rigid-bodies](https://rapier.rs/docs/user_guides/javascript/rigid_bodies): the four types, `setNextKinematicTranslation`, forces and impulses.
- [Box2D, Simulation](https://box2d.org/documentation/md_simulation.html): static, kinematic and dynamic bodies; the warning against setting a transform by hand.
- [three-avbd](https://github.com/sbobyn/three-avbd), commit `8a6fa99`.

## Next step

The skeleton in `src`: a world, its bodies, and the guided body as the first thing the API can do.
