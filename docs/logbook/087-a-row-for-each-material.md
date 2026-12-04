# 087 · A Row for Each Material

*December 4, 2026 · 3 min read*

**In short:** A particle had one free number left, and two things wanted it: how its body is solved, and its friction. It now holds the number of a row in a small table of materials, kept in a uniform, where there is room for what we do not know yet.

## The story

**One place, two numbers.** What a particle is lives in four numbers, its *properties*: its radius, its name (a whole number that tells it from the others), the body it is part of, and one still free ([decision 032](../decisions/032-a-buffer-of-particle-properties.md)). [Decision 054](../decisions/054-the-user-chooses-how-each-body-is-solved.md) wanted the free one for the kind of a body: whether the engine moves it as one rigid block or as particles, its choice of how to *solve* it. Then the user asked for a friction for each material, wood on ice. The two do not fit in one place. And rigid bodies and soft bodies will ask for more, we do not know what.

**A palette.** Claude proposed what a picture with few colors does: each pixel holds the number of a color, and a small palette holds the colors. Each particle holds the number of a row, and the row holds what many particles share. The user liked it, and asked three things before deciding: what limits such a table has, whether a row can hold data of different types, and what belongs in the four numbers and what in the table.

**The limits.** The table can be a *uniform buffer*, the small read-only buffer every thread shares ([guide](../guides/uniform-buffers.md)). It does not count among the *storage buffers*, the large buffers a shader can also write, of which a shader gets 8. The round of pushes, the shader that pushes touching particles apart, already reads all 8 ([decision 052](../decisions/052-room-to-spare-in-every-shader.md)). By the WebGPU specification a shader gets 12 uniforms as well, each of 64 KiB (65 536 bytes) by default, 16 KiB in *compatibility mode*, the restricted WebGPU for older devices. The specification of WGSL, WebGPU's shader language, adds two rules. The length of the table is written in the shader's code, so it is fixed when the shader is compiled. And each row must take a multiple of 16 bytes.

**Different types.** A row can be a `struct` that mixes floats, whole numbers and vectors. Only `bool` cannot go in a buffer: a whole number does its job.

**The others.** We looked at the two engines on WebGPU of [chapter 085](./085-two-engines-on-webgpu.md). webphysics keeps a friction for each body in 14 bits of one whole number, next to its shape and its collision groups, which say which bodies may touch which, and mixes two frictions as `sqrt(a * b)`. three-avbd also keeps a friction for each body, in the fourth number of the body's position. Neither has a table, in the files we opened.

**The rule.** In the four properties goes what differs from one particle to the next: radius, name, body, row. In the table, what many share: friction, the kind of body, and whatever comes. The reason is the price: with a million particles, four more numbers each are 16 MB; a new field in the table takes one of a row's free numbers, and nothing for each particle. The user chose rows of 32 bytes, eight numbers, two of them taken: 2048 rows in 64 KiB. It is [decision 055](../decisions/055-a-row-for-each-material.md).

## What we take away

- A number that many particles share does not need a place in each of them: a row number does.
- A uniform is room outside the 8 storage buffers: 12 for a shader, 64 KiB each by default.
- A row mixes floats and whole numbers, in multiples of 16 bytes, and the table's length is fixed in the shader.
- What we do not know yet goes in the table first, and next to the particle only if it truly differs from one to the next.
- A row is a material and a kind together, so the limit is on how many different ones a scene has, not on its bodies.

## Open questions

- How two frictions that touch become one.
- What two more reads for each touching pair cost: not measured.

## Sources

- [WebGPU specification, §3.6.2 Limits](https://www.w3.org/TR/webgpu/#limits): the table of limits.
- [WGSL specification](https://www.w3.org/TR/WGSL/): [host-shareable types](https://www.w3.org/TR/WGSL/#host-shareable-types), [address space layout constraints](https://www.w3.org/TR/WGSL/#address-space-layout-constraints), §7.3 var Declarations.
- [webphysics](https://github.com/jure/webphysics): src/physics/gpu/shapeEncoding.ts, src/physics/types.ts.
- [three-avbd](https://github.com/sbobyn/three-avbd): src/avbd3d/gpu/layout.ts, src/avbd3d/shapes.ts.

## Next step

The first demo on the GPU: crates as rigid blocks on a floor, moved by AVBD, the solver of [chapter 084](./084-a-particle-that-jumps-to-balance.md).
