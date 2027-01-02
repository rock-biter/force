// A final contact pass on the visible skin. The two soft bodies still
// exchange forces in World. Nothing here changes their motion.
import type { World } from 'force-gpu'
import { type BufferGeometry, Vector3 } from 'three'
import { storage, vertexIndex } from 'three/tsl'
import { StorageBufferAttribute, type WebGPURenderer } from 'three/webgpu'
import { useExternalBuffer } from '../debug/particles.js'
import type { OnFlesh } from '../kit/flesh.js'
import source from './contact.wgsl?raw'
import type { Bone } from './drawing.js'

export function skinContact(
  world: World,
  renderer: WebGPURenderer,
  skin: BufferGeometry,
  bone: Bone,
  on: OnFlesh,
  sides: number[][],
) {
  const { device, softBuffer } = world
  if (!softBuffer) throw new Error('Missing soft body nodes')
  const positions = skin.getAttribute('position')
  const softness = skin.getAttribute('bust')
  const inverse = bone.turn.clone().invert()
  const across = new Vector3(1, 0, 0).applyQuaternion(inverse)
  // Only the inner patches can meet. Entries for the two sides are contiguous.
  const patches = sides.map((side) => side.filter((i) => Math.abs(positions.getX(i)) < 0.1))
  const vertices = patches.flat()
  const frame = new Float32Array(8)
  across.toArray(frame)
  new Uint32Array(frame.buffer).set([bone.body.index * 6, patches[0].length], 3)
  const data = new Float32Array(vertices.length * 16)
  const ids = new Uint32Array(data.buffer)
  const point = new Vector3()
  vertices.forEach((v, i) => {
    const at = i * 16
    point.fromBufferAttribute(positions, v).sub(bone.at).applyQuaternion(inverse).toArray(data, at)
    data[at + 3] = softness.getX(v)
    ids.set(on.nodes.subarray(v * 4, v * 4 + 4), at + 4)
    data.set(on.weights.subarray(v * 4, v * 4 + 4), at + 8)
    ids[at + 12] = v
  })
  const allocate = (size: number, usage: number = GPUBufferUsage.STORAGE) =>
    device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST })
  const params = allocate(frame.byteLength, GPUBufferUsage.UNIFORM)
  const bindings = allocate(data.byteLength)
  device.queue.writeBuffer(params, 0, frame)
  device.queue.writeBuffer(bindings, 0, data)
  const points = allocate(vertices.length * 16)
  const shifts = allocate(positions.count * 4)
  const module = device.createShaderModule({ code: source })
  const buffers = [params, bindings, world.bodyBuffer, softBuffer, points, shifts]
  const kernel = (entryPoint: string, used: number[]) => {
    const pipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module, entryPoint },
    })
    const group = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: used.map((binding) => ({ binding, resource: { buffer: buffers[binding] } })),
    })
    return (pass: GPUComputePassEncoder) => {
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, group)
      pass.dispatchWorkgroups(Math.ceil(vertices.length / 64))
    }
  }
  const place = kernel('place', [0, 1, 2, 3, 4])
  const separate = kernel('separate', [0, 1, 4, 5])
  const attribute = new StorageBufferAttribute(positions.count, 1)
  useExternalBuffer(renderer, attribute, shifts)
  return {
    shift: storage(attribute, 'float', positions.count).toReadOnly().element(vertexIndex),
    update() {
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginComputePass()
      place(pass)
      separate(pass)
      pass.end()
      device.queue.submit([encoder.finish()])
    },
    dispose() {
      for (const buffer of [params, bindings, points, shifts]) buffer.destroy()
    },
  }
}
