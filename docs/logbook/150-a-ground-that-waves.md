# 150 · A Ground That Waves

*December 15, 2026 · 3 min read*

**In short:** A ground with hills can be written by a shader: `ground.animate` takes a few lines of WGSL, a function that says how high a point is, and the engine runs it on the GPU before the steps of every frame. On a ground of a million points it adds 3 ms to a step, where numbers from JavaScript add 15. The demo has waves. Particles of sand ride them; rigid bodies sink a little into a ground that rises, since the ground gives them no speed yet.

## The story

**Where we were.** Our ground with hills is a grid of heights, one number for each point of the grid, kept on the GPU in a texture. [Chapter 149](./149-a-ground-given-again.md) let it be given other heights as numbers while the world runs, and found the limit: a ground of 1025 × 1025 points changed at every frame adds 15 ms to each step of the simulation, 12 of them JavaScript making a million numbers. The user had asked the right question, whether that should not live on the GPU alone, and chose it as the next thing to build.

**A function, not a pipeline.** What does one give an engine so that it writes a ground on the GPU? The most general answer is for the engine to hand over its texture, and for whoever uses it to write there with a compute shader of their own, set up from start to end. We chose to ask for less ([decision 109](../decisions/109-a-ground-written-by-a-shader.md), which the user accepted, asking that the general way be offered too, as an option): a function, as a fragment shader is a function from a place to a color.

```wgsl
fn height(place: vec2f, base: f32, time: f32) -> f32 {
  return base + value(0) * sin(place.x * 0.5 + time * value(1));
}
```

`place` is x and z, in meters. `time` is the simulated time. `base` is the height the point has from the numbers given before, the hills or an image: so the shader can add a swell, a slow wave, to a ground that is there, and need not make one from nothing. To give it `base`, the engine keeps those numbers in a second texture, which the shader reads. `value(k)` reads one of eight numbers the page can change at any time, as a uniform in three.js: how high, how fast. The engine wraps the function in the shader that visits every point and writes the texture of the heights. Then another shader of the engine, from chapter 149, derives from it the texture that says, for each point, the highest height near it: what lets a particle in the air skip the ground.

**What it costs.** What a step costs more than with a ground that stays still, with 20 000 particles on it and the ground changed once before each step:

| Points of the grid | Changed by numbers from JavaScript | Changed by a shader |
| --- | --- | --- |
| 257 × 257 | about 1 ms | 0.7 ms |
| 1025 × 1025 | about 15 ms | 3 ms |

**Where are the heights?** On the GPU, and nowhere else. The page still wants them: to draw the ground, and to keep on it the yellow ball that follows the pointer in our demos and pushes things. `ground.read()` copies them back, a frame or two late. The demo has a switch for waves, with how high and how fast: the function above, a little longer. It asks for the heights at every frame, one reading at a time, and lifts the vertices of its mesh when the answer comes.

**Tried.** One case at a time, in Chrome and in Safari, with the same numbers:

- a shader that adds 1 m to the ground: read back, 1 m everywhere, and a ball that was at rest and no longer worked out, asleep, wakes and is lifted;
- a shader that reads the place: read back at four points, equal to the formula;
- a shader with a name that does not exist: `animate` refuses it, saying "line 2, column 10: unresolved identifier", and the ground stays as it was;
- the grid made finer, 17 points a side for 9, while a shader writes the ground: it goes on writing it;
- a swell under 4000 particles and 60 rigid bodies, crates, balls and capsules, for ten seconds: no particle under the ground. But 4 of the 60 bodies had their center under it, by 4 cm.

**Why the bodies sink.** The last line is a limit we knew of, written in [decision 108](../decisions/108-a-ground-given-other-heights.md) when the ground first changed. The engine knows where the ground is, and not that it moves: at every frame it finds it somewhere else, with no speed. A body on a ground that rises is found a little inside it each time, and a rigid body found inside something is let out slowly, so that nothing is thrown. A ground that rises 0.3 m/s outruns that. Particles do not sink, since the last shader of each of the small steps a step is cut into puts them out of the ground whole. The cure is to tell each contact how fast the ground under it moves, from the heights of the frame before: the next step.

## What we take away

- The least interface that does the job: a function of place and time covers a ground that waves, and is what someone who writes shaders already knows how to write.
- What moves to the GPU leaves the CPU blind: say at once how the CPU gets it back, and what it costs.
- A ground that is "somewhere else at every frame" is not a ground that moves. Position without speed is half of motion.

## Open questions

- The speed of the ground under each contact.
- A shader that reads what it wrote, to dig where it dug: two textures that swap.
- The same function in the shader that draws the ground, so that nothing is read back to draw.
- The panel of the demo has grown to nine settings and four buttons: too many.

## Next step

The speed of the ground, so that a wave carries what lies on it.
