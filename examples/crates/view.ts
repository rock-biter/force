// The crates as three.js draws them, straight from the buffer the simulation writes.

import {
  cameraViewMatrix,
  cross,
  instanceIndex,
  normalGeometry,
  positionGeometry,
  storage,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {
  BoxGeometry,
  InstancedMesh,
  MeshBasicNodeMaterial,
  type Node,
  StorageInstancedBufferAttribute,
  type WebGPURenderer,
} from 'three/webgpu'
import { shade, useExternalBuffer } from '../debug/particles.js'

/**
 * The crates as one mesh drawn `count` times: a box of side 2, which the vertex shader scales by
 * the crate's half sizes, turns by its quaternion and moves to its center, all read from the
 * buffer the simulation writes.
 */
export function crateMesh(
  renderer: WebGPURenderer,
  crates: GPUBuffer,
  count: number,
): InstancedMesh {
  const attribute = new StorageInstancedBufferAttribute(count * 5, 4)
  useExternalBuffer(renderer, attribute, crates)
  const data = storage(attribute, 'vec4', count * 5).toReadOnly()
  const row = instanceIndex.mul(5)
  const center = data.element(row).xyz
  const turn = data.element(row.add(1))
  const half = data.element(row.add(4)).xyz
  /** v turned by the quaternion `turn`, as in crates.wgsl. */
  const rotate = (v: Node<'vec3'>) =>
    v.add(cross(turn.xyz, cross(turn.xyz, v).add(v.mul(turn.w))).mul(2))

  const material = new MeshBasicNodeMaterial()
  material.positionNode = rotate(positionGeometry.mul(half)).add(center)
  const normal = varying(cameraViewMatrix.mul(vec4(rotate(normalGeometry), 0)).xyz)
  const light = shade(normal.normalize())
  // A color for each crate, from its number: shades of wood.
  const tint = instanceIndex.toFloat().mul(0.618).fract().mul(0.35).add(0.65)
  material.colorNode = vec3(0.8, 0.56, 0.3)
    .mul(tint)
    .mul(light.diffuse)
    .add(light.specular.mul(0.3))

  const mesh = new InstancedMesh(new BoxGeometry(2, 2, 2), material, count)
  mesh.frustumCulled = false // three.js does not know where the shader puts the crates
  return mesh
}
