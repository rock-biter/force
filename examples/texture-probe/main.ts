// Does a browser's compute shader read the heights of a ground from a texture? (decision 105)
//
// A ground with hills is a grid of heights, and we keep them in a texture of one 32-bit float a
// point, read with `textureLoad`: our shaders have no storage buffer to spare. Chrome and Safari
// on a Mac read it. A phone has no console, so this page tries by itself and writes on itself
// what it got: the formats one by one on a small texture, then the real case, a shader that
// already uses 8 storage buffers and reads a ground of 1025 × 1025 points; and last, a shader
// that writes such a texture, and one that works out a second texture from it. With
// ?report=<address> it also sends there what it wrote, for a browser that cannot be read from
// outside.

const LIMIT = 8000 // milliseconds to wait for a pipeline, and for its answer

const output = document.querySelector('#output') as HTMLPreElement
const lines: string[] = []
const say = (line: string) => {
  lines.push(line)
  output.textContent = lines.join('\n')
}

/** Waits for a promise, but not for ever: a compiler that hangs gives no error. */
function within<T>(promise: Promise<T>, what: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, refuse) =>
      setTimeout(() => refuse(new Error(`${what}: no answer in ${LIMIT} ms`)), LIMIT),
    ),
  ])
}

/** Runs a compute shader once and gives back the first four floats of the buffer `result`. */
async function run(
  device: GPUDevice,
  code: string,
  resources: GPUBindingResource[],
  result: GPUBuffer,
): Promise<number[]> {
  const module = device.createShaderModule({ code })
  const pipeline = await within(
    device.createComputePipelineAsync({ layout: 'auto', compute: { module } }),
    'pipeline',
  )
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: resources.map((resource, binding) => ({ binding, resource })),
  })
  const encoder = device.createCommandEncoder()
  const pass = encoder.beginComputePass()
  pass.setPipeline(pipeline)
  pass.setBindGroup(0, group)
  pass.dispatchWorkgroups(1)
  pass.end()
  const copy = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  encoder.copyBufferToBuffer(result, 0, copy, 0, 16)
  device.queue.submit([encoder.finish()])
  await within(copy.mapAsync(GPUMapMode.READ), 'answer')
  const numbers = Array.from(new Float32Array(copy.getMappedRange()))
  copy.destroy()
  return numbers
}

const storage = (device: GPUDevice) =>
  device.createBuffer({
    size: 64,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  })

const near = (a: number[], b: number[]) => a.every((v, k) => Math.abs(v - b[k]) < 1e-3)

/** A try, with the errors WebGPU keeps to itself: they come out of the scope, not as exceptions. */
async function attempt(device: GPUDevice, name: string, work: () => Promise<string>) {
  device.pushErrorScope('validation')
  let line: string
  try {
    line = await work()
  } catch (error) {
    line = `FAILED  ${String(error).slice(0, 160)}`
  }
  const error = await device.popErrorScope()
  if (error) line = `FAILED  ${error.message.slice(0, 160)}`
  say(`${name.padEnd(26)} ${line}`)
}

async function main() {
  say(navigator.userAgent)
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) {
    say('FAILED  no WebGPU here: on a phone the page must be on https')
    return
  }
  const device = await adapter.requestDevice()
  say(`adapter: ${adapter.info.vendor} ${adapter.info.architecture}`)
  say(
    `limits: ${device.limits.maxSampledTexturesPerShaderStage} textures a shader, ` +
      `${device.limits.maxStorageBuffersPerShaderStage} storage buffers a shader, ` +
      `textures up to ${device.limits.maxTextureDimension2D} a side`,
  )
  say('')

  // The formats a height could have, each on a texture of 4 × 4 read at two places.
  const formats: {
    format: GPUTextureFormat
    type: string
    data: () => Float32Array | Uint16Array | Uint8Array | Uint32Array
    bytes: number
    expected: number[]
  }[] = [
    {
      format: 'r32float',
      type: 'f32',
      data: () => new Float32Array(16).map((_, i) => i * 0.25),
      bytes: 4,
      expected: [4, 2.25, 3.75],
    },
    {
      format: 'r32uint',
      type: 'u32',
      data: () => new Uint32Array(16).map((_, i) => i),
      bytes: 4,
      expected: [4, 9, 15],
    },
    {
      format: 'r8unorm',
      type: 'f32',
      data: () => new Uint8Array(16).map((_, i) => i * 10),
      bytes: 1,
      expected: [4, 90 / 255, 150 / 255],
    },
    {
      format: 'r16unorm',
      type: 'f32',
      data: () => new Uint16Array(16).map((_, i) => i * 1000),
      bytes: 2,
      expected: [4, 9000 / 65535, 15000 / 65535],
    },
  ]
  for (const { format, type, data, bytes, expected } of formats) {
    await attempt(device, format, async () => {
      const texture = device.createTexture({
        size: [4, 4],
        format,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      })
      device.queue.writeTexture({ texture }, data(), { bytesPerRow: 4 * bytes }, [4, 4])
      const result = storage(device)
      const numbers = await run(
        device,
        `
        @group(0) @binding(0) var heights: texture_2d<${type}>;
        @group(0) @binding(1) var<storage, read_write> result: array<f32>;
        @compute @workgroup_size(1) fn main() {
          result[0] = f32(textureDimensions(heights).x);
          result[1] = f32(textureLoad(heights, vec2i(1, 2), 0).r);
          result[2] = f32(textureLoad(heights, vec2i(3, 3), 0).r);
        }`,
        [texture.createView(), { buffer: result }],
        result,
      )
      const read = numbers.slice(0, 3)
      return `${near(read, expected) ? 'ok    ' : 'WRONG '}  read ${read.join(', ')}`
    })
  }
  say('')

  // The real case: 7 storage buffers to read and one to write, and a ground of 1025 × 1025.
  await attempt(device, '8 buffers and a ground', async () => {
    const side = 1025
    const texture = device.createTexture({
      size: [side, side],
      format: 'r32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    })
    const heights = new Float32Array(side * side)
    for (let i = 0; i < heights.length; i++) {
      heights[i] = (i % side) * 0.5 + Math.floor(i / side) * 0.001
    }
    device.queue.writeTexture({ texture }, heights, { bytesPerRow: side * 4 }, [side, side])
    const buffers = Array.from({ length: 8 }, (_, k) => {
      const buffer = storage(device)
      device.queue.writeBuffer(buffer, 0, new Float32Array(16).fill(k + 1))
      return buffer
    })
    const reads = [0, 1, 2, 3, 4, 5, 6]
    const started = performance.now()
    const numbers = await run(
      device,
      `
      ${reads.map((k) => `@group(0) @binding(${k}) var<storage, read> b${k}: array<f32>;`).join('\n')}
      @group(0) @binding(7) var<storage, read_write> result: array<f32>;
      @group(0) @binding(8) var heights: texture_2d<f32>;
      @compute @workgroup_size(1) fn main() {
        result[0] = ${reads.map((k) => `b${k}[0]`).join(' + ')};
        result[1] = f32(textureDimensions(heights).x);
        result[2] = textureLoad(heights, vec2u(1024, 1024), 0).r;
        result[3] = textureLoad(heights, vec2i(700, 3), 0).r;
      }`,
      [...buffers.map((buffer) => ({ buffer })), texture.createView()],
      buffers[7],
    )
    const expected = [28, 1025, 1024 * 0.5 + 1024 * 0.001, 700 * 0.5 + 3 * 0.001]
    const ms = Math.round(performance.now() - started)
    return `${near(numbers, expected) ? 'ok    ' : 'WRONG '}  read ${numbers.join(', ')} in ${ms} ms`
  })
  say('')

  // Writing: a compute shader fills a texture of floats (a storage texture), and a second one
  // reads another texture and writes, for each point, the highest of the points around it. What
  // a ground that changes while the world runs needs (decision 108).
  await attempt(device, 'a shader writes a ground', async () => {
    const side = 1025
    const make = () =>
      device.createTexture({
        size: [side, side],
        format: 'r32float',
        usage:
          GPUTextureUsage.TEXTURE_BINDING |
          GPUTextureUsage.STORAGE_BINDING |
          GPUTextureUsage.COPY_DST,
      })
    const heights = make()
    const tops = make()
    const started = performance.now()
    const fill = await within(
      device.createComputePipelineAsync({
        layout: 'auto',
        compute: {
          module: device.createShaderModule({
            code: `
            @group(0) @binding(0) var written: texture_storage_2d<r32float, write>;
            @compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
              let size = textureDimensions(written);
              if (id.x >= size.x || id.y >= size.y) { return; }
              textureStore(written, vec2i(id.xy), vec4f(f32(id.x) * 0.5 + f32(id.y) * 0.001, 0.0, 0.0, 0.0));
            }`,
          }),
        },
      }),
      'pipeline',
    )
    const highest = await within(
      device.createComputePipelineAsync({
        layout: 'auto',
        compute: {
          module: device.createShaderModule({
            code: `
            @group(0) @binding(0) var source: texture_2d<f32>;
            @group(0) @binding(1) var written: texture_storage_2d<r32float, write>;
            @compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
              let size = vec2i(textureDimensions(source));
              let at = vec2i(id.xy);
              if (at.x >= size.x || at.y >= size.y) { return; }
              var top = -1e30;
              for (var y = -2; y <= 2; y++) {
                for (var x = -2; x <= 2; x++) {
                  top = max(top, textureLoad(source, clamp(at + vec2i(x, y), vec2i(0), size - 1), 0).r);
                }
              }
              textureStore(written, at, vec4f(top, 0.0, 0.0, 0.0));
            }`,
          }),
        },
      }),
      'pipeline',
    )
    const encoder = device.createCommandEncoder()
    const groups = Math.ceil(side / 8)
    let pass = encoder.beginComputePass()
    pass.setPipeline(fill)
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: fill.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: heights.createView() }],
      }),
    )
    pass.dispatchWorkgroups(groups, groups)
    pass.end()
    pass = encoder.beginComputePass()
    pass.setPipeline(highest)
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: highest.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: heights.createView() },
          { binding: 1, resource: tops.createView() },
        ],
      }),
    )
    pass.dispatchWorkgroups(groups, groups)
    pass.end()
    device.queue.submit([encoder.finish()])
    // read both back with a third shader, as the engine would
    const result = storage(device)
    const numbers = await run(
      device,
      `
      @group(0) @binding(0) var heights: texture_2d<f32>;
      @group(0) @binding(1) var tops: texture_2d<f32>;
      @group(0) @binding(2) var<storage, read_write> result: array<f32>;
      @compute @workgroup_size(1) fn main() {
        result[0] = textureLoad(heights, vec2i(700, 3), 0).r;
        result[1] = textureLoad(tops, vec2i(700, 3), 0).r;
        result[2] = textureLoad(tops, vec2i(1024, 1024), 0).r;
      }`,
      [heights.createView(), tops.createView(), { buffer: result }],
      result,
    )
    const read = numbers.slice(0, 3)
    // the highest around (700, 3) is at (702, 5); around the last corner, the corner itself
    const expected = [700 * 0.5 + 0.003, 702 * 0.5 + 0.005, 1024 * 0.5 + 1.024]
    const ms = Math.round(performance.now() - started)
    return `${near(read, expected) ? 'ok    ' : 'WRONG '}  read ${read.join(', ')} in ${ms} ms`
  })
  say('')
  say('Done. Select all the text above and send it.')
}

main()
  .catch((error) => say(`FAILED  ${String(error)}`))
  .then(() => {
    const report = new URLSearchParams(location.search).get('report')
    if (report) fetch(report, { method: 'POST', mode: 'no-cors', body: lines.join('\n') })
  })
