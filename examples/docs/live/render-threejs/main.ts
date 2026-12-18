// Particles, rigid bodies and a cloth on a ground, drawn by three.js's WebGPURenderer straight from
// the world's GPU buffers. The example of the page "three.js" (docs/manual/render-threejs.md): its
// complete program, with the page's `boxesMesh` and `clothMesh` as written, and the balls and
// capsules as the page says to change `boxesMesh` for them. Nothing of examples/kit.

import { BODY_FLOATS, Body, Cloth, Ground, Particles, requestGPUDevice, World } from 'force-gpu'
import {
  abs,
  clamp,
  cross,
  instanceIndex,
  min,
  positionGeometry,
  storage,
  vec3,
  vertexIndex,
} from 'three/tsl'
import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  GridHelper,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshStandardNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  StorageBufferAttribute,
  StorageInstancedBufferAttribute,
  WebGPURenderer,
} from 'three/webgpu'

const RADIUS = 0.1 // meters, of a particle

async function start(): Promise<void> {
  // One device for the world and for the renderer.
  const device = await requestGPUDevice()

  // The world: a ground, a block of 1000 particles of 1 kg, nine bodies and a cloth.
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })
  world.add(new Particles({ positions: block(10, 2 * RADIUS + 0.01) }))
  const shapes = [{ box: [0.6, 0.4, 0.8] }, { ball: 0.3 }, { capsule: [0.2, 0.7] }] as const
  for (let i = 0; i < 9; i++) {
    world.add(
      new Body({
        shape: shapes[i % 3],
        position: [2 + (i % 3) * 0.8, 1 + i * 0.5, Math.floor(i / 3) - 1],
        turn: [Math.sin(i), Math.sin(2 * i), Math.sin(3 * i), 1],
        density: 400, // kg/m³, about a light wood
      }),
    )
  }
  // a cloth of 16 × 12 particles, upright, held by its two top corners
  const cloth = new Cloth({ columns: 16, rows: 12, position: [-3, 2.5, -1] })
  world.add(cloth.pin(0, 0).pin(15, 0))
  await world.init()

  // A three.js renderer on the same device.
  const renderer = new WebGPURenderer({ device, antialias: true })
  await renderer.init()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  document.body.append(renderer.domElement)

  const scene = new Scene()
  scene.background = new Color(0xe9e9e9)
  scene.add(new GridHelper(10, 10)) // the ground, drawn: cells of 1 m
  scene.add(new HemisphereLight(0xffffff, 0x777777, 2))
  const sun = new DirectionalLight(0xffffff, 2)
  sun.position.set(3, 10, 5)
  scene.add(sun)
  const camera = new PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100)
  camera.position.set(5, 4, 7)
  camera.lookAt(0, 1, 0)
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  scene.add(particlesMesh(renderer, world, RADIUS))
  const bodies = [
    boxesMesh(renderer, world),
    roundMesh(renderer, world, 1),
    roundMesh(renderer, world, 2),
  ]
  for (const mesh of bodies) scene.add(mesh)
  scene.add(clothMesh(renderer, world, cloth))

  // At every frame: the world moves on by the time of the frame, then three.js draws.
  let last: number | undefined
  renderer.setAnimationLoop((now) => {
    // seconds since the last frame, a tenth of a second at most
    const seconds = last === undefined ? 0 : Math.min((now - last) / 1000, 0.1)
    last = now
    world.update(seconds)
    for (const mesh of bodies) mesh.count = world.bodyCount
    renderer.render(scene, camera)
  })
}

/**
 * A block of side × side × side particles, `gap` meters apart, its lowest layer 1 m up: four
 * numbers each, x, y, z and 1 / mass.
 */
function block(side: number, gap: number): Float32Array {
  const positions = new Float32Array(side ** 3 * 4)
  for (let i = 0; i < side ** 3; i++) {
    const jitter = () => (Math.random() - 0.5) * 0.01 // so that no particle is exactly on another
    positions.set(
      [
        ((i % side) - (side - 1) / 2) * gap + jitter(),
        1 + Math.floor(i / (side * side)) * gap,
        ((Math.floor(i / side) % side) - (side - 1) / 2) * gap + jitter(),
        1,
      ],
      i * 4,
    )
  }
  return positions
}

/** The particles of the world as spheres, drawn straight from the world's buffer. */
function particlesMesh(renderer: WebGPURenderer, world: World, radius: number): InstancedMesh {
  const particles = world.particles
  if (!particles?.buffer) throw new Error('start a world with particles before drawing them')
  const { count, buffer } = particles
  // The world's buffer, read in the vertex shader as `count` vec4: the center in xyz.
  const centers = new StorageInstancedBufferAttribute(count, 4)
  useExternalBuffer(renderer, centers, buffer)
  const center = storage(centers, 'vec4', count).toReadOnly().element(instanceIndex).xyz
  const material = new MeshStandardNodeMaterial({ color: 0x4ea3ff, roughness: 0.6 })
  // each copy of the sphere, moved to the center of its particle
  material.positionNode = positionGeometry.add(center)
  const mesh = new InstancedMesh(new SphereGeometry(radius, 16, 8), material, count)
  mesh.frustumCulled = false // three.js does not know where the shader puts the spheres
  return mesh
}

/** The boxes of the world. Set `count` to `world.bodyCount` at every frame. */
function boxesMesh(renderer: WebGPURenderer, world: World): InstancedMesh {
  const SETS = BODY_FLOATS / 4 // vec4f in a row: 6
  const room = world.bodyRoom
  const rows = new StorageInstancedBufferAttribute(room * SETS, 4)
  useExternalBuffer(renderer, rows, world.bodyBuffer)
  const data = storage(rows, 'vec4', room * SETS).toReadOnly()
  const first = instanceIndex.mul(SETS)
  const center = data.element(first).xyz
  const turn = data.element(first.add(1))
  const half = data.element(first.add(4)).xyz
  const shape = data.element(first.add(5)).x // 0 a box, 1 a ball, 2 a capsule, 3 or more a hull…
  const box = min(abs(shape), 1).oneMinus() // 1 for a box, 0 for any other shape
  // a corner of the box of side 2, made the size of the body, then turned by the quaternion:
  // v + 2 q × (q × v + w v)
  const v = positionGeometry.mul(half).mul(box)
  const turned = v.add(cross(turn.xyz, cross(turn.xyz, v).add(v.mul(turn.w))).mul(2))
  const material = new MeshStandardNodeMaterial({ color: 0xc8955a, flatShading: true })
  material.positionNode = turned.add(center)
  const mesh = new InstancedMesh(new BoxGeometry(2, 2, 2), material, room)
  mesh.frustumCulled = false // three.js does not know where the shader puts the boxes
  return mesh
}

/**
 * The balls (shape 1) or the capsules (shape 2) of the world: `boxesMesh` changed as the page says,
 * a `SphereGeometry(1)` or a `CapsuleGeometry(1, 2)`, and 1 for this shape, 0 for every other. In a
 * color of their own, so that a ball or a capsule drawn as a box would show. Set `count` to
 * `world.bodyCount` at every frame.
 */
function roundMesh(renderer: WebGPURenderer, world: World, kind: 1 | 2): InstancedMesh {
  const SETS = BODY_FLOATS / 4 // vec4f in a row: 6
  const room = world.bodyRoom
  const rows = new StorageInstancedBufferAttribute(room * SETS, 4)
  useExternalBuffer(renderer, rows, world.bodyBuffer)
  const data = storage(rows, 'vec4', room * SETS).toReadOnly()
  const first = instanceIndex.mul(SETS)
  const center = data.element(first).xyz
  const turn = data.element(first.add(1))
  const half = data.element(first.add(4)).xyz
  const shape = data.element(first.add(5)).x
  const mine = min(abs(shape.sub(kind)), 1).oneMinus() // 1 for this shape, 0 for every other
  let v = positionGeometry.mul(half)
  if (kind === 2) {
    const radius = half.x
    const straight = clamp(positionGeometry.y, -1, 1) // the point's place on the straight part
    const along = straight.mul(half.y.sub(radius)).add(positionGeometry.y.sub(straight).mul(radius))
    v = vec3(positionGeometry.x.mul(radius), along, positionGeometry.z.mul(radius))
  }
  v = v.mul(mine)
  const turned = v.add(cross(turn.xyz, cross(turn.xyz, v).add(v.mul(turn.w))).mul(2))
  const color = kind === 1 ? 0x6fbf73 : 0xd46a6a
  const material = new MeshStandardNodeMaterial({ color, flatShading: true })
  material.positionNode = turned.add(center)
  const geometry = kind === 1 ? new SphereGeometry(1, 24, 12) : new CapsuleGeometry(1, 2, 8, 16)
  const mesh = new InstancedMesh(geometry, material, room)
  mesh.frustumCulled = false // three.js does not know where the shader puts the bodies
  return mesh
}

/** A cloth of the world as a surface: vertex i of the plane is particle i of the cloth. */
function clothMesh(renderer: WebGPURenderer, world: World, cloth: Cloth): Mesh {
  const particles = world.particles
  if (!particles?.buffer || !particles.registerBuffer) throw new Error('start the world first')
  const rows = particles.buffer.size / 16 // every particle there is room for: 16 bytes each
  const positionData = new StorageBufferAttribute(rows, 4)
  useExternalBuffer(renderer, positionData, particles.buffer)
  const registerData = new StorageBufferAttribute(new Uint32Array(rows), 1)
  useExternalBuffer(renderer, registerData, particles.registerBuffer)
  const positions = storage(positionData, 'vec4', rows).toReadOnly()
  const register = storage(registerData, 'uint', rows).toReadOnly()
  const row = register.element(vertexIndex.add(cloth.first)) // its name, then its row now
  const material = new MeshStandardNodeMaterial({
    color: 0x4ea3ff,
    side: DoubleSide,
    flatShading: true,
  })
  material.positionNode = positions.element(row).xyz
  // its size does not matter: only its vertices and its triangles are used
  const mesh = new Mesh(new PlaneGeometry(1, 1, cloth.columns - 1, cloth.rows - 1), material)
  mesh.frustumCulled = false
  return mesh
}

/**
 * Makes three.js read a GPU buffer it did not create. three.js r187 has no public way to do it:
 * this fills its private map of buffers first. A later three.js may break it.
 */
function useExternalBuffer(
  renderer: WebGPURenderer,
  attribute: StorageBufferAttribute | StorageInstancedBufferAttribute,
  buffer: GPUBuffer,
): void {
  const backend = renderer.backend as unknown as { get(object: object): { buffer?: GPUBuffer } }
  backend.get(attribute).buffer = buffer
}

start().catch((error) => {
  document.body.textContent = String(error) // no WebGPU here, most often
})
