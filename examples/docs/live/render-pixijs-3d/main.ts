// What FORCE simulates, drawn with PixiJS 3D (@pixi/3d): a block of particles, and boxes, balls,
// capsules and cones fall on a ground. PixiJS 3D has a scene and materials of its own, and no
// shader of ours reads the world's buffers: at every frame the rows of the world are copied, on
// the GPU, into the buffer where a batch of PixiJS 3D keeps a few numbers for each of its copies,
// and a small piece of shader moves each copy by them. The example of the page "PixiJS 3D"
// (docs/manual/render-pixijs-3d.md), whose code this is. Drag to turn the view; a double click
// drops everything again.

import {
  BatchedMesh3D,
  CapsuleGeometry,
  CubeGeometry,
  DirectionalLight,
  Geometry3D,
  Material3D,
  Matrix4,
  Mesh3D,
  PlaneGeometry,
  RenderPassBit,
  type ShaderBit,
  SphereGeometry,
  View3D,
} from '@pixi/3d'
import { OrbitCamera } from '@pixi/3d/extras'
import { BODY_FLOATS, Body, Ground, Hull, Particles, World } from 'force-gpu'
import { Application, type WebGPURenderer } from 'pixi.js'

const RADIUS = 0.1 // meters, of a particle

// A copy of the sphere is moved to the center of its particle: `instance.center` is the row of
// the particle, x y z and one number more. Only WGSL: FORCE needs WebGPU, so PixiJS's WebGL
// renderer never draws this.
const particleBit: ShaderBit = {
  name: 'force-particle',
  bindings: { instance: { center: 'vec4<f32>' } },
  gpu: {
    vertex: {
      beforeTransform: /* wgsl */ `{
        position = vec4<f32>(position.xyz + instance.center.xyz, 1.0);
      }`,
    },
  },
}

// The row of a body, 24 numbers, as six fields of four: PixiJS 3D takes only `vec4` fields. Their
// names are those of BODY_WGSL, each with the number that fills its fourth place.
const BODY_FIELDS = ['positionMass', 'turn', 'velocityFall', 'spinMoved', 'halfAsleep', 'shapeRow']

// A copy of a mesh of half size 1 is made the size of its body, turned and moved where it is.
const bodyBit: ShaderBit = {
  name: 'force-body',
  bindings: {
    instance: {
      positionMass: 'vec4<f32>',
      turn: 'vec4<f32>',
      halfAsleep: 'vec4<f32>',
      shapeRow: 'vec4<f32>',
    },
  },
  gpu: {
    header: /* wgsl */ `
      // v turned by the quaternion q: v + 2 q × (q × v + w v)
      fn forceTurned(v: vec3<f32>, q: vec4<f32>) -> vec3<f32> {
        return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
      }
    `,
    vertex: {
      beforeTransform: /* wgsl */ `{
        let sizes = instance.halfAsleep.xyz;
        let shape = instance.shapeRow.x; // 0 a box, 1 a ball, 2 a capsule; 3 or more a convex hull
        var v = position.xyz * sizes; // a box of side 2, a ball of radius 1
        if (shape == 2.0) {
          // a capsule of radius 1 and straight part 2: its straight part, from y = -1 to 1, is
          // stretched to the body's, and each end is scaled by the radius
          let radius = sizes.x;
          let straight = clamp(position.y, -1.0, 1.0);
          let along = straight * (sizes.y - radius) + (position.y - straight) * radius;
          v = vec3<f32>(position.x * radius, along, position.z * radius);
        }
        if (shape >= 3.0) { v = position.xyz; } // a hull's mesh is as large as the hull
        position = vec4<f32>(instance.positionMass.xyz + forceTurned(v, instance.turn), 1.0);
        normal = forceTurned(normal, instance.turn);
      }`,
    },
  },
}

async function start(): Promise<void> {
  // PixiJS makes the device, with WebGPU asked for, and the world is made on it.
  const app = new Application()
  await app.init({ preference: 'webgpu', resizeTo: window, background: 0xe8e8e8, antialias: true })
  const renderer = app.renderer as WebGPURenderer
  if (!renderer.gpu) throw new Error('PixiJS is drawing with WebGL here: FORCE needs WebGPU')
  const device = renderer.gpu.device
  device.addEventListener('uncapturederror', (event) => showError(event.error.message))
  document.body.append(app.canvas)

  // The world: a ground, a block of 1000 particles of 1 kg, and 16 bodies of four shapes.
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })
  // a cone of 12 sides, 30 cm of radius and 60 cm tall: the hull of its tip and its base
  const cone = new Hull([
    [0, 0.6, 0],
    ...Array.from({ length: 12 }, (_, i): V3 => {
      const angle = (i / 12) * 2 * Math.PI
      return [0.3 * Math.cos(angle), 0, 0.3 * Math.sin(angle)]
    }),
  ])
  const SHAPES = ['box', 'ball', 'capsule', 'hull'] as const
  const BODIES = 16
  const build = async () => {
    world.clear()
    world.add(new Particles({ positions: block(10, 2 * RADIUS + 0.01) }))
    for (let i = 0; i < BODIES; i++) {
      const shape = [
        { box: [0.5, 0.3, 0.7] as V3 },
        { ball: 0.3 },
        { capsule: [0.15, 0.5] as [number, number] },
        { hull: cone },
      ][i % 4]
      world.add(
        new Body({
          shape,
          position: [Math.sin(i * 2.4) * 1.5, 3.5 + i * 0.6, Math.cos(i * 2.4) * 1.5],
          turn: [Math.sin(i), Math.cos(i * 1.7), Math.sin(i * 2.3), 1],
          density: 400, // kg/m³, about a light wood
        }),
      )
    }
    await world.init()
  }
  await build()
  const count = world.particles?.count ?? 0

  // The scene of PixiJS 3D: a view on the stage, a sun, a ground, a camera that the mouse turns.
  const view = new View3D({
    autoResize: true,
    environment: { skyColor: 0xdde6f5, groundColor: 0x8a8578, intensity: 0.7 },
  })
  app.stage.addChild(view)
  const sun = new DirectionalLight({ intensity: 3 })
  sun.rotation.set(-Math.PI / 3, Math.PI / 6, 0) // lights shine down their own -z
  view.root.addChild(
    sun,
    new Mesh3D({
      geometry: new PlaneGeometry({ width: 10, height: 10 }), // it lies in xy: turned to be a floor
      material: new Material3D({ baseColor: 0xd0d0d0, roughness: 0.95, metallic: 0 }),
      rotation: { x: -Math.PI / 2, y: 0, z: 0 },
    }),
  )
  view.camera.position.set(5, 4, 7)
  new OrbitCamera({ view, target: { x: 0, y: 1, z: 0 } })

  // The particles: a batch of as many spheres as there are particles, each where the batch is,
  // with a `vec4` of its own that the piece of shader above reads.
  const same = new Matrix4() // a copy is moved by the shader, not by a matrix
  const sphere = new SphereGeometry({ radius: RADIUS, widthSegments: 16, heightSegments: 8 })
  const blue = new Material3D({ baseColor: 0x4ea3ff, roughness: 0.5, extraBits: [particleBit] })
  const spheres = new BatchedMesh3D({
    size: count,
    instanceData: { center: { value: [0, -100, 0, 1], type: 'vec4<f32>' } }, // out of sight until copied
  })
  for (let i = 0; i < count; i++) {
    spheres.setGeometryAt(i, sphere)
    spheres.setMaterialAt(i, blue)
    spheres.setMatrixAt(i, same)
    spheres.setPassesAt(i, RenderPassBit.OPAQUE)
  }

  // The bodies: one batch, and a copy for each body, with the mesh of its shape. The page knows
  // the shape of each body, since it made them.
  const wood = new Material3D({ baseColor: 0xcc8f4d, roughness: 0.7, extraBits: [bodyBit] })
  const meshes = {
    box: new CubeGeometry({ width: 2, height: 2, depth: 2 }),
    ball: new SphereGeometry({ radius: 1, widthSegments: 24, heightSegments: 12 }),
    capsule: new CapsuleGeometry({ radius: 1, height: 4 }), // the height counts the two ends
    hull: flat(cone.positions, cone.indices), // the hull as it collides
  }
  const bodies = new BatchedMesh3D({
    size: BODIES,
    instanceData: Object.fromEntries(
      BODY_FIELDS.map((name) => [name, { value: [0, -100, 0, 0], type: 'vec4<f32>' as const }]),
    ),
  })
  for (let i = 0; i < BODIES; i++) {
    bodies.setGeometryAt(i, meshes[SHAPES[i % 4]])
    bodies.setMaterialAt(i, wood)
    bodies.setMatrixAt(i, same)
    bodies.setPassesAt(i, RenderPassBit.OPAQUE)
  }
  view.root.addChild(spheres, bodies)

  // The six fields must lie in a row of the batch as the 24 numbers lie in a row of the world.
  const fields = bodies.instanceData.fields
  if (
    bodies.instanceData.stride !== BODY_FLOATS ||
    BODY_FIELDS.some((name, k) => fields[name] !== k * 4)
  ) {
    throw new Error('the fields of a body are not laid out as its row')
  }

  /**
   * Copies the rows of a buffer of the world into the rows of a batch, on the GPU. The buffer of
   * a batch is not in the public API of PixiJS 3D 0.1.0: `batch.instanceStoreBuffer` is marked
   * as internal.
   */
  const copyRows = (
    encoder: GPUCommandEncoder,
    from: GPUBuffer,
    to: BatchedMesh3D,
    rows: number,
  ) => {
    const store = to.batch.instanceStoreBuffer
    if (!store) return
    const { offset, stride } = to.instanceData // in numbers of 4 bytes
    const target = renderer.buffer.getGPUBuffer(store.buffer)
    encoder.copyBufferToBuffer(from, 0, target, offset * 4, rows * stride * 4)
  }

  // A double click drops everything again: while the world starts, it is not stepped and nothing
  // is copied, since `clear` destroys the buffers of the particles.
  let ready = true
  app.canvas.addEventListener('dblclick', () => {
    if (!ready) return
    ready = false
    build()
      .then(() => {
        ready = true
      })
      .catch(showError)
  })

  // At every frame, before PixiJS draws: the world moves on, then its rows are copied.
  app.ticker.add((ticker) => {
    const particles = world.particles
    if (!ready || !particles?.buffer) return
    world.update(Math.min(ticker.deltaMS / 1000, 0.1)) // seconds, a tenth of a second at most
    const encoder = device.createCommandEncoder()
    copyRows(encoder, particles.buffer, spheres, Math.min(particles.count, count))
    copyRows(encoder, world.bodyBuffer, bodies, Math.min(world.bodyCount, BODIES))
    device.queue.submit([encoder.finish()])
  })
}

type V3 = [number, number, number]

/**
 * A geometry with flat faces, from triangles, counterclockwise seen from outside: each corner
 * takes the normal of its triangle. `indices` are three numbers of points for each triangle.
 */
function flat(points: ArrayLike<number>, indices: ArrayLike<number>): Geometry3D {
  const positions = new Float32Array(indices.length * 3)
  const normals = new Float32Array(indices.length * 3)
  for (let k = 0; k < indices.length; k += 3) {
    const corner = (c: number): V3 => {
      const at = indices[k + c] * 3
      return [points[at], points[at + 1], points[at + 2]]
    }
    const [a, b, c] = [corner(0), corner(1), corner(2)]
    const [u, v] = [b.map((value, i) => value - a[i]), c.map((value, i) => value - a[i])]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...n)
    ;[a, b, c].forEach((position, i) => {
      positions.set(position, (k + i) * 3)
      normals.set([n[0] / length, n[1] / length, n[2] / length], (k + i) * 3)
    })
  }
  return new Geometry3D({ positions, normals })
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

/** Writes an error on the page, where it cannot be missed. */
function showError(error: unknown): void {
  const output = document.createElement('pre')
  output.textContent = `FAILED: ${error}`
  output.style.cssText = 'position:fixed;top:24px;left:0;margin:16px;color:#b00020'
  document.body.append(output)
}

start().catch(showError)
