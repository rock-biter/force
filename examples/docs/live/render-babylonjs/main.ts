// Particles and rigid bodies falling on a ground, drawn by Babylon.js on its WebGPU engine,
// straight from the world's GPU buffers. The example of the page "Babylon.js"
// (docs/manual/render-babylonjs.md): no three.js here, and nothing of examples/kit.

import { DataBuffer } from '@babylonjs/core/Buffers/dataBuffer.js'
import { StorageBuffer } from '@babylonjs/core/Buffers/storageBuffer.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js'
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage.js'
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js'
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder.js'
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder.js'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js'
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { Scene } from '@babylonjs/core/scene.js'
import '@babylonjs/core/ShadersWGSL/ShadersInclude/sceneUboDeclaration.js'
import {
  BODY_FLOATS,
  Body,
  Ground,
  Particles,
  SHAPE_BALL,
  SHAPE_BOX,
  SHAPE_CAPSULE,
  World,
} from 'force-gpu'

const RADIUS = 0.1 // meters, of a particle

async function start(): Promise<void> {
  // Babylon.js makes the device: it cannot be given one.
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'width: 100vw; height: 100vh; display: block'
  document.body.append(canvas)
  const engine = new WebGPUEngine(canvas, { antialias: true, adaptToDeviceRatio: true })
  await engine.initAsync()

  // The world, on Babylon's device: a ground, a block of 1000 particles of 1 kg, and nine bodies.
  const world = new World({
    device: engine._device, // marked internal, but the only way to it
    ground: new Ground(),
    particles: { radius: RADIUS },
  })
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
  await world.init()

  const scene = new Scene(engine)
  scene.useRightHandedSystem = true // as FORCE and three.js: x right, y up, z toward you
  scene.clearColor = new Color4(0.91, 0.91, 0.91, 1)
  const camera = new FreeCamera('camera', new Vector3(5, 4, 7), scene)
  camera.setTarget(new Vector3(1, 1, 0))
  camera.minZ = 0.1
  camera.maxZ = 100
  grid(scene, 10) // the ground, drawn: cells of 1 m

  const particles = particlesMesh(scene, world, RADIUS)
  const bodies = [SHAPE_BOX, SHAPE_BALL, SHAPE_CAPSULE].map((shape) =>
    bodiesMesh(scene, world, shape),
  )

  // At every frame: the world moves on by the time of the frame, then Babylon.js draws.
  engine.runRenderLoop(() => {
    world.update(Math.min(engine.getDeltaTime() / 1000, 0.1)) // seconds, a tenth at most
    particles.forcedInstanceCount = world.particles?.count ?? 0
    for (const mesh of bodies) mesh.forcedInstanceCount = world.bodyCount
    scene.render()
  })
  window.addEventListener('resize', () => engine.resize())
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

/** The lines of a square of `size` meters on the ground, a line every meter. */
function grid(scene: Scene, size: number): void {
  const lines: Vector3[][] = []
  for (let i = -size / 2; i <= size / 2; i++) {
    lines.push([new Vector3(i, 0, -size / 2), new Vector3(i, 0, size / 2)])
    lines.push([new Vector3(-size / 2, 0, i), new Vector3(size / 2, 0, i)])
  }
  CreateLineSystem('grid', { lines }, scene).color = new Color3(0.5, 0.5, 0.5)
}

/**
 * A GPU buffer Babylon.js did not make, as a storage buffer a material can read. A `StorageBuffer`
 * always makes a buffer of its own, here 16 bytes that nothing reads; the material asks it
 * `getBuffer()`, and gets the world's. Disposing it frees those 16 bytes, never the world's buffer.
 */
class ExternalBuffer extends StorageBuffer {
  private readonly external: DataBuffer

  constructor(engine: WebGPUEngine, buffer: GPUBuffer) {
    super(engine, 16)
    this.external = new (class extends DataBuffer {
      override get underlyingResource(): GPUBuffer {
        return buffer
      }
    })()
    this.external.capacity = buffer.size // bytes
  }

  override getBuffer(): DataBuffer {
    return this.external
  }
}

/** A light from above and a sun, for a surface of normal `vNormal` and color `color`. */
const FRAGMENT = /* wgsl */ `
  varying vNormal: vec3f;
  uniform color: vec3f;

  @fragment
  fn main(input: FragmentInputs) -> FragmentOutputs {
    let normal = normalize(fragmentInputs.vNormal);
    let sun = max(dot(normal, normalize(vec3f(3.0, 10.0, 5.0))), 0.0);
    let sky = 0.5 + 0.5 * normal.y;
    fragmentOutputs.color = vec4f(uniforms.color * (0.25 + 0.3 * sky + 0.6 * sun), 1.0);
  }
`

/** The particles of the world as spheres, drawn straight from the world's buffer. */
function particlesMesh(scene: Scene, world: World, radius: number): Mesh {
  const particles = world.particles
  if (!particles?.buffer) throw new Error('start a world with particles before drawing them')
  const vertex = /* wgsl */ `
    #include<sceneUboDeclaration>
    attribute position: vec3f;
    attribute normal: vec3f;
    varying vNormal: vec3f;
    // the world's buffer: a vec4f for each particle, the center in xyz
    var<storage, read> centers: array<vec4f>;

    @vertex
    fn main(input: VertexInputs) -> FragmentInputs {
      // each copy of the sphere, moved to the center of its particle
      let center = centers[vertexInputs.instanceIndex].xyz;
      vertexOutputs.position = scene.viewProjection * vec4f(vertexInputs.position + center, 1.0);
      vertexOutputs.vNormal = vertexInputs.normal;
    }
  `
  const material = new ShaderMaterial(
    'particles',
    scene,
    { vertexSource: vertex, fragmentSource: FRAGMENT },
    {
      attributes: ['position', 'normal'],
      uniformBuffers: ['Scene'],
      shaderLanguage: ShaderLanguage.WGSL,
    },
  )
  material.setColor3('color', new Color3(0.31, 0.64, 1))
  material.setStorageBuffer(
    'centers',
    new ExternalBuffer(scene.getEngine() as WebGPUEngine, particles.buffer),
  )
  const mesh = CreateSphere('particles', { diameter: 2 * radius, segments: 8 }, scene)
  mesh.material = material
  mesh.forcedInstanceCount = particles.count // as many copies as particles
  mesh.alwaysSelectAsActiveMesh = true // Babylon.js does not know where the shader puts the spheres
  return mesh
}

/**
 * The bodies of the world of one shape: boxes, balls or capsules. Every body is drawn, and those of
 * another shape are scaled to nothing. Set `forcedInstanceCount` to `world.bodyCount` at every
 * frame.
 */
function bodiesMesh(scene: Scene, world: World, shape: number): Mesh {
  const vertex = /* wgsl */ `
    #include<sceneUboDeclaration>
    attribute position: vec3f;
    attribute normal: vec3f;
    varying vNormal: vec3f;
    uniform shape: f32;
    // the world's buffer: six vec4f for each body
    var<storage, read> rows: array<vec4f>;

    // v turned by the quaternion q: v + 2 q × (q × v + w v)
    fn turned(v: vec3f, q: vec4f) -> vec3f {
      return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
    }

    @vertex
    fn main(input: VertexInputs) -> FragmentInputs {
      let first = vertexInputs.instanceIndex * ${BODY_FLOATS / 4}u;
      let center = rows[first].xyz;
      let turn = rows[first + 1u];
      let half = rows[first + 4u].xyz;
      // 1 for a body of this mesh's shape, 0 for the others
      let mine = 1.0 - min(abs(rows[first + 5u].x - uniforms.shape), 1.0);
      let p = vertexInputs.position;
      var v = p * half; // a box of side 2 or a ball of radius 1, made the size of the body
      if (uniforms.shape == ${SHAPE_CAPSULE}.0) {
        // a capsule of radius 1 and straight part 2: its straight part, from y = -1 to 1, is
        // stretched to the body's, and each end is scaled by the radius
        let radius = half.x;
        let straight = clamp(p.y, -1.0, 1.0);
        v = vec3f(p.x * radius, straight * (half.y - radius) + (p.y - straight) * radius, p.z * radius);
      }
      vertexOutputs.position = scene.viewProjection * vec4f(turned(v * mine, turn) + center, 1.0);
      vertexOutputs.vNormal = turned(vertexInputs.normal, turn);
    }
  `
  const material = new ShaderMaterial(
    'bodies',
    scene,
    { vertexSource: vertex, fragmentSource: FRAGMENT },
    {
      attributes: ['position', 'normal'],
      uniformBuffers: ['Scene'],
      shaderLanguage: ShaderLanguage.WGSL,
    },
  )
  material.setColor3('color', new Color3(0.8, 0.56, 0.3))
  material.setFloat('shape', shape)
  material.setStorageBuffer(
    'rows',
    new ExternalBuffer(scene.getEngine() as WebGPUEngine, world.bodyBuffer),
  )
  const mesh =
    shape === SHAPE_BOX
      ? CreateBox('boxes', { size: 2 }, scene)
      : shape === SHAPE_BALL
        ? CreateSphere('balls', { diameter: 2, segments: 16 }, scene)
        : CreateCapsule('capsules', { radius: 1, height: 4, tessellation: 24 }, scene)
  mesh.material = material
  mesh.forcedInstanceCount = world.bodyCount
  mesh.alwaysSelectAsActiveMesh = true // Babylon.js does not know where the shader puts the bodies
  return mesh
}

start().catch((error) => {
  document.body.textContent = String(error) // no WebGPU here, most often
})
