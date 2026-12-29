// Draws a mesh carried by a soft body that holds its shape (decision 132): the mesh bends as the
// body does. Not physics: the engine keeps, for each node of the body's lattice, where it is and
// how the body is bent around it, and `body.skin` ties each point of the mesh to four nodes. The
// vertex shader below does the rest, as a skinned mesh does with its bones.
//
// The engine's buffer is read where it is, with no copy (see ../debug/particles.ts).

import type { SoftBody, World } from 'force-gpu'
import { type BufferGeometry, Color, Float32BufferAttribute } from 'three'
import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cross,
  normalize,
  storage,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  StorageBufferAttribute,
  type WebGPURenderer,
} from 'three/webgpu'
import { shade, useExternalBuffer } from '../debug/particles.js'

/** A soft body, and the mesh to draw on it. */
export interface SoftSkin {
  body: SoftBody
  /** In meters, as the body's shape is given: around the origin, not moved and not turned. */
  geometry: BufferGeometry
  color: number
}

/** The meshes of soft bodies, drawn as the bodies bend. Call it once the world has started. */
export function softView(renderer: WebGPURenderer, world: World, skins: SoftSkin[]): Group {
  const group = new Group()
  const buffer = world.softBuffer
  if (!buffer) return group
  // four sets of four numbers for each node: where it is, then three columns
  const rows = buffer.size / 16
  const held = new StorageBufferAttribute(rows, 4)
  useExternalBuffer(renderer, held, buffer)
  const table = storage(held, 'vec4', rows).toReadOnly()
  for (const { body, geometry, color } of skins) {
    const skin = body.skin(geometry.getAttribute('position').array)
    geometry.setAttribute('skinNodes', new Float32BufferAttribute(Float32Array.from(skin.nodes), 4))
    geometry.setAttribute('skinWeights', new Float32BufferAttribute(skin.weights, 4))
    const nodes = attribute('skinNodes', 'vec4')
    const weights = attribute('skinWeights', 'vec4')
    const facing = attribute('normal', 'vec3')
    let place = vec3(0) as unknown as Node<'vec3'>
    let outward = vec3(0) as unknown as Node<'vec3'>
    for (const part of ['x', 'y', 'z', 'w'] as const) {
      const row = nodes[part].toInt().mul(4)
      const weight = weights[part]
      const x = table.element(row.add(1)).xyz
      const y = table.element(row.add(2)).xyz
      const z = table.element(row.add(3)).xyz
      place = place.add(table.element(row).xyz.mul(weight)) as unknown as Node<'vec3'>
      // a normal turns as the areas do: by the cross products of the columns
      const bent = cross(y, z)
        .mul(facing.x)
        .add(cross(z, x).mul(facing.y))
        .add(cross(x, y).mul(facing.z))
      outward = outward.add(bent.mul(weight)) as unknown as Node<'vec3'>
    }
    const material = new MeshBasicNodeMaterial()
    const seen = varying(cameraViewMatrix.mul(vec4(outward, 0)).xyz)
    material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place, 1)))
    const { diffuse, specular } = shade(normalize(seen) as unknown as Node<'vec3'>)
    const tint = uniform(new Color(color)) as unknown as Node<'vec3'>
    material.colorNode = vec4(tint.mul(diffuse).add(specular.mul(0.25)), 1)
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false // its points are where the GPU puts them
    group.add(mesh)
  }
  return group
}
