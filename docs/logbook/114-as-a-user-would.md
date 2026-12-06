# 114 · As a User Would

*December 6, 2026 · 3 min read*

**In short:** The seven demos of rigid bodies, crates and balls that fall, pile up and are shot at, now use the package `force-gpu` as someone who installs it would: they add bodies to a world and call it at every frame, and touch nothing of its inside. The world got four things they needed. A tower and a slope gave the same numbers as before, to the last digit.

## The story

**What the user asked.** Every demo written as a user of the package would write it. Until today the demos of rigid bodies, the crates and balls that turn and pile up without bending, called the inside of the engine: they made its buffers, the blocks of memory on the GPU where the bodies are kept, and wrote the numbers of each body in them by hand. A demo that does so shows what we can do with the engine, not what a user can ([decision 077](../decisions/077-demos-as-a-user-would-write-them.md)).

**Two families.** The demos are 26 pages. Seven are of rigid bodies alone and share one file of code; nineteen are of particles, ropes and cloths and share another, of 3200 lines. We began with the seven. The `World` of the package ([chapter 113](./113-one-world.md)) already let a page add bodies and run steps of 1/60 of a second. The seven needed more. We listed four things, three to add to the world's API, what a user of the package can call, and one to leave out, and the user said yes to each.

**Start again.** `world.clear()` takes every body away, and the page adds the scene again. The other way was a new world at every restart, which compiles the shaders, the programs the GPU runs, each time.

**Rehearse.** Where two bodies touch, the engine keeps a *contact*, which remembers from one step to the next the force it must hold. A tower built with its crates already touching starts with contacts that remember nothing, and sinks for a moment. The demos had a cure: run 20 steps, putting the crates back where they began after each, so that only the contacts learn. It is now `world.rehearse()`, which a page calls once its scene is added.

**Change while it runs.** `world.set({ friction, rolling, gravity })`, for the sliders: `rolling` is how much a ball resists rolling. With it, how a step is cut into smaller ones became options of the world; a world made without them cuts a step as the demos did.

**Not the tools.** The page could also print the contacts of one crate and time each shader. Those are our tools, not a user's: they left the page. When we need them they come back as a page of their own, which may read the inside.

**What the page found.** Written with the API alone, the page asked for two things we had not listed, and did a third in a simpler way. A wall is shot at with balls, 24 at most: when all are out, the oldest is shot again, and the page did it by writing over its numbers. Now a ball is added to the world when it is shot, and the oldest is made again with `body.reset()`, a new command. Crates dropped one by one used to wait hidden under the floor, as bodies that never move: now each is added when its turn comes, which the world could already do. And a body thrown had one more number set by hand, how fast it was going up a moment before, so that the engine did not take it for a body at rest, which it may put to sleep: the engine now writes it from the velocity.

**The ball, twice.** The user tried the pages and saw the ball under the pointer drawn twice: as the yellow half ball the page draws, and as a whole ball. That ball, the hand, is a body like the others now, a *kinematic* one, which the page moves and nothing else does ([decision 069](../decisions/069-three-kinds-of-bodies.md)), and the code that draws the bodies drew it too. That code can now leave the kinematic bodies out.

**The same?** Five of the pages ran in a browser with no window before and after, for a set number of steps, and sent to a small program of ours where every body was and how fast it went. On the wall, a ball was shot by the page itself after 60 steps. A tower after 300 steps and a slope with balls that roll after 200: the same to the last digit. A wall at rest after 150: 2 mm apart at most, which we cannot explain. The one difference we know of: before, the 24 balls waited far away in the same world from the start. Piles, and a wall that is shot, came out meters apart; but two runs of the new code alone differ as much on a pile and on the wall that is shot, so there the numbers do not say.

## What we take away

- A demo written with the API alone is a list of what the API lacks: three things we expected, and two we did not.
- What a page did by writing numbers over other numbers became a call with a name: `reset`, `rehearse`, `clear`.
- A scene that repeats to the last digit can prove that code moved without changing; one that does not can only show nothing gone wrong in plain sight.

## Open questions

- The 2 mm of the wall at rest.
- Dropped one by one, the crates are added after the hand. A contact is kept by the body added first of the two, which has room for 20 neighbours: a hand among more than 20 crates would let some through ([chapter 107](./107-a-world-of-bodies.md)).
- Not run with no window: crates one by one, shots by a click, and two of the seven pages. Not tried in Safari or on a phone.
- The nineteen pages of particles, ropes and cloths.

## Sources

- None new.

## Next step

The demos of loose particles, written with the world.
