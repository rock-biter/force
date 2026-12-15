# 109 · A ground written by a shader

*Accepted · December 15, 2026 · The user, on Claude's proposal, after it was built: a ground moved at every frame, with no numbers passing by the CPU ([chapter 150](../logbook/150-a-ground-that-waves.md)); the road [decision 108](./108-a-ground-given-other-heights.md) left open. Accepting, the user asked that a pipeline of one's own be offered too, as an option*

**Decision:** we will let who uses the engine give a ground with hills a piece of WGSL, a function that says how high each point is, with `ground.animate(code)`; the engine runs it on the GPU before the steps of every `update` or `run`, and `ground.read()` brings the heights back when the CPU needs them.

## Why

Heights given as numbers cost JavaScript a million numbers a frame on a ground of 1025 × 1025 points: 15 ms a step ([chapter 149](../logbook/149-a-ground-given-again.md)). A shader that writes them costs 3 ms there, and 0.7 ms at 257 × 257.

The function is the least one can ask for, and what someone who writes GLSL knows: given a place, a height.

    fn height(place: vec2f, base: f32, time: f32) -> f32

`place` is x and z in meters. `base` is the height the point has from the numbers given with `new Ground` or `update`, kept in a texture of their own: so a shader can add a swell to hills, or to an image, and does not have to make the ground from nothing. `time` is the simulated time. Eight numbers, `ground.values`, reach it with `value(k)`: what a panel changes. The engine wraps the function in the shader that visits every point and writes the texture, and then works out its second texture, as it does for numbers.

A function that does not compile is refused when it is given, with the line and what the compiler says, and the ground stays as it was.

## Not chosen

- **Giving the texture away,** for a pipeline of the user's to write, as the only way: all the freedom, and all the work, a pipeline, a bind group, the layout of our texture. A function covers a ground that waves, breathes or drifts. But the user, accepting, wants this too, beside the function, for behaviours a function of place and time cannot say and for more control: to build, as an option.
- **Heights read from the last frame,** so that a shader can dig where it dug before: a shader cannot read the texture it writes, and it would take two that swap. Not needed for a function of place and time. It is what digging needs.
- **A function for the renderer too,** the same WGSL in the vertex shader that draws the ground: right, and three.js can take WGSL; left to who draws.

## Consequences

- With a shader, the heights are on the GPU alone. `heights` and `heightAt` say those last given as numbers until `read`, which takes a frame or two.
- The shader ran once for each `update` or `run` when this was built; since [decision 110](./110-a-ground-that-moves-carries.md) it runs before each step, with the time of that step.
- Every body is awake while the ground moves, and finds its contacts with it again at each step.
- The ground gave no speed to what lies on it when this was built ([decision 108](./108-a-ground-given-other-heights.md)): under a swell that rises 0.3 m/s the sand stayed on the ground, and 4 rigid bodies of 60 had their center a few centimeters under it. Cured by [decision 110](./110-a-ground-that-moves-carries.md).
- A function that gives a number that is not one, or squares it cannot keep, is not checked: the ground is then what it says.

## Still open

A pipeline of one's own that writes the heights, as an option, which the user asked for: built, [decision 111](./111-passes-of-ones-own-for-the-ground.md), proposed. The speed of the ground, for what lies on it: the next thing a moving ground needs. A shader that reads what it wrote. The same function for who draws.

## Revisit if

Someone needs to write the texture with a pipeline of their own, or a function is not enough to dig.
