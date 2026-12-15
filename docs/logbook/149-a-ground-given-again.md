# 149 · A Ground Given Again

*December 15, 2026 · 4 min read*

**In short:** A ground with hills can now be given other heights, another grid or another size while the world runs, with `ground.update`: what is under the new ground is put back on it, and a body that was at rest and no longer worked out, *asleep*, wakes. The ground carries nothing: it gives no speed to what lies on it. The demo loads any image as its ground. Given from the CPU, it costs about 1 ms a step up to 257 × 257 points: right for an image or a slider, not for a large ground moved at every frame. For that, a shader must write the heights: half of that road is built.

## The story

**What the user asked.** With crates, balls, capsules and particles all on a ground with hills ([chapter 148](./148-a-crate-on-a-ridge.md)), we sat down to talk of how large a ground can be. The user answered with a list, "only ideas": a ground whose size and fineness are set freely; a texture that can be changed; in the demo, an image loaded as the ground, of any size; and one day a ground dug and raised as bodies move on it, and places too large for one ground. For now, simple.

**How large, today.** A ground is a grid of heights, kept on the GPU in two textures of one number a point: 8 MB at 1025 × 1025 points, 134 MB at 4097. What limits it sooner is how fine it is against what lies on it. A thing looks for the ground only in the squares of the grid nearest to it: a particle in 3 along x and 3 along z, 9 squares, which is enough while a square is as wide as the particle's radius at least; a finer ground is refused. Reading the code for this, we found that a rigid ball looked in 9 squares too, and nothing refused a ball wider than they are: on squares of 25 cm, a ball of 1 m of radius could miss a bump on its far side. Now a rigid body looks in 6 along each way, enough for a radius of two squares; a wider one is still not refused.

**The question that changed the plan.** We proposed `ground.update(heights)`: numbers from JavaScript, written on the GPU. The user asked what it costs, whether it could run at every frame, with a noise moving the ground, and whether that should not live on the GPU alone. It should. From the CPU, each change copies the numbers and sends them to the first texture. The second texture is derived from the first: for each point the highest height near it, which tells a particle in the air that it has nothing to look for. We timed a ground made to wave by a formula in JavaScript, a sine, at every step, with 20 000 particles on it:

| Points | What a step costs more when the heights change | Of which the page's JavaScript working out the sines |
| --- | --- | --- |
| 129 × 129 | about 1 ms | 0.2 ms |
| 257 × 257 | about 1 ms | 0.8 ms |
| 513 × 513 | about 3 ms | most of it |
| 1025 × 1025 | about 15 ms | 12 ms |

The steps differ by a few tenths of a millisecond from run to run, so the two small rows say only "about 1 ms".

So a small ground can move at every frame, and a large one cannot. The weight is not the engine's part, about 3 ms of the 15: it is the page making a million numbers in JavaScript, which no engine can make faster. The other road is a *compute shader*, a program that runs on the GPU and draws nothing, that works out the heights there and writes them straight into the texture. We did not take it yet: the CPU would no longer know the heights, which the demo asks to put its yellow ball on the ground, and three.js has no way to write a texture another library made. But we built what the engine owes to that road. The second texture is now made by a compute shader of the engine, where JavaScript made it this morning: a shader of the user's that writes the first is all that is left to allow ([decision 108](../decisions/108-a-ground-given-other-heights.md)).

**What a change does.** The world writes the heights before its next steps. Bodies asleep wake, and every body finds its contacts with the ground again, also one that did not move: the ground moved. Tried one case at a time, in Chrome and in Safari:

- a ball asleep, and the ground rises 1 m under it: it wakes, and is pushed back up on it over a few seconds, since a rigid body found inside something is let out slowly, so that nothing is thrown;
- a crate asleep on a ground at 1 m, which drops to 0: it wakes and falls, and rests at 0.25 m, half its height;
- 400 particles at rest, and the ground rises half a meter: all at 0.6 m, a radius over it, none thrown;
- another grid and another size at once, 9 points over 8 m to 33 over 16 m with a hill: the ball, the crate and the particles rest on the new ground.

One thing it does not do: the ground carries nothing. To the engine it moves all at once and gives no speed to what lies on it. A slow swell lifts things; a fast wave finds them inside the ground and puts them out slowly.

**The demo.** Three sliders more, for how wide the ground is, how many points a side and how high; and an image as the ground. The image is not resampled by us: the browser draws it on a canvas as many pixels wide as the grid has points, and each pixel's lightness is a height. An island of ours, 200 × 120 pixels made by arithmetic, is there to try.

**A word the language keeps.** The first shader that wrote a texture named it `target`, and both browsers refused it: a reserved word of WGSL, the language of WebGPU's shaders, as `from`, `filter`, `move` and `set` are.

## What we take away

- "Can it run at every frame?" is the question to ask of any way to change something: it split one feature in two, by where the numbers are made.
- When the simple way is not the last, build it so that the next one fits: here, the part the engine derives is already on the GPU.
- A limit that nothing checks is found by reading, not by testing: our tests had balls the size of the squares.

## Open questions

- A shader of the user's that writes the heights, and how the CPU and three.js then know them.
- The speed of the ground, for what lies on it: needed before a ground that throws things.
- Giving only a part of the grid: for digging where a body is.
- Places larger than one ground: pieces, or a ground that follows what is looked at.
- The demo on a phone: not seen.

## Next step

With the user: [decision 107](../decisions/107-the-slopes-of-the-ground-are-walls-to-a-body.md), on how a rigid body keeps its contacts with the ground, which the user chose to weigh later; or the next of the ideas for the ground.
