# 127 · Ropes and a Cloth on the World

*December 7, 2026 · 4 min read*

**In short:** The package `force-gpu` now has `Rope` and `Cloth`, which one makes with `new` and adds to a world, as decision 082 says. The demos of the ropes and of the cloth run on them, and look as they did. Two mistakes came out on the way: a sentence of decision 082, and a buffer our check could not read.

## The story

**Where we were.** A rope here is a chain of particles, each joined to the next by a spring: a link that pulls two particles back to the distance it rests at. A cloth is a grid of particles joined to their neighbours. [Decision 082](../decisions/082-a-cloth-and-a-rope-placed-like-a-mesh.md) said how someone who uses the engine would make them; until today the engine could not. Twelve demos of ropes, cloths and nets still ran on `heap-lab`, an old page that did it all by hand.

**What one writes.** A rope is said in one of three ways: by how many particles, by a length in meters, or from one point toward another. The page of the ropes uses the last, for each of its 100 ropes:

```ts
world.add(new Rope({ from: [x, 8, z], to: [x + 2.9, 3, z] }).pinStart())
```

The page of the cloth makes one, 140 particles across and 70 down:

```ts
world.add(new Cloth({ columns: 140, rows: 70, position, turn }).pinRow(0))
```

`pinStart` and `pinRow(0)`, the top row, hold those particles still, as if they weighed infinitely much. `position` is the middle of the cloth and `turn` a quaternion, as for a three.js mesh.

**What the world does with them.** A rope is made before it is in any world, so it does not know how large the particles will be. The world lays it out when it starts, at `await world.init()`, one diameter between neighbours. With particles of 10 cm, a rope from a point 8 m up toward one 5.8 m away is 30 particles. Its end may fall a little short of `to`, or past it. The world then makes the springs: one between neighbours along a rope, and 4, 8 or 12 for each particle of a cloth. It puts them in groups that share no particle, so that the GPU solves a whole group at once ([decision 037](../decisions/037-springs-one-by-one-in-groups.md)). Each spring keeps how much its own rope or cloth *gives*, how far it stretches when pulled: 0 is a rod.

Each particle gets a *name*, a number that never changes. Ropes and cloths take the first names, from 0, in the order they were added; loose particles come after them. A spring joins two names. But the world moves on in steps of 1/60 s, each cut into a few *substeps*. At every substep it sorts its particles by the small cube of space they are in, so that neighbours lie near each other in memory. A particle's place in the buffer, its *row*, thus changes all the time. A *register* says in which row each name is now ([decision 036](../decisions/036-names-and-a-register.md)).

**Choices the engine now makes.** Particles push each other apart with one of two sets of shaders: one for particles of a single size, one for many sizes. Both push two particles that went through each other back to the side they came from, *the side kept* ([decision 046](../decisions/046-the-side-kept.md)). Inside a cloth that is wrong: a fold that crossed another must be free to cross back, as its springs pull it. Only the shaders for sizes know which cloth a particle is in, and skip the side kept there. So a world with a rope or a cloth runs on them, and the engine chooses them by itself ([decision 088](../decisions/088-ropes-and-cloths-choose-the-shaders-for-sizes.md), the user's choice). Until now the user always said which ([decision 075](../decisions/075-one-radius-unless-sizes-are-asked-for.md)). A world with a cloth also gets 3 substeps, unless the page says otherwise ([decision 043](../decisions/043-three-substeps-for-cloths.md)), and goes over its springs 4 times in each, 3 without a cloth.

For now ropes and cloths are only added before `init`: they cannot be prepared to come in later, nor taken out of a world that runs.

**The same pages.** Their pictures look as before. After 300 steps, in a browser with no window, rounded as the old page reports:

| | lowest particle | fastest |
|---|---|---|
| ropes, `heap-lab` | 2.1 m | 1.63 m/s |
| ropes, `World` | 2.1 m | 1.63 m/s |
| cloth, `heap-lab` | 1.5 m | 1.38 m/s |
| cloth, `World` | 1.5 m | 1.35 m/s |

Close, not equal. Our guess, not tested: the world starts with its own settings. One is the *levels*, which push harder a particle with many others above it: 0.5 in the world ([chapter 113](./113-one-world.md)), 1.5 in `heap-lab`. Changing how much a spring gives now starts the scene again, since each spring keeps its own from the start.

**A wrong sentence.** The cloth's page can draw it as a surface, and the ropes' page its ropes as cylinders, as before. Decision 082 said that particle *i* of a cloth is vertex *i* of a three.js `PlaneGeometry`, "with no table between the two". That is true of the names, not of the rows of the buffer, which change at every substep. The surface finds each vertex through the register. The decision got a correction; what it decided stays.

**A buffer that read as zeros.** To check the names, a test page read the register back: all zeros. The buffer had no permission to be copied, `COPY_SRC`. WebGPU refused the copy without an exception; such an error only shows in the console, which that script does not read ([guide](../guides/buffers.md)). Now any page can copy the register. With it, three cases came out right, each with its springs near their length, found through the register:

- a cloth held by its corners, with a ball pushed into it from below, and no particle left inside;
- three ropes, one made in each way, among loose particles;
- a cloth, with a set of loose particles that comes in at the 100th step.

## What we take away

- A rope or a cloth is laid out when the world starts: only then is the size of its particles known.
- What the shaders need to know about ropes and cloths, the engine chooses, not the user.
- A renderer always goes through the register: the rows of the particles change at every substep.
- A test that sees no error may just not be listening: every script asks WebGPU for its errors.

## Next step

The curtains, tall cloths hanging side by side, and the heap they make, on `Cloth`: ten demos are left on `heap-lab`, and the page of the T-shirt.
