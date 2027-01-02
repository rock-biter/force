// How the mannequin is drawn, and is not physics: its checks, its light.

import type { Body } from 'force-gpu'
import type { BufferGeometry, Quaternion, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  abs,
  attribute,
  float,
  fwidth,
  mix,
  normalView,
  screenUV,
  smoothstep,
  step,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {
  AmbientLight,
  DirectionalLight,
  type Mesh,
  MeshStandardNodeMaterial,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu'
import type { OnFlesh } from '../kit/flesh.js'
import {
  type Buffers,
  checks,
  type FloatNode,
  overFlesh,
  placed,
  type Vec3Node,
} from '../kit/flesh-view.js'
import type { Size } from './chest.js'
import { ARM, CUTS } from './model/cuts.js'

/** The model: see model/make.mjs. */
export interface Mannequin {
  /** With `bust`, two numbers a point: how soft it is, and how much light its folds leave. */
  skin: BufferGeometry
  /** The closed surface of the left breast, with its root inside the chest. */
  flesh: BufferGeometry
}

const models = {
  small: new URL('./mannequin-small.glb', import.meta.url),
  medium: new URL('./mannequin.glb', import.meta.url),
  large: new URL('./mannequin-large.glb', import.meta.url),
}

export async function loadMannequin(size: Size): Promise<Mannequin> {
  const url = models[size].href
  const { scene } = await new GLTFLoader().loadAsync(url)
  const part = (name: string) =>
    (scene.getObjectByName(name) as unknown as { geometry: BufferGeometry }).geometry
  const skin = part('skin')
  skin.setAttribute('bust', skin.getAttribute('_bust'))
  skin.deleteAttribute('_bust')
  return { skin, flesh: part('flesh') }
}

/** The body that holds the flesh, and where in the model it is and how it is turned there. */
export interface Bone {
  body: Body
  at: Vector3
  turn: Quaternion
}

const CHECK = 0.022 // meters: how wide a square is

export function skinMesh(
  buffers: Buffers,
  geometry: BufferGeometry,
  bone: Bone,
  tied: OnFlesh,
  shift: FloatNode,
): { mesh: Mesh; plain: { value: number } } {
  const local = attribute('position', 'vec3') as unknown as Vec3Node
  const bust = attribute('bust', 'vec2')
  const { body, at } = bone
  const { x, y, z, w } = bone.turn.clone().invert()
  /** As the bone sees a direction of the model. */
  const seen = (v: Vec3Node) => {
    const q = vec3(x, y, z)
    return v.add(q.cross(q.cross(v).add(v.mul(w))).mul(2)) as unknown as Vec3Node
  }
  const material = new MeshStandardNodeMaterial({ roughness: 0.72 })
  overFlesh(
    buffers,
    geometry,
    material,
    tied,
    bust.x as unknown as FloatNode,
    buffers.place(body, seen(local.sub(vec3(at.x, at.y, at.z)) as unknown as Vec3Node)),
    buffers.turn(body, seen(attribute('normal', 'vec3') as unknown as Vec3Node)),
  )
  const point = material.positionNode as unknown as Vec3Node
  const across = buffers.turn(body, seen(vec3(1, 0, 0) as unknown as Vec3Node))
  material.positionNode = point.add(across.mul(shift))
  const plain = uniform(0) // 1: cloth in place of the checks
  const p = varying(local) as unknown as Vec3Node
  const light = varying(bust.y)
  // wood where the mannequin is cut flat: the neck, the hips, the arms
  const left = vec3(abs(p.x), p.y, p.z)
  const on = ({ at, out }: { at: number[]; out: number[] }) => {
    const from = left
      .sub(vec3(at[0], at[1], at[2]))
      .dot(vec3(out[0], out[1], out[2]))
      .negate()
    const pixel = fwidth(from)
    return smoothstep(float(0.002).add(pixel), float(0.002).sub(pixel), from)
  }
  const arm = on(CUTS.arm)
    .mul(step(ARM.out, left.x))
    .mul(step(ARM.up, p.y))
    .mul(step(p.z, ARM.front))
  const cut = on(CUTS.neck).max(on(CUTS.hips)).max(arm)
  const cloth = mix(checks(CHECK), vec3(0.6, 0.57, 0.52), plain)
  const color = mix(cloth, vec3(0.3, 0.17, 0.09), cut)
  material.colorNode = vec4(color.mul(light.mul(0.6).add(0.4)), 1)
  material.aoNode = light as unknown as FloatNode
  return { mesh: placed(geometry, material), plain: plain as unknown as { value: number } }
}

/** A room for one thing: a grey wall, one light with shadows and one behind. */
export function light(view: Scene, renderer: WebGPURenderer): void {
  renderer.shadowMap.enabled = true
  view.backgroundNode = mix(
    vec3(0.33, 0.37, 0.41),
    vec3(0.08, 0.09, 0.105),
    smoothstep(0, 1, screenUV.y),
  ) as unknown as typeof view.backgroundNode
  const key = new DirectionalLight(0xfff1e0, 2.6)
  key.position.set(-1.6, 2, 1.9)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, far: 6 })
  key.shadow.normalBias = 0.0025
  key.shadow.radius = 1.5
  const rim = new DirectionalLight(0xa9c8ff, 1.7)
  rim.position.set(2, 1, -2)
  const fill = new DirectionalLight(0xc8d8ff, 0.45)
  fill.position.set(2.2, 0.2, 2)
  view.add(key, rim, fill, new AmbientLight(0xd4dce8, 0.8))
}

/** A clear pane seen head on, with darker edges when seen from the side. */
export function glass(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    color: 0x9fd8cc,
    roughness: 0.1,
    transparent: true,
    depthWrite: false,
  })
  const along = float(1).sub(abs(normalView.z))
  material.opacityNode = along.pow(2).mul(0.75).add(0.1) as unknown as FloatNode
  return material
}
