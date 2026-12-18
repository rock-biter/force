# 174 · Shaders in TypeScript

*December 18, 2026 · 3 min read*

**In short:** The manual says how to draw a world with TypeGPU, a library where a shader is a function of TypeScript, with an example that runs in Chrome and in Safari. The engine needed nothing new. What the package gives as shader text, the row of a body, is of no use here: it had to be typed again, a third time, after the engine's shaders and the package's text.

## The story

**What we wanted.** FORCE, the engine, draws nothing: it keeps a *world*, the scene it simulates, in buffers on the GPU, and a renderer, the library that draws, reads them in a shader of its own. The manual had a page for three.js, for WebGPU with no library, for Babylon.js and for vgpu ([chapter 172](./172-three-other-renderers.md)). This page is for [TypeGPU](../manual/render-typegpu.md), by Software Mansion: version 0.12.12.

**A library that tells an agent it is out of date.** TypeGPU's pages open with a warning for AI agents: its API is newer than what a model learned, read the files that come with the package. So the page was written from those, and from the types of the version installed, not from memory.

**The two questions, answered by its public API.** Does it take a device that exists? `tgpu.initFromDevice({ device })`. Does it read a buffer it did not make? A *bind group*, the list that says which buffer each name of a shader is, takes a `GPUBuffer` as it is, next to TypeGPU's own:

```ts
const ofParticles = tgpu.bindGroupLayout({ centers: { storage: d.arrayOf(d.vec4f) } })
const group = root.createBindGroup(ofParticles, { centers: world.particles.buffer })
```

**A shader that is a function.** Where the other pages have WGSL, the shader language of WebGPU, in a string, this one has functions marked `'use gpu'`: a plugin of the bundler reads them and writes the WGSL. A particle's sphere is moved to its center like this:

```ts
vertex: ({ position, normal, $instanceIndex }) => {
  'use gpu'
  const place = ofParticles.$.centers[$instanceIndex].xyz.add(position.mul(RADIUS))
  return { $position: scene.$.camera.mul(d.vec4f(place, 1)), normal }
}
```

`.add` and `.mul`, since TypeScript has no `*` between two vectors. TypeGPU's cure is `tsover`, a TypeScript of its own to install in place of the usual one. We did not: the page writes the methods.

**A constant for free.** Boxes, balls and capsules are three *pipelines*, a pipeline being the shaders and the settings of one kind of draw, with one shader, and each must know its shape. In WGSL that is an `override`, a constant given when the pipeline is made, and Safari had refused one in the page of vgpu. Here `shape` is a number of JavaScript that the function takes from outside, and TypeGPU writes it into the shader as it makes it: the `if` on it is decided at that moment, in JavaScript, and never reaches the GPU. No `override`, nothing for Safari to refuse.

**The row, typed a third time.** A rigid body is a row of 24 numbers in a buffer: where it is, how it is turned, its half sizes, its shape. [Chapter 173](./173-a-struct-a-label-a-buffer-that-lasts.md) gave the row of a body as WGSL text, `BODY_WGSL`, so that no page types it again. TypeGPU does not want text: it wants a *schema*, an object that is the type in the shader, the layout of the bytes and a type of TypeScript at once. So the 13 fields are typed again, in the page and in the example. One line guards them, `d.sizeOf(BodyRow) !== 96`: it catches a field missing, not two fields swapped.

**It ran at once.** The type checker found two mistakes before any browser: a constant the package does not export, `SHAPE_HULL`, and a mistake of mine in a type. Then the example drew at its first start. Checked as a user would: 6 starts in Chrome 160 run with no window, each with a click that starts the world again, the console empty; 4 in Safari 26.3.1, where the page itself counted the blue pixels of the particles and the brown ones of the bodies on its canvas before and after the click and reported them, with no error; and the page of the built website, once, in Chrome.

## What we take away

- Two questions tell whether a renderer can draw a world of FORCE: does it take a device that exists, does it read a buffer it did not make. vgpu and TypeGPU answer yes to both in their public API, and then a page is a day's work.
- Text is not what every library wants. A struct as a string serves who writes WGSL, and nobody else.
- A value known when the shader is made does not need the shader language's way to say so, if the shader is made by a program.
- A library that says "do not trust what you remember of me" is right, and the files in its package are the cure.

## Open questions

- Should the package give the row of a body as data too, names, types and offsets, from which a schema or a struct can be made?
- `SHAPE_HULL` is not exported by the package, where the three other shapes are.
- Not tried with TypeGPU: ropes, cloths, bodies of several parts, `tsover`, a phone.

## Sources

- [TypeGPU's documentation](https://docs.swmansion.com/TypeGPU/): the pages on roots, on WebGPU interoperability and on the build plugin, and its index for agents, `llms.txt`.
- The files that come with `typegpu` 0.12.12 on npm: `skills/typegpu/SKILL.md` and its references on pipelines, buffers, encoders, matrices, shaders and setup.

## Next step

With the user: the page for PixiJS 3D, the last renderer asked for.
