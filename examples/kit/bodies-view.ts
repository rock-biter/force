// The rigid bodies as three.js draws them, straight from the buffer the world writes.

import type { Compound, Hull, World } from 'force-gpu'
import {
  abs,
  cameraViewMatrix,
  clamp,
  cross,
  instanceIndex,
  min,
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
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Group,
  InstancedMesh,
  MeshBasicNodeMaterial,
  type Node,
  Quaternion,
  SphereGeometry,
  StorageInstancedBufferAttribute,
  type WebGPURenderer,
} from 'three/webgpu'
import { shade, useExternalBuffer } from '../debug/particles.js'

/**
 * The bodies, drawn `count` times each way: as a box of side 2, as a ball of radius 1 and as a
 * capsule of radius 1 and straight part 2, which the vertex shader scales by the body's half
 * sizes, turns by its quaternion and moves to its center, all read from the buffer the simulation
 * writes. A body is drawn in the one mesh of its shape, and shrunk to nothing in the others. A
 * capsule is not scaled whole: its straight part is stretched to the body's, and its two ends are
 * scaled by its radius. A ball and a capsule have eight patches of two shades, so that one can see
 * them turn. With `hand: false` the kinematic bodies (decision 069) are not drawn: for a page that
 * draws its hand in its own way. With `palette`, a body takes the color of its material in place
 * of the shades of wood: the color at the place of the material's number in the world, where 0 is
 * the world's own and the others follow in the order their bodies were given.
 */
/** How the bodies are drawn: see `crateMesh`. */
export interface BodiesLook {
  hand?: boolean
  palette?: readonly (readonly [number, number, number])[]
  /**
   * The convex hulls to draw (decision 115): each as the hull gives itself to be drawn, for the
   * bodies whose row says its number, which `world.shapeOf(hull)` gives.
   */
  hulls?: readonly { hull: Hull; shape: number }[]
  /** The bodies made of several parts to draw (decision 118): each part with its own shape. */
  compounds?: readonly { compound: Compound; shape: number }[]
}

/**
 * The geometry of a body made of several parts: that of each part, turned and placed as the
 * compound keeps it, all in one, with a vertex for each corner of each triangle.
 */
function compoundGeometry(compound: Compound): BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  for (const part of compound.parts) {
    const { shape } = part
    const own =
      'hull' in shape
        ? hullGeometry(shape.hull)
        : 'ball' in shape
          ? new SphereGeometry(shape.ball, 24, 12)
          : 'capsule' in shape
            ? new CapsuleGeometry(shape.capsule[0], shape.capsule[1], 6, 20, 1)
            : new BoxGeometry(...shape.box)
    const flat = own.index ? own.toNonIndexed() : own
    flat.applyQuaternion(new Quaternion(...part.turn))
    flat.translate(...part.position)
    positions.push(...(flat.getAttribute('position').array as Float32Array))
    normals.push(...(flat.getAttribute('normal').array as Float32Array))
    flat.dispose()
    if (flat !== own) own.dispose()
  }
  const all = new BufferGeometry()
  all.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  all.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  return all
}

/** The geometry of a hull, as it collides: its triangles with flat faces. */
function hullGeometry(hull: Hull): BufferGeometry {
  const indexed = new BufferGeometry()
  indexed.setAttribute('position', new BufferAttribute(hull.positions, 3))
  indexed.setIndex(new BufferAttribute(hull.indices, 1))
  // a vertex for each corner of each triangle, so that every face has a normal of its own
  const flat = indexed.toNonIndexed()
  flat.computeVertexNormals()
  indexed.dispose()
  return flat
}

export function crateMesh(
  renderer: WebGPURenderer,
  crates: GPUBuffer,
  count: number,
  { hand = true, palette, hulls = [], compounds = [] }: BodiesLook = {},
): Group {
  const SETS = 6 // sets of four numbers a body: the struct Crate of crates.wgsl
  const attribute = new StorageInstancedBufferAttribute(count * SETS, 4)
  useExternalBuffer(renderer, attribute, crates)
  const data = storage(attribute, 'vec4', count * SETS).toReadOnly()
  const row = instanceIndex.mul(SETS)
  const center = data.element(row).xyz
  const turn = data.element(row.add(1))
  const half = data.element(row.add(4)).xyz
  const shape = data.element(row.add(5)).x // 0 a box, 1 a ball, 2 a capsule
  const kinematic = data.element(row.add(5)).z // 1 for a body that who uses the engine moves
  const made = data.element(row.add(5)).y // the number of the body's material
  // The color of that material: each color of the palette, times 1 where the number is its own.
  const ofMaterial = palette?.reduce<Node<'vec3'> | undefined>((sum, color, k) => {
    const part = vec3(...color).mul(min(abs(made.sub(k)), 1).oneMinus())
    return sum ? sum.add(part) : part
  }, undefined)
  /** v turned by the quaternion `turn`, as in crates.wgsl. */
  const rotate = (v: Node<'vec3'>) =>
    v.add(cross(turn.xyz, cross(turn.xyz, v).add(v.mul(turn.w))).mul(2))
  // A color for each body, from its number: shades of wood.
  const tint = instanceIndex.toFloat().mul(0.618).fract().mul(0.35).add(0.65)

  /**
   * Where a point of the capsule of radius 1 and straight part 2 goes on a body's capsule: across
   * by its radius; along y, the straight part to the body's, and each end by its radius.
   */
  const onCapsule = () => {
    const radius = half.x
    const straight = clamp(positionGeometry.y, -1, 1)
    const along = straight.mul(half.y.sub(radius)).add(positionGeometry.y.sub(straight).mul(radius))
    return vec3(positionGeometry.x.mul(radius), along, positionGeometry.z.mul(radius))
  }

  /**
   * One of the meshes: `code` says which shape it draws, as the buffer says it. A hull is drawn
   * with its own geometry, as large as it is.
   */
  const meshOf = (code: number, own?: BufferGeometry) => {
    const ball = code === 1 || code === 2
    const material = new MeshBasicNodeMaterial()
    const ofShape = min(abs(shape.sub(code)), 1).oneMinus() // 1 for a body of this mesh's shape
    const mine = hand ? ofShape : ofShape.mul(kinematic.oneMinus())
    const placed = own ? positionGeometry : code === 2 ? onCapsule() : positionGeometry.mul(half)
    material.positionNode = rotate(placed.mul(mine)).add(center)
    const normal = varying(cameraViewMatrix.mul(vec4(rotate(normalGeometry), 0)).xyz)
    const light = shade(normal.normalize())
    // the eight parts of a ball its three planes cut it in, one shade and the other in turn
    const patch = step(0, positionGeometry.x.mul(positionGeometry.y).mul(positionGeometry.z))
    const wood = ball
      ? mix(vec3(0.55, 0.36, 0.2), vec3(0.86, 0.62, 0.36), patch)
      : vec3(0.8, 0.56, 0.3)
    // with a palette, a ball keeps its two shades, to show it turn
    const base = ofMaterial ? ofMaterial.mul(ball ? mix(0.7, 1, patch) : 1) : wood.mul(tint)
    material.colorNode = base.mul(light.diffuse).add(light.specular.mul(0.3))
    const geometry = own
      ? own
      : code === 0
        ? new BoxGeometry(2, 2, 2)
        : code === 1
          ? new SphereGeometry(1, 32, 16)
          : new CapsuleGeometry(1, 2, 8, 32, 1)
    const mesh = new InstancedMesh(geometry, material, count)
    mesh.frustumCulled = false // three.js does not know where the shader puts the bodies
    return mesh
  }
  return new Group().add(
    meshOf(0),
    meshOf(1),
    meshOf(2),
    ...hulls.map(({ hull, shape }) => meshOf(shape, hullGeometry(hull))),
    ...compounds.map(({ compound, shape }) => meshOf(shape, compoundGeometry(compound))),
  )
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
  options: Omit<BodiesLook, 'hulls' | 'compounds'> & {
    hulls?: readonly Hull[]
    compounds?: readonly Compound[]
  } = {},
): { group: Group; draw: () => void; again: () => void } {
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
        // the hulls the world has now, each with the number its bodies' rows say
        const hulls = (options.hulls ?? []).flatMap((hull) => {
          const shape = world.shapeOf(hull)
          return shape === undefined ? [] : [{ hull, shape }]
        })
        const compounds = (options.compounds ?? []).flatMap((compound) => {
          const shape = world.shapeOf(compound)
          return shape === undefined ? [] : [{ compound, shape }]
        })
        mesh = crateMesh(renderer, buffer, world.bodyRoom, { ...options, hulls, compounds })
        group.add(mesh)
      }
      if (mesh) drawBodies(mesh, world.bodyCount)
    },
    /** Makes the meshes again at the next draw: after the world was given other hulls. */
    again() {
      buffer = undefined
    },
  }
}
