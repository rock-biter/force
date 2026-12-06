# 105 · A Hand That Is a Body

*December 6, 2026 · 3 min read*

**In short:** The first step toward the engine's own code and its API. An inventory of what the examples hold, a first shape for how a scene is described, and a trial of it: the yellow ball under the pointer is now a body among the others, a *kinematic* one, moved from outside the simulation. Three small changes in the shaders were enough.

## The story

**Where the engine is.** The package `force-gpu` still holds the world of the first chapters, particles that fall on a floor. The engine we built since lives in the examples. Particles, ropes and cloths are about 900 lines of JavaScript in a page of 4200, and 28 shaders from 9 folders, mixed with three.js and the panel of sliders. The code of crates and balls is already apart from the code that draws them. And much is there twice, once for particles and once for crates: the grid of cells where each finds what is near it, the parameters, gravity, into how many smaller steps a step is cut.

**What a body is, to who uses the engine.** No decision said it. The user pointed at the engines that exist: most tell apart a body that stands still, one the simulation moves, and one the user moves. We opened the guides of two, Rapier and Box2D, and both do. A body is *fixed* (*static* in Box2D): it never moves, as if its mass had no end. Or *dynamic*: gravity, contacts and pushes move it. Or **kinematic**: who uses the engine moves it, nothing in the simulation does, and the other bodies feel it. For a kinematic body Rapier lets the user give the place it must be in next, and works out its speed from that. We called it *guided* at first, in the code too; the user chose the name the other engines use.

**The trial.** The yellow ball of our demos is such a body, and was a special case: four numbers among the parameters, and its own lines in three passes, the shaders launched one after the other in a step: the one that pushes a crate, and those that decide whether a crate at rest sleeps, left out of the work until something wakes it. With `?hand=body` it is one row more among the bodies. A ball with a mass of 0: a mass with no end cannot be written, so in our code 0 stands for it, and already meant "nothing moves it". And a mark, `kinematic`, in one of the two numbers left free in a body's 96 bytes ([decision 066](../decisions/066-a-body-says-its-shape.md)). The page says where the ball must be after the next steps. The simulation, in JavaScript, works out the speed that takes it there, and writes it in the row with where the ball is now. Three changes in the shaders: a kinematic body goes on by its speed alone, never sleeps, and has no contact with the floor. The rest is what was there: the grid finds its neighbours, a contact sees a body that moves and does not give way, and a crate asleep wakes because a neighbour moves.

**Must a kinematic body be read back from the GPU, to know where it is?** The user asked. No: only we move it, so JavaScript knows where it is, the last place it was sent to. We write that place again at every frame, with the speed, so that the small errors of the GPU do not add up. The speed is what a crate is pushed by: with a place alone the ball would be found inside the crate, with no warning.

**The numbers.** 200 crates dropped in a pile and left 900 steps, then a ball of 1 m of radius swept through them for 12 m, in a Chrome with no window. Crates left on its path, the fewer the better: 16 with no sweep, and at 6 m/s 6 with the old ball and 3 with the kinematic body. No NaN, a number that is not one, in any run. One run each: a second run of the kinematic body left 1, so two runs of the same scene do not end the same. And under the pointer, said the user, it works well.

**The hand was gentle.** The old ball pushed out a crate it was in, and never faster than 6 m/s. A kinematic body gives way to nothing: at 12 m/s it sent 19 crates farther than 15 m from the middle of the pile, where the old ball sent 5; at 60 m/s, 117 of 200. For a body of endless mass that is plausible. We have not checked that it makes no energy: the open question of [chapter 104](./104-a-wall-and-a-ball.md).

**On the way: same color, same moment.** The day began with a new commit of three-avbd, the engine of [chapter 085](./085-two-engines-on-webgpu.md). Bodies that touch are solved in turns, in groups called colors, so that no two neighbours are solved at the same moment; the commit is about bodies that end in the color of a neighbour all the same. Ours has the case too, written in chapter 104's open questions, and the user chose not to solve it now.

## What we take away

- Three kinds of bodies, as the engines we opened have: fixed, dynamic, kinematic ([decision 069](../decisions/069-three-kinds-of-bodies.md)).
- A kinematic body is a body with a mass of 0 and a speed that is given: the solver, the pass that works out where each body goes, did not change.
- What only we move need not be read back from the GPU.
- A special case in every pass became a row of data.
- The gentle push of the demo, 6 m/s at most, lived in the special case: a kinematic body has no such limit.

## Open questions

- The ball grows from nothing. A contact sees a ball that is larger all at once, not a surface that comes at a speed.
- The pages with particles still have the old ball: particles must meet a kinematic body too.
- Not tried in Safari or on a phone.
- The API is a sketch: a world with room for so many bodies, `world.body(...)` that gives back a handle, an object to command the body through, commands gathered and applied at the next step. Nothing of it is decided but the three kinds.

## Sources

- [Rapier, JavaScript guide: Rigid-bodies](https://rapier.rs/docs/user_guides/javascript/rigid_bodies): its types of body, two of them kinematic, `setNextKinematicTranslation`, forces and impulses.
- [Box2D, Simulation](https://box2d.org/documentation/md_simulation.html): static, kinematic and dynamic bodies; the warning against setting a transform by hand.
- [three-avbd](https://github.com/sbobyn/three-avbd), commit `8a6fa99`.

## Next step

The skeleton in `src`: a world, its bodies, and the kinematic body as the first thing the API can do.
