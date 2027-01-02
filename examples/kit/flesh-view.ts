// How a character with soft parts is drawn, and is not physics: one skin over bones and flesh.
//
// Each point of the skin knows how soft it is, from 0 to 1. Its hard place is where the bones carry
// it, as in any skinned mesh; its soft place is where the lattice of the flesh carries it
// (`SoftBody.skin`); it is drawn between the two. All is read from the buffers the simulation writes,
// in the vertex shader: nothing comes back to the CPU.

import type { Body, Hull, SoftBody, World } from 'force-gpu'
import {
  BufferAttribute,
  BufferGeometry,
  type ColorRepresentation,
  EdgesGeometry,
  Float32BufferAttribute,
  type Vector3,
} from 'three'
import {
  abs,
  attribute,
  cameraViewMatrix,
  cross,
  float,
  floor,
  fract,
  max,
  min,
  mix,
  mod,
  normalize,
  smoothstep,
  storage,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {
  LineBasicNodeMaterial,
  LineSegments,
  Mesh,
  type MeshStandardNodeMaterial,
  type Node,
  StorageBufferAttribute,
  type WebGPURenderer,
} from 'three/webgpu'
import { useExternalBuffer } from '../debug/particles.js'
import type { OnFlesh, Rest } from './flesh.js'

export type Vec3Node = Node<'vec3'>
export type FloatNode = Node<'float'>

/** The buffers of a world as the vertex shader reads them. */
export function buffersOf(renderer: WebGPURenderer, world: World) {
  const table = (buffer: GPUBuffer) => {
    const rows = buffer.size / 16
    const held = new StorageBufferAttribute(rows, 4)
    useExternalBuffer(renderer, held, buffer)
    return storage(held, 'vec4', rows).toReadOnly()
  }
  const bodies = table(world.bodyBuffer)
  const soft = world.softBuffer && table(world.softBuffer)
  /** A direction turned as a body is: row 1 of its six is its quaternion. */
  const turn = (body: Body, v: Vec3Node) => {
    const q = bodies.element(body.index * 6 + 1)
    return v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2)) as unknown as Vec3Node
  }
  /** A place from the middle of a body, in the world. */
  const place = (body: Body, v: Vec3Node) =>
    bodies.element(body.index * 6).xyz.add(turn(body, v)) as unknown as Vec3Node
  return { soft, turn, place }
}
export type Buffers = ReturnType<typeof buffersOf>

/** Puts a material's points and normals where the simulation has them, in the world. */
export function carried(material: MeshStandardNodeMaterial, place: Vec3Node, normal: Vec3Node) {
  material.positionNode = place
  material.normalNode = normalize(
    varying(cameraViewMatrix.mul(vec4(normal, 0)).xyz),
  ) as unknown as Vec3Node
}

/** A mesh whose points the GPU places: always drawn, with shadows. */
export function placed(geometry: BufferGeometry, material: MeshStandardNodeMaterial): Mesh {
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false // its points are not where the geometry says
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** A mesh that goes with a rigid body: its geometry is around `at`, or around the body's middle. */
export function onBody(
  buffers: Buffers,
  body: Body,
  geometry: BufferGeometry,
  material: MeshStandardNodeMaterial,
  at?: Vector3,
): Mesh {
  const local = attribute('position', 'vec3') as unknown as Vec3Node
  const from = (at ? local.sub(vec3(at.x, at.y, at.z)) : local) as unknown as Vec3Node
  carried(
    material,
    buffers.place(body, from),
    buffers.turn(body, attribute('normal', 'vec3') as unknown as Vec3Node),
  )
  return placed(geometry, material)
}

/**
 * Puts a skin on its bones and on its flesh. `hard` and `hardNormal`: where the bones carry each
 * point, and how they turn its normal. `softness`: how much it goes with the flesh, 0 to 1.
 */
export function overFlesh(
  buffers: Buffers,
  geometry: BufferGeometry,
  material: MeshStandardNodeMaterial,
  on: OnFlesh,
  softness: FloatNode,
  hard: Vec3Node,
  hardNormal: Vec3Node,
): void {
  geometry.setAttribute('fleshNodes', new Float32BufferAttribute(on.nodes, 4))
  geometry.setAttribute('fleshWeights', new Float32BufferAttribute(on.weights, 4))
  geometry.setAttribute('fleshNormal', new Float32BufferAttribute(on.normals, 3))
  const nodes = attribute('fleshNodes', 'vec4')
  const weights = attribute('fleshWeights', 'vec4')
  const rest = attribute('fleshNormal', 'vec3')
  let soft = vec3(0) as unknown as Vec3Node
  let normal = vec3(0) as unknown as Vec3Node
  if (buffers.soft) {
    for (const part of ['x', 'y', 'z', 'w'] as const) {
      const row = nodes[part].toInt().mul(4)
      const [x, y, z] = [1, 2, 3].map((k) => buffers.soft?.element(row.add(k)).xyz as Vec3Node)
      const bent = cross(y, z).mul(rest.x).add(cross(z, x).mul(rest.y)).add(cross(x, y).mul(rest.z))
      soft = soft.add(buffers.soft.element(row).xyz.mul(weights[part])) as unknown as Vec3Node
      normal = normal.add(bent.mul(weights[part])) as unknown as Vec3Node
    }
  }
  carried(
    material,
    mix(hard, soft, softness) as unknown as Vec3Node,
    mix(
      normalize(hardNormal),
      normalize(normal.add(vec3(0, 1e-9, 0))),
      softness,
    ) as unknown as Vec3Node,
  )
}

/** Lines that the GPU places, drawn over everything: what they show is inside the skin. */
function wires(geometry: BufferGeometry, place: Vec3Node, color: ColorRepresentation) {
  const material = new LineBasicNodeMaterial({ color, transparent: true, depthTest: false })
  material.positionNode = place
  const lines = new LineSegments(geometry, material)
  lines.frustumCulled = false
  lines.renderOrder = 1
  return lines
}

/** The collider of a hull as lines, where the body has it: its edges, without those inside a flat face. */
export function hullWires(buffers: Buffers, body: Body, hull: Hull, color: ColorRepresentation) {
  const solid = new BufferGeometry()
  solid.setAttribute('position', new BufferAttribute(hull.positions, 3))
  solid.setIndex(new BufferAttribute(hull.indices, 1))
  const local = attribute('position', 'vec3') as unknown as Vec3Node
  return wires(new EdgesGeometry(solid), buffers.place(body, local), color)
}

/**
 * The collider of a soft body as lines, bent as it is now: the closed surface it was made with. That
 * one is too fine to be read, so of all its points in a cube `apart` meters wide one is drawn.
 */
export function softWires(
  buffers: Buffers,
  body: SoftBody,
  { surface, indices }: Pick<Rest, 'surface' | 'indices'>,
  color: ColorRepresentation,
  apart = 0.018,
) {
  const points: number[] = [] // those drawn
  const cubes = new Map<string, number>()
  const drawn = Array.from({ length: surface.length / 3 }, (_, i) => {
    const point = surface.subarray(i * 3, i * 3 + 3)
    const cube = Array.from(point, (v) => Math.floor(v / apart)).join()
    const known = cubes.get(cube)
    if (known !== undefined) return known
    cubes.set(cube, cubes.size)
    points.push(...point)
    return cubes.size - 1
  })
  const count = cubes.size
  const edges = new Set<number>()
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [drawn[indices[i + k]], drawn[indices[i + ((k + 1) % 3)]]]
      // once, for the two triangles it is between
      if (a !== b) edges.add(Math.min(a, b) * count + Math.max(a, b))
    }
  }
  const skin = body.skin(Float32Array.from(points))
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
  geometry.setAttribute('fleshNodes', new Float32BufferAttribute(skin.nodes, 4))
  geometry.setAttribute('fleshWeights', new Float32BufferAttribute(skin.weights, 4))
  geometry.setIndex([...edges].flatMap((edge) => [Math.floor(edge / count), edge % count]))
  const nodes = attribute('fleshNodes', 'vec4')
  const weights = attribute('fleshWeights', 'vec4')
  let place = vec3(0) as unknown as Vec3Node
  for (const part of ['x', 'y', 'z', 'w'] as const) {
    const node = buffers.soft?.element(nodes[part].toInt().mul(4)).xyz as Vec3Node
    place = place.add(node.mul(weights[part])) as unknown as Vec3Node
  }
  return wires(geometry, place, color)
}

/**
 * Squares in two greys, `size` meters wide, each with a small cross, red, blue or yellow: how the skin
 * stretches can be seen. The `uv` of the mesh must be in meters: see model/flatten.mjs.
 */
export function checks(size: number): Vec3Node {
  const at = uv().div(size)
  const cell = floor(at)
  const inside = abs(fract(at).sub(0.5))
  const odd = mod(cell.x.add(cell.y), 2)
  const cross = float(1).sub(
    smoothstep(0.025, 0.05, min(inside.x, inside.y)).max(
      smoothstep(0.13, 0.16, max(inside.x, inside.y)),
    ),
  )
  // red, blue or yellow, by the place of the square
  const kind = mod(cell.x.add(cell.y.mul(2)).add(300), 3)
  const colored = mix(
    mix(vec3(0.62, 0.1, 0.16), vec3(0.08, 0.36, 0.52), smoothstep(0.4, 0.6, kind)),
    vec3(0.66, 0.56, 0.14),
    smoothstep(1.4, 1.6, kind),
  )
  const grey = mix(vec3(0.56, 0.54, 0.51), vec3(0.24, 0.26, 0.28), odd)
  return mix(grey, colored, cross.mul(0.75)) as unknown as Vec3Node
}
