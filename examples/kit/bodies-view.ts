// The rigid bodies as three.js draws them, straight from the buffer the world writes.

import type { World } from 'force-gpu'
import {
  cameraViewMatrix,
  cross,
  instanceIndex,
  mix,
  normalGeometry,
  positionGeometry,
  step,
  storage,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  MeshBasicNodeMaterial,
  type Node,
  SphereGeometry,
  StorageInstancedBufferAttribute,
  type WebGPURenderer,
} from 'three/webgpu'
import { shade, useExternalBuffer } from '../debug/particles.js'

/**
 * The bodies, drawn `count` times each way: as a box of side 2 and as a ball of radius 1, which
 * the vertex shader scales by the body's half sizes, turns by its quaternion and moves to its
 * center, all read from the buffer the simulation writes. A body is drawn in the one mesh of its
 * shape, and shrunk to nothing in the other. A ball has eight patches of two shades, so that one
 * can see it turn. With `hand: false` the kinematic bodies (decision 069) are not drawn: for a page
 * that draws its hand in its own way.
 */
export function crateMesh(
  renderer: WebGPURenderer,
  crates: GPUBuffer,
  count: number,
  { hand = true }: { hand?: boolean } = {},
): Group {
  const SETS = 6 // sets of four numbers a body: the struct Crate of crates.wgsl
  const attribute = new StorageInstancedBufferAttribute(count * SETS, 4)
  useExternalBuffer(renderer, attribute, crates)
  const data = storage(attribute, 'vec4', count * SETS).toReadOnly()
  const row = instanceIndex.mul(SETS)
  const center = data.element(row).xyz
  const turn = data.element(row.add(1))
  const half = data.element(row.add(4)).xyz
  const shape = data.element(row.add(5)).x // 0 a box, 1 a ball
  const kinematic = data.element(row.add(5)).z // 1 for a body that who uses the engine moves
  /** v turned by the quaternion `turn`, as in crates.wgsl. */
  const rotate = (v: Node<'vec3'>) =>
    v.add(cross(turn.xyz, cross(turn.xyz, v).add(v.mul(turn.w))).mul(2))
  // A color for each body, from its number: shades of wood.
  const tint = instanceIndex.toFloat().mul(0.618).fract().mul(0.35).add(0.65)

  /** One of the two meshes: `ball` says which shape it draws. */
  const meshOf = (ball: boolean) => {
    const material = new MeshBasicNodeMaterial()
    const ofShape = ball ? shape : shape.oneMinus() // 1 for a body of this mesh's shape
    const mine = hand ? ofShape : ofShape.mul(kinematic.oneMinus())
    material.positionNode = rotate(positionGeometry.mul(half).mul(mine)).add(center)
    const normal = varying(cameraViewMatrix.mul(vec4(rotate(normalGeometry), 0)).xyz)
    const light = shade(normal.normalize())
    // the eight parts of a ball its three planes cut it in, one shade and the other in turn
    const patch = step(0, positionGeometry.x.mul(positionGeometry.y).mul(positionGeometry.z))
    const wood = ball
      ? mix(vec3(0.55, 0.36, 0.2), vec3(0.86, 0.62, 0.36), patch)
      : vec3(0.8, 0.56, 0.3)
    material.colorNode = wood.mul(tint).mul(light.diffuse).add(light.specular.mul(0.3))
    const geometry = ball ? new SphereGeometry(1, 32, 16) : new BoxGeometry(2, 2, 2)
    const mesh = new InstancedMesh(geometry, material, count)
    mesh.frustumCulled = false // three.js does not know where the shader puts the bodies
    return mesh
  }
  return new Group().add(meshOf(false), meshOf(true))
}

/** Draws only the first `count` bodies of the buffer: those a world holds now. */
export function drawBodies(mesh: Group, count: number): void {
  for (const part of mesh.children as InstancedMesh[]) part.count = count
}

/**
 * The bodies of a world, drawn from its buffer: `group` goes in the scene once, and `draw`, at
 * every frame, draws those the world holds now. The meshes are made again when an `init` gave the
 * world a larger buffer, since a scene that needs more room gets another one.
 */
export function bodiesView(
  renderer: WebGPURenderer,
  world: World,
  options: { hand?: boolean } = {},
): { group: Group; draw: () => void } {
  const group = new Group()
  let buffer: GPUBuffer | undefined
  let mesh: Group | undefined
  return {
    group,
    draw() {
      if (!world.isStarted) {
        if (mesh) drawBodies(mesh, 0)
        return
      }
      if (world.bodyBuffer !== buffer) {
        if (mesh) {
          group.remove(mesh)
          for (const part of mesh.children as InstancedMesh[]) {
            part.geometry.dispose()
            ;(part.material as MeshBasicNodeMaterial).dispose()
          }
        }
        buffer = world.bodyBuffer
        mesh = crateMesh(renderer, buffer, world.bodyRoom, options)
        group.add(mesh)
      }
      if (mesh) drawBodies(mesh, world.bodyCount)
    },
  }
}
