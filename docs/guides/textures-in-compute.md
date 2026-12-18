# How does a compute shader read a texture?

*WebGPU mini guide · 4 min read · Code: [src/shaders/particles/ground.wgsl](../../src/shaders/particles/ground.wgsl) · Read first: [bind groups](./bind-groups.md), [uniform buffers](./uniform-buffers.md)*

**In short:** a texture is not only for drawing. A compute shader can bind one and read a single texel of it with `textureLoad`, by column and row, with no sampler and no filter: the numbers come back as they were written. It can write one too, with `textureStore`. Textures are counted apart from storage buffers, 16 for a shader stage where storage buffers are 8, so a grid of numbers that is read and never written can live in a texture and take no buffer's place.

## The idea

A page of a ledger has rows and columns, and you read one box by saying which row and which column. That is all `textureLoad` does. Nothing is blended: a box holds one number, and you get that number.

In GLSL you know both ways to read a texture. `texture(map, uv)` takes a place between 0 and 1 and gives a blend of the texels around it: for pictures. `texelFetch(map, ivec2(x, y), 0)` takes whole numbers and gives one texel as it is: for data. In WGSL the first is `textureSample`, which needs a sampler and works only in a fragment shader, and the second is `textureLoad`, which works in every stage, a compute shader too. The specification says of it: "Reads a single texel from a texture without sampling or filtering."

Why a texture and not a storage buffer, if both hold numbers? Because of how they are counted. A device gives a shader stage 8 storage buffers unless it is asked for more, and 16 textures on top of them. A shader that already has 8 buffers can still read a texture.

## The code

From FORCE, a physics engine. The ground is a grid of heights, one 32-bit float a point, and the shader that pushes particles out of the ground reads them. In JavaScript, the texture is made and filled in [ground-textures.ts](../../src/ground-textures.ts), and bound in [particle-passes.ts](../../src/particle-passes.ts). Shortened from both:

```ts
const heights = device.createTexture({
  size: [columns, rows],
  format: 'r32float', // one channel, a 32-bit float
  usage:
    GPUTextureUsage.TEXTURE_BINDING |
    GPUTextureUsage.STORAGE_BINDING |
    GPUTextureUsage.COPY_DST |
    GPUTextureUsage.COPY_SRC,
})
device.queue.writeTexture(
  { texture: heights },
  data, // a Float32Array, row after row
  { bytesPerRow: columns * 4 },
  [columns, rows],
)
// later, in the passes of the particles
const group = device.createBindGroup({
  layout: pipeline.getBindGroupLayout(1),
  entries: [
    { binding: 0, resource: { buffer: groundValues } },
    { binding: 1, resource: ground.heights.createView() },
    { binding: 2, resource: ground.tops.createView() },
  ],
})
```

`TEXTURE_BINDING` lets a shader read it, `COPY_DST` lets `writeTexture` fill it. The other two are for later: `STORAGE_BINDING` lets a shader write it ([below](#writing-one)), `COPY_SRC` lets the heights be copied out, to keep those of the step before or to read them back. `bytesPerRow` is the bytes of one row of the data: 4 for each float. A bind group takes a *view* of a texture, not the texture.

In WGSL:

```wgsl
@group(1) @binding(1) var heights: texture_2d<f32>;

fn groundPoint(c: vec2i) -> vec3f {
  let height = textureLoad(heights, c, 0).r;
  return vec3f(ground.origin.x + f32(c.x) * ground.cell.x, height, ground.origin.y + f32(c.y) * ground.cell.y);
}
```

A texture has no `<storage>` or `<uniform>` in its declaration: `var heights: texture_2d<f32>` is enough. `c` is a column and a row, as whole numbers. The last `0` is the mip level, the full-size texture. `textureLoad` always gives four numbers; a texture of one channel has its number in `.r`.

## Writing one

A compute shader can write a texture too. The texture is then bound as a *storage texture*, and written one texel at a place with `textureStore`. From the shader that works out, for each point of the ground, the highest height near it ([ground-tops.wgsl](../../src/shaders/particles/ground-tops.wgsl)):

```wgsl
@group(0) @binding(0) var heights: texture_2d<f32>;
@group(0) @binding(1) var tops: texture_storage_2d<r32float, write>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(heights));
  let at = vec2i(id.xy);
  if (at.x >= size.x || at.y >= size.y) {
    return;
  }
  // ... `top` is the highest of the 25 texels around `at` ...
  textureStore(tops, at, vec4f(top, 0.0, 0.0, 0.0));
}
```

The format and `write` are part of the type. The texture needs the usage `STORAGE_BINDING` when it is made. A launch is over squares of texels, `dispatchWorkgroups(columns / 8, rows / 8)` rounded up, so the last squares hang over the edge: hence the check of `size`. One shader cannot read a texture with `textureLoad` and write the same one: here it reads one and writes another.

## Common mistakes

- **Asking for a filter.** A texture of 32-bit floats cannot be filtered unless the device has the feature `float32-filterable`. `textureSample` on it gives a validation error when the pipeline or the bind group is made. For data you do not want a filter anyway.
- **A wrong `bytesPerRow`.** It is in bytes, not in texels: `columns * 4` for `r32float`, 4 bytes for each float.
- **A name the language keeps.** `target` reads well for the texture a shader writes, and is a reserved word of WGSL: Chrome says "'target' is a reserved keyword", Safari "Expected a Identifier, but got a ReservedWord". So are `filter`, `from`, `move`, `set` and many more.
- **A format the device does not have.** `r16unorm`, 16 bits read as a number from 0 to 1, needs a feature: without it `createTexture` throws. Chrome and Safari on our devices both refused it. `r32float` is always there.
- **More than one number a texel.** `rgba32float` holds four floats and `rgba32uint` four whole numbers, read as `texture_2d<f32>` and `texture_2d<u32>`; a row of `columns` texels is `columns * 16` bytes. Chrome and Safari on the Mac and Safari on an iPhone read both, also in a shader with 8 storage buffers and three more textures ([chapter 157](../logbook/157-four-numbers-a-texel.md)).
- **Reading outside.** `textureLoad` with a column or a row the texture does not have does not crash. The specification lets it give back some texel that is inside, or zeros: nothing you can count on. Check the bounds yourself before the read, as `groundHas` does in the same file.

## Where FORCE uses it

The heights of a ground with hills, and for each point the highest height near it, which a compute pass writes from the first each time the heights are given: two textures read by the shaders of the particles and of the rigid bodies: [ground.wgsl](../../src/shaders/particles/ground.wgsl). They are made in [ground-textures.ts](../../src/ground-textures.ts), and bound in [particle-passes.ts](../../src/particle-passes.ts) and [body-passes.ts](../../src/body-passes.ts). The shader that pushes particles of several sizes apart already uses 8 storage buffers: the ground could not have been one more.

## Try it

Open [the texture probe](../../examples/texture-probe/main.ts) in a browser. It makes textures of several formats, reads texels of each from a compute shader, and writes what came back. Change `vec2i(1, 2)` to `vec2i(9, 9)`, outside a texture of 4 × 4, and see what your browser gives.

## Sources

- [WebGPU Shading Language, `textureLoad`](https://www.w3.org/TR/WGSL/#textureload): what it reads, and its overloads; [`textureStore`](https://www.w3.org/TR/WGSL/#texturestore) and the [reserved words](https://www.w3.org/TR/WGSL/#reserved-words).
- [WebGPU, limits](https://www.w3.org/TR/webgpu/#limits): `maxSampledTexturesPerShaderStage` 16, `maxStorageBuffersPerShaderStage` 8, `maxTextureDimension2D` 8192.
- [WebGPU, texture format capabilities](https://www.w3.org/TR/webgpu/#texture-format-caps): `r32float` is "unfilterable-float" unless `float32-filterable` is enabled.
- Our own runs of the texture probe, reading and writing: Chrome 158 and Safari 26.3.1 on a Mac M1, Safari 27.2 on an iPhone 16 Pro, December 15, 2026.

## For an article or video

- **Hook:** your shader is out of storage buffers. There are 16 more places nobody told you about.
- **Show:** a grid of heights as a gray image, then the same image read by a compute shader, a particle landing on the hill it draws.
- **Takeaway:** data that is a grid, read and never written, can be a texture: `textureLoad` reads it exact, and it costs no buffer.
