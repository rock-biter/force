// How the dog is drawn, and is not physics: one skin over bones and soft bodies.
//
// Each point of the skin knows how much it goes with a lip, from 0 to 1. Its hard place is where the
// bones carry it, as in any skinned mesh; its soft place is where the lattice of the lip carries it
// (`SoftBody.skin`); it is drawn between the two. Where the lip is held by the skull the two places
// are the same, so the skin has no seam. All is read from the buffers the simulation writes, in the
// vertex shader: nothing comes back to the CPU.

import type { Body, World } from 'force-gpu'
import { type BufferGeometry, Color, Float32BufferAttribute, type Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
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
  normalView,
  screenUV,
  smoothstep,
  storage,
  uniform,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {
  AmbientLight,
  DirectionalLight,
  Mesh,
  MeshStandardNodeMaterial,
  type Node,
  type Scene,
  StorageBufferAttribute,
  type WebGPURenderer,
} from 'three/webgpu'
import { useExternalBuffer } from '../debug/particles.js'

type Vec3Node = Node<'vec3'>
type FloatNode = Node<'float'>

/** The model: see model/README.md. */
export interface Dog {
  /** With `dog`, four numbers a point: how soft, how much it goes with the head, light, black. */
  skin: BufferGeometry
  eyes: BufferGeometry
  teeth: BufferGeometry
  /** The closed surface of the left lip, with its root inside the head. */
  lip: BufferGeometry
}

export async function loadDog(): Promise<Dog> {
  const { scene } = await new GLTFLoader().loadAsync(new URL('bulldog.glb', import.meta.url).href)
  const part = (name: string) => {
    const mesh = scene.getObjectByName(name) as unknown as { geometry: BufferGeometry }
    return mesh.geometry
  }
  const skin = part('skin')
  skin.setAttribute('dog', skin.getAttribute('_dog'))
  skin.deleteAttribute('_dog')
  return { skin, eyes: part('eyes'), teeth: part('teeth'), lip: part('lip') }
}

/** A bone: a rigid body, and the place of the model it was put at, not turned. */
export interface Bone {
  body: Body
  at: Vector3
}

/** The points of the skin on a lip: which they are, and where they go. */
export interface OnLip {
  /** For each point of the skin, four nodes of `world.softBuffer`, four weights. */
  nodes: Float32Array
  weights: Float32Array
  /** The normal of each point of the skin with no weight in the lip. */
  normals: Float32Array
}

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
type Buffers = ReturnType<typeof buffersOf>

/** Puts a material's points and normals where the simulation has them, in the world. */
function carried(material: MeshStandardNodeMaterial, place: Vec3Node, normal: Vec3Node): void {
  material.positionNode = place
  material.normalNode = normalize(
    varying(cameraViewMatrix.mul(vec4(normal, 0)).xyz),
  ) as unknown as Vec3Node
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
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false // its points are where the GPU puts them
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** Squares of 5 cm in two greys, each with a small cross: how the skin stretches can be seen. */
function checks(): Vec3Node {
  const at = uv().div(0.05)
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

/** The skin of the dog, on its two bones and its two lips. */
export function skinMesh(
  buffers: Buffers,
  geometry: BufferGeometry,
  head: Bone,
  chest: Bone,
  lips: OnLip,
): { mesh: Mesh; plain: { value: number } } {
  geometry.setAttribute('lipNodes', new Float32BufferAttribute(lips.nodes, 4))
  geometry.setAttribute('lipWeights', new Float32BufferAttribute(lips.weights, 4))
  geometry.setAttribute('lipNormal', new Float32BufferAttribute(lips.normals, 3))
  const local = attribute('position', 'vec3') as unknown as Vec3Node
  const facing = attribute('normal', 'vec3') as unknown as Vec3Node
  const dog = attribute('dog', 'vec4')
  const on = (bone: Bone) =>
    buffers.place(
      bone.body,
      local.sub(vec3(bone.at.x, bone.at.y, bone.at.z)) as unknown as Vec3Node,
    )
  // the bones, as in any skinned mesh: the neck is between the two
  const hard = mix(on(chest), on(head), dog.y)
  const hardNormal = mix(buffers.turn(chest.body, facing), buffers.turn(head.body, facing), dog.y)
  // the lips: as ../kit/soft-view.ts
  const nodes = attribute('lipNodes', 'vec4')
  const weights = attribute('lipWeights', 'vec4')
  const rest = attribute('lipNormal', 'vec3')
  let soft = vec3(0) as unknown as Vec3Node
  let softNormal = vec3(0) as unknown as Vec3Node
  if (buffers.soft) {
    for (const part of ['x', 'y', 'z', 'w'] as const) {
      const row = nodes[part].toInt().mul(4)
      const [x, y, z] = [1, 2, 3].map((k) => buffers.soft?.element(row.add(k)).xyz as Vec3Node)
      const bent = cross(y, z).mul(rest.x).add(cross(z, x).mul(rest.y)).add(cross(x, y).mul(rest.z))
      soft = soft.add(buffers.soft.element(row).xyz.mul(weights[part])) as unknown as Vec3Node
      softNormal = softNormal.add(bent.mul(weights[part])) as unknown as Vec3Node
    }
  }
  const material = new MeshStandardNodeMaterial({ roughness: 0.62 })
  carried(
    material,
    mix(hard, soft, dog.x) as unknown as Vec3Node,
    mix(
      normalize(hardNormal),
      normalize(softNormal.add(vec3(0, 1e-9, 0))),
      dog.x,
    ) as unknown as Vec3Node,
  )
  const plain = uniform(0) // 1: with the colors of a dog in place of the checks
  const light = varying(dog.z)
  const black = varying(dog.w)
  // a fawn dog with a darker mask
  const mask = varying(
    smoothstep(0.12, 0.42, local.z.sub(local.y.mul(0.35))),
  ) as unknown as FloatNode
  const fur = mix(vec3(0.62, 0.4, 0.23), vec3(0.2, 0.13, 0.1), mask.mul(0.75))
  const color = mix(mix(checks(), fur, plain), vec3(0.025, 0.022, 0.022), black)
  material.colorNode = vec4(color.mul(light.mul(0.75).add(0.25)), 1)
  material.aoNode = light as unknown as FloatNode
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.receiveShadow = true
  return { mesh, plain: plain as unknown as { value: number } }
}

/** Glass: nearly nothing where one looks through it, green where one looks along it. */
export function glass(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.1, transparent: true })
  material.color = new Color(0x9fd8cc)
  material.depthWrite = false
  const along = float(1).sub(abs(normalView.z)) // 0 facing the eye, 1 at the rim
  material.opacityNode = along.pow(2).mul(0.75).add(0.1) as unknown as FloatNode
  return material
}

/** A room for one thing: blue above, black below, one light with shadows and one behind. */
export function light(view: Scene, renderer: WebGPURenderer): void {
  renderer.shadowMap.enabled = true
  view.backgroundNode = mix(
    vec3(0.16, 0.23, 0.29),
    vec3(0.006, 0.007, 0.008),
    smoothstep(0, 1, screenUV.y),
  ) as unknown as typeof view.backgroundNode
  const key = new DirectionalLight(0xfff4e6, 2.6)
  key.position.set(-1.8, 2.6, 2.4)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, far: 8 })
  key.shadow.normalBias = 0.02
  key.shadow.radius = 4
  const rim = new DirectionalLight(0x9cc4ff, 1.6)
  rim.position.set(2.4, 1.2, -2.2)
  const fill = new DirectionalLight(0xbfd4ff, 0.5)
  fill.position.set(2.5, 0, 2.5)
  view.add(key, rim, fill, new AmbientLight(0xc8d4e4, 0.9))
}
