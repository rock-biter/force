// Joints as three.js draws them. The engine moves the bodies; a joint is drawn between two points,
// each fixed on a body or in the world, and the vertex shader finds where they are now from the
// buffer of the bodies: nothing is copied. A tube goes from one to the other, a coil stretches
// between them as a spring does, and a ball sits on the first.

import { BODY_FLOATS, type Body, type Quat, type Vec3, type World } from 'force-gpu'
import {
  attribute,
  cameraViewMatrix,
  cross,
  length,
  max,
  mix,
  normalGeometry,
  normalize,
  positionGeometry,
  select,
  storage,
  varying,
  vec3,
  vec4,
} from 'three/tsl'
import {
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshBasicNodeMaterial,
  type Node,
  Quaternion,
  SphereGeometry,
  StorageBufferAttribute,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu'
import { shade, useExternalBuffer } from '../debug/particles.js'

/** Where a body stands when its joints are made. */
export interface Pose {
  body: Body
  position: Vec3
  turn?: Quat
}
export interface Mark {
  as: 'tube' | 'coil' | 'ball'
  /** The two points, in the world as things stand at the start: each on a body, or on none. */
  from: { at: Vec3; on?: Pose }
  to: { at: Vec3; on?: Pose }
  /** How thick a tube is, how wide a coil or a ball: a radius, in meters. */
  radius: number
  color: number
  /** Asked at every frame: a mark that is gone is not drawn. Default: always there. */
  there?: () => boolean
}

const COIL_TURNS = 8
const COIL_STEPS = 128
const COIL_SIDES = 6

/** A coil around y, from 0 to 1 along it: its height is stretched by the shader, its wire is not. */
function coilGeometry(): BufferGeometry {
  const geometry = new CylinderGeometry(1, 1, 1, COIL_SIDES, COIL_STEPS, true)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const p = new Vector3()
  for (let k = 0; k < position.count; k++) {
    p.fromBufferAttribute(position, k)
    const t = p.y + 0.5
    const angle = t * COIL_TURNS * 2 * Math.PI
    // the wire runs around: its section lies along the radius of the coil and along y
    const out = 1 + p.x * 0.18
    position.setXYZ(k, Math.cos(angle) * out, t + p.z * 0.012, Math.sin(angle) * out)
    normal.setXYZ(k, Math.cos(angle) * p.x, p.z, Math.sin(angle) * p.x)
  }
  return geometry
}

export function jointsView(
  renderer: WebGPURenderer,
  world: World,
  marks: readonly Mark[],
): { group: Group; draw: () => void } {
  const SETS = BODY_FLOATS / 4
  const bodies = new StorageBufferAttribute(world.bodyRoom * SETS, 4)
  useExternalBuffer(renderer, bodies, world.bodyBuffer)
  const data = storage(bodies, 'vec4', world.bodyRoom * SETS).toReadOnly()
  const spin = (q: Node<'vec4'>, v: Node<'vec3'>) =>
    v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2))
  /** Where a point is now: xyz on the body whose row is w, or in the world with w below 0. */
  const placed = (name: string) => {
    const point = attribute(name, 'vec4') as unknown as Node<'vec4'>
    const row = max(point.w, 0).toInt().mul(SETS)
    const on = data.element(row).xyz.add(spin(data.element(row.add(1)), point.xyz))
    return select(point.w.lessThan(0), point.xyz, on)
  }
  /** The same point as the body sees it, with the row of the body. */
  const local = ({ at, on }: Mark['from']): number[] => {
    if (!on) return [...at, -1]
    const arm = new Vector3(...at).sub(new Vector3(...on.position))
    arm.applyQuaternion(new Quaternion(...(on.turn ?? [0, 0, 0, 1])).invert())
    return [...arm.toArray(), on.body.index]
  }

  const group = new Group()
  const looks: { mine: readonly Mark[]; size: InstancedBufferAttribute }[] = []
  for (const as of ['tube', 'coil', 'ball'] as const) {
    const mine = marks.filter((mark) => mark.as === as)
    if (mine.length === 0) continue
    const geometry =
      as === 'tube'
        ? new CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0)
        : as === 'coil'
          ? coilGeometry()
          : new SphereGeometry(1, 20, 12)
    const own = (name: string, values: number[], size: number) => {
      const made = new InstancedBufferAttribute(new Float32Array(values), size)
      geometry.setAttribute(name, made)
      return made
    }
    own(
      'jointFrom',
      mine.flatMap(({ from }) => local(from)),
      4,
    )
    own(
      'jointTo',
      mine.flatMap(({ to }) => local(to)),
      4,
    )
    own(
      'jointColor',
      mine.flatMap(({ color }) => new Color(color).toArray()),
      3,
    )
    const size = own(
      'jointSize',
      mine.map(({ radius }) => radius),
      1,
    )
    const from = placed('jointFrom')
    const along = placed('jointTo').sub(from)
    const radius = attribute('jointSize', 'float') as unknown as Node<'float'>
    // two directions across the line, for a circle around it
    const far = max(length(along), 1e-5)
    const way = along.div(far)
    const aside = normalize(
      cross(way, select(way.y.abs().greaterThan(0.9), vec3(1, 0, 0), vec3(0, 1, 0))),
    )
    const other = cross(aside, way)
    const across = (v: Node<'vec3'>) => aside.mul(v.x).add(other.mul(v.z))
    const material = new MeshBasicNodeMaterial()
    const p = positionGeometry
    material.positionNode =
      as === 'ball'
        ? from.add(p.mul(radius))
        : mix(from, from.add(along), p.y).add(across(p).mul(radius))
    const normal =
      as === 'ball' ? normalGeometry : across(normalGeometry).add(way.mul(normalGeometry.y))
    const light = shade(varying(cameraViewMatrix.mul(vec4(normal, 0)).xyz).normalize())
    const color = varying(attribute('jointColor', 'vec3') as unknown as Node<'vec3'>)
    material.colorNode = color.mul(light.diffuse).add(light.specular.mul(0.3))
    const mesh = new InstancedMesh(geometry, material, mine.length)
    mesh.frustumCulled = false // three.js does not know where the shader puts them
    group.add(mesh)
    looks.push({ mine, size })
  }
  return {
    group,
    draw() {
      for (const { mine, size } of looks) {
        mine.forEach((mark, k) => {
          const now = (mark.there?.() ?? true) ? mark.radius : 0
          if (size.getX(k) === now) return
          size.setX(k, now)
          size.needsUpdate = true
        })
      }
    },
  }
}
