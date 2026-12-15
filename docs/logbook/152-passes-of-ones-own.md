# 152 · Passes of One's Own

*December 15, 2026 · 4 min read*

**In short:** The ground can be written by compute shaders of one's own, for what a function of a place and a time cannot say: digging where one dug, or looking at the bodies on it. Two ways to offer it were built and tried side by side: the ground calls one's code before each step, or one is handed the texture and writes it when one likes. We propose the first: with two steps in a frame, the second gives the bodies on the ground the wrong speed. And a scene made to try the first found a fault of ours, now cured: a ball in a bowl sank into its sides.

## The story

**What the user asked.** Accepting the function that writes the ground ([decision 109](../decisions/109-a-ground-written-by-a-shader.md)), the user asked for more beside it: a pipeline of one's own, for behaviours more custom and more under control. And then: go on until it is done, and where two ways are open, try both and say which is better.

**What a function cannot say.** Our ground with hills is a grid of heights, kept on the GPU in a texture. In chapter 150 it learned to be written by a function in WGSL, the language of WebGPU's shaders: the function gives a height from a place and a time. It cannot read the height it gave a step ago, so it cannot dig a pit a little deeper at each step. It cannot read the bodies, so nothing presses the ground. For those one needs the whole thing: a compute shader of one's own, a program that runs on the GPU and draws nothing, set up by hand, with its *pipeline*, the shader made ready to run, and its *bind group*, the list of what it reads and writes. One run of it over the grid is a *pass*.

**Two ways to hand over a texture.**

1. *The ground calls.* One gives the ground a function, `ground.compute(write)`. Before each *step*, a sixtieth of a second of simulated time, the ground calls it, with an encoder, the list where commands for the GPU are put, and its textures: the heights to write, the heights of one step ago to read, the heights given as numbers. The function adds its passes there.
2. *One holds the texture.* `ground.texture` is the texture. One writes it whenever one likes, with commands of one's own, and tells the ground with `ground.wrote()`.

The second is less to learn. We built both, and one pipeline to try them with: it lifts the whole ground 0.3 m/s and digs a pit in one place, reading the heights of before. On the ground are a ball and a crate, which should rise with it at 0.3 m/s, and a second ball over the pit. After two seconds:

| | The ground calls | One holds the texture |
| --- | --- | --- |
| one step in a frame: how high the ground, how high the bottom of the pit, how fast the ball and the crate | 0.600 m, 0.200 m, both 0.300 m/s | the same |
| two steps in a frame, as on a screen at 30 frames a second | the same | 0.600 m, 0.200 m, but the ball at 0.13 m/s and the crate at 0, the ball 7 mm off the ground |

The ground ends in the same place both ways. But at two steps a frame the texture is written once for two steps: the ground makes its whole way in the first step and stands in the second, so the bodies are thrown up and dropped at each frame, and their speed is whatever it is at the moment one looks. Called before each step, one's code writes the ground of that step. The first way also gives what the second leaves to work out: how long a step is, and the textures again when the grid has changed. We proposed the first ([decision 111](../decisions/111-passes-of-ones-own-for-the-ground.md)), and the user accepted it; the second works for a change now and then, and the user keeps both for now, until use says which convinces more.

**Pressing the ground.** One more shader, given to the ground the first way, to see what this opens: it reads the buffer where the engine keeps the rigid bodies, and lowers the ground under any body that rests on it. A heavy ball of 40 cm of radius, set down on a level ground 1 m high, ended in a pit 14 cm deep that it made. The user wants a demo of things like this one, after the two of the next chapter.

**The ball that sank.** At first that ball was not on its pit but 16 cm *into* the ground at the bottom of it. A rigid body keeps its contacts with the ground slope by slope, four slopes at most ([decision 107](../decisions/107-the-slopes-of-the-ground-are-walls-to-a-body.md)), and we kept the first four found. In a pit of many small faces a ball is near a dozen, and the first four found, going through the grid row by row, are all on one side. Nothing held the other. The same fault, looked for on a ground that does not move at all: a bowl in the shape of a cone, made of squares of 12.5 cm, and a ball let go over it. How high its center ends, against where a ball in a cone rests:

| Ball | Where it should rest | The first four slopes | The four deepest |
| --- | --- | --- | --- |
| 10 cm | 0.33 m | 0.28 m, and never at rest | 0.35 m, at rest |
| 25 cm | 0.52 m | 0.52 m | 0.53 m |
| 40 cm | 0.71 m | 0.59 m, and never at rest | 0.73 m, at rest |

Now, when a fifth slope is found and the four are taken, it takes the place of the one the ball is least deep in, if the ball is deeper in the new one. The 1 to 2 cm over are the bowl: made of flat faces, it lies a little over the true cone. The checks of chapters 146, 147, 148 and 151, sand, balls, crates and the ground that moves, ran again with the same numbers.

## What we take away

- Two ways that give the same result in the simple case can differ in the one nobody tries first: here, two steps a frame.
- The engine knows when a step begins, and the page does not. So what must happen before each step is better called by the engine than done by the page.
- "The first four" is a rule that waits for a case with five. Ask which four.
- A test written to show off a new thing found a fault in an old one: build the odd scene.

## Open questions

- Whether `ground.texture` and `wrote` stay beside `compute`.
- A helper that makes the pipeline and its bind group from a shader, for the common case.
- A ball now keeps the four slopes it is deepest in. A capsule and a box, which touch the ground at several of their points, still keep the first four found.

## Next step

Two demos in place of one: [chapter 153](./153-two-demos.md).
