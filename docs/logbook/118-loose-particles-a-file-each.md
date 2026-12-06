# 118 · Loose Particles, a File Each

*December 7, 2026 · 4 min read*

**In short:** Six more demos, those of particles that are not tied to each other, now have a file of their own and use the package `force-gpu` as someone who installs it would. The world got what they needed: settings for how the particles are solved, walls that can turn, a buffer of their speeds. And the first runs gave a likely cause for a fault we had left open: the particles that crates threw far away were much lighter than the crates.

## The story

**Where we were.** Seven demos of rigid bodies, the crates and balls that pile up without bending, each had its own file ([chapter 115](./115-a-file-for-each-demo.md)). The nineteen demos of particles, the small spheres that heaps, ropes and cloths are made of, were still one file of 3200 lines. Six of them are of loose particles: a heap in a box, a box that tilts, particles of many sizes, particles with crates, with crates and balls, and a pull toward a point. Twelve are ropes, cloths and nets: before them the user has to decide how the API says a rope or a cloth. The last is a page about ways of drawing.

**What the world lacked.** The `World` of the package holds bodies and particles and moves them on, step after step. For these six it needed four things, which the user had agreed to. To *solve* the particles is to move apart those that overlap, a few times over in each step.

- **How the particles are solved, while it runs:** `world.particles.set({ friction, rest, rounds, levels })`, for the sliders: how much they rub, whether one that friction would hold stays still, how many times they are moved apart, and how much harder those with others above them push. With it, `world.set({ substeps })`: into how many smaller steps a step is cut, for bodies and particles together.
- **Walls that turn:** `world.particles.setWalls(planes)`. A wall is a plane; for the box that tilts, the page works out the planes as the box is turned and gives them again.
- **The speeds:** `world.particles.velocityBuffer`, next to the buffer of where they are, the block of memory on the GPU that a renderer draws from. For our test, in which a page runs in a browser with no window and sends its numbers to a program of ours; and for who wants to draw by speed.
- **A name:** one word, `set`, would have meant two things, giving the particles of a scene and changing a setting. Now a scene is given with `reset`, and `set` changes settings.

**The box that tilts has no ground.** A world has a ground only if given one ([decision 079](../decisions/079-a-ground-one-adds.md)), and that ground is level. In the box that tilts the floor turns with the walls: so that world has no ground, and the floor is one of the five planes of the box.

**Small ones in the air.** The first run of the demo with many sizes had a number that was wrong: the lowest particle was 10 cm up, the radius of the largest, and the smallest has a radius of 5 cm. Every small particle hung over the ground. The cause was in the shader where particles and bodies meet: a line of code there keeps a particle from being pushed through the ground by a body lying on it, by holding it no lower than one radius, the largest. With one size it is right. A world with sizes now leaves that line out, and the lowest particle is at 4.8 cm, 2 mm under its radius: by how much particles under a heap sink into the ground we did not look.

**Thrown away.** Since [chapter 113](./113-one-world.md) we had an open fault: when a heap of particles and crates met, some particles flew off, to 18 m. Here it came back, worse: in the demo of particles and crates, after 240 steps the farthest particle was 42 m away, going at 18 m/s; in the pull toward a point, the cloud that should stay around the point, which is 6 m up, went from 10 m under the floor's height to 24 m up. The old pages, on the same code of the engine, threw far less: the old page of the point kept its cloud between 3 and 12 m up, and that of the crates had its farthest particle at 14 m. So we ran old and new side by side and looked for what differs. Two things. The old pages give each particle a mass between 1 and 100 kg, by chance: it is why their particles go from blue to red. Ours were all 1 kg. And the old pages let no particle go faster than 12 m/s; our world had 18.

**Why the mass matters.** When two things overlap, the engine moves them apart, each by a share: the lighter moves more. A crate of 30 kg on a particle of 1 kg moves the particle by almost all the overlap, in one small step, and a large move in a small time is a high speed. With masses from 1 to 100 kg and the limit at 12 m/s, the cloud around the point stays between 3.9 and 10.6 m up, and the farthest particle is at 23 m in the demo with crates and at 11 m in the one with crates and balls. We changed the two things together, and did not try each alone: which of them does how much, we cannot say.

**The look, put back.** The first version of the six drew them on the stage made for the crates: a darker background, a floor of its own, another camera. The user saw it at once, and asked why they looked different. No reason but ours: it was the stage at hand. The look of before, a light background, the floor drawn as large as the box, the same camera, the colors by mass, is now a stage of its own in the folder the demos share, and each demo asks for it in one line.

**What the new demos lost.** The menus of the shadows and of the ways of drawing, which were off unless one turned them on. The time of a step on the GPU, in the panel: a tool, and tools stay out of demos ([decision 077](../decisions/077-demos-as-a-user-would-write-them.md)). The choice among three ranges of masses. A ball that follows a finger on a phone: the ball that the demos share follows the mouse only.

**Where the old file went.** It is `examples/heap-lab/main.ts` now, since the heap needed the name `main.ts` in its own folder. The twelve pages of ropes, cloths and nets still run on it, and so does a page about the ways of drawing, which we did not move: it is not about physics.

## What we take away

- A fault kept open for five chapters showed with one kind of scene: light particles under heavy bodies. Running old and new side by side is what found it.
- When a new page misbehaves and an old one does not, on the same engine, list every number the two give it.
- A line written for one radius is wrong the day there are two.
- A default hides a choice: nobody had chosen 1 kg.
- How a demo looks is part of the demo: changing it is a choice to ask about, not a detail of a move.

## Open questions

- The page made with the world alone, of chapter 113, still has particles of 1 kg: not run again.
- Light particles under heavy bodies are still thrown. A limit on the speed hides it; what the engine should do is not decided.
- With sizes, a body lying on small particles can push them through the ground.
- Not tried: a million particles, Safari, a phone. Nothing was looked at on a screen by us; the user tried the six pages.

## Sources

- None new.

## Next step

How one says a rope, a cloth and a net to the world: a decision, before their twelve demos.
