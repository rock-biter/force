// Spheres, light and soft shadows: up to 50 000 particles in a small box, and the ways we draw
// them. Spheres lit one by one, each reading the shadow map in its own shader; spheres that write
// only their depth, color and normal, lit later once per pixel (decision 030); flat discs; or
// nothing, to see how much of a frame goes into drawing. The panel times the drawing on the GPU.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it: the
// page makes a world, gives it the particles and the walls of the box, starts it and calls
// `update` at every frame. The drawing is three.js's, with the shadows of ../debug/shadows.ts.

import type { FpsGraphBladeApi } from '@tweakpane/plugin-essentials'
import * as EssentialsPlugin from '@tweakpane/plugin-essentials'
import { Ground, Particles, World } from 'force-gpu'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  abs,
  Fn,
  float,
  fract,
  fwidth,
  min,
  mix,
  positionLocal,
  saturate,
  uniform,
} from 'three/tsl'
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  TOUCH,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu'
import { Pane } from 'tweakpane'
import { CONE_SEGMENTS, ParticleView, SEGMENTS, type Shape, SUN } from '../debug/particles.js'
import { CASTERS, ShadowStage, SURFACES } from '../debug/shadows.js'
import { showError } from '../debug/viewer.js'
import { makeBox } from '../kit/box.js'
import { makeHand } from '../kit/hand.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import type { Stage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const HEAVIEST = 100 // kg: the lightest particle is 1 kg
const HALF = 4 // meters from the middle of the box to each wall
const HEIGHT = 9 // meters: how tall the box is
const MOST = 50000
const settings = {
  particles: 10000,
  friction: 0.15,
  // 'spheres': each sphere lit in its own shader. 'deferred': spheres that write only their depth,
  // color and normal, lit in a later pass once per pixel (decision 030). Flat discs, or nothing.
  draw: 'spheres',
  // What stands for a particle: a flat square cut into a disc, or a cone with its tip to the camera.
  shape: 'cones' as Shape,
  segments: CONE_SEGMENTS,
  // What the light sees of a particle: its sphere, a flat disc, or nothing.
  shadows: 'sphere',
  darkness: 0.5,
  shadowMap: 2048,
  light: '#4ea3ff', // the color of the lightest particle
  heavy: '#d1495b', // and of the heaviest: the others in between, by the logarithm of their mass
}

/** The particles at the start: a block a hair apart, its lowest layer on the floor, masses by chance. */
function block(count: number): Float32Array {
  const random = seeded(1)
  const side = Math.ceil(Math.sqrt(count / 28)) // no taller than 28 layers
  const spacing = 2 * RADIUS + 0.01
  const corner = (-(side - 1) * spacing) / 2
  const jitter = () => (random() - 0.5) * 0.01
  const positions = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    positions.set(
      [
        corner + (i % side) * spacing + jitter(),
        RADIUS + 0.01 + Math.floor(i / (side * side)) * spacing + jitter(),
        corner + (Math.floor(i / side) % side) * spacing + jitter(),
        1 / HEAVIEST ** random(),
      ],
      i * 4,
    )
  }
  return positions
}

async function start(): Promise<void> {
  // A device that can time its work, where the GPU allows it: for the "GPU draw" of the panel.
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('WebGPU is not available here')
  const hasClock = adapter.features.has('timestamp-query')
  const device = await adapter.requestDevice({
    requiredFeatures: hasClock ? ['timestamp-query'] : [],
  })
  const renderer = new WebGPURenderer({ device, antialias: true, trackTimestamp: hasClock })
  await renderer.init()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  document.body.append(renderer.domElement)

  const scene = new Scene()
  scene.background = new Color(0xe9e9e9)
  // Light for the ball, when the stage does not light it: the particles shade themselves.
  scene.add(new HemisphereLight(0xffffff, 0x777788, 2))
  const sun = new DirectionalLight(0xffffff, 2)
  sun.position.copy(SUN.value)
  scene.add(sun)
  const stage = new ShadowStage(renderer, scene, { size: settings.shadowMap })
  settings.darkness = stage.darkness.value
  const camera = new PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200)
  camera.position.set(17, 14, 23).multiplyScalar(Math.sqrt(HALF / 12))
  const orbit = new OrbitControls(camera, renderer.domElement)
  orbit.target.set(0, 0.5, 0)
  orbit.enableDamping = true
  orbit.dampingFactor = 0.08
  orbit.touches = { ONE: null, TWO: TOUCH.DOLLY_ROTATE } // on a phone one finger pushes
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  // The box: its walls for the world, its lines for three.js. With shadows the floor is a surface
  // that takes them, and paints its own line every meter: lines drawn the usual way come after
  // the light and would take no shadow.
  const box = makeBox(HALF, HEIGHT)
  scene.add(box.lines)
  stage.fit(new Vector3(), Math.hypot(HALF, HALF, HEIGHT))
  const floorGrid = Fn(() => {
    // where this pixel is on the floor, in meters from its center, and how far from a line, in pixels
    const at = positionLocal.xy.mul(2 * HALF)
    const pixel = fwidth(at)
    const toLine = abs(fract(at.sub(0.5)).sub(0.5)).div(pixel)
    const toAxis = abs(at).div(pixel)
    const line = saturate(float(1).sub(min(toLine.x, toLine.y)))
    const axis = saturate(float(1).sub(min(toAxis.x, toAxis.y)))
    const ground = uniform(scene.background as Color)
    return mix(mix(ground, uniform(new Color(0xd4d4d4)), line), uniform(new Color(0xbcbcbc)), axis)
  })()
  const floorDeferred = stage.matte(floorGrid)
  const floorForward = stage.lit(floorGrid)
  const floor = new Mesh(new PlaneGeometry(1, 1), floorDeferred)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.005
  floor.scale.set(2 * HALF, 2 * HALF, 1)
  scene.add(floor)

  // The world: the floor and four walls of the box, the particles, and the hand.
  const world = new World({ device, ground: new Ground(), particles: { radius: RADIUS } })
  world.particles?.set({ friction: settings.friction })
  const hand = makeHand(
    {
      renderer,
      view: scene,
      camera,
      orbit,
      look: () => {},
      start: () => {},
    } satisfies Stage,
    1,
  )
  const build = async () => {
    world.clear()
    world.add(...box.walls(false)) // the floor is the world's ground
    world.add(new Particles({ positions: block(settings.particles) }))
    hand.join(world)
    await world.init()
  }

  const massColors = [new Color(settings.light), new Color(settings.heavy)] as const
  let view: ParticleView | undefined
  let caster: ParticleView | undefined // the same particles as the light sees them
  const deferred = () => settings.draw === 'deferred'
  const shadowed = () => (deferred() || settings.draw === 'spheres') && settings.shadows !== 'off'
  const forward = () => shadowed() && !deferred()
  /** Draws the particles again, in the way the panel asks. */
  const redraw = () => {
    for (const each of [view, caster]) {
      if (!each) continue
      scene.remove(each.mesh)
      each.dispose()
    }
    view = caster = undefined
    floor.material = forward() ? floorForward : floorDeferred
    floor.layers.set(forward() ? 0 : SURFACES)
    floor.visible = shadowed()
    box.lines.children[0].visible = !shadowed() // the grid's lines, when the floor does not draw them
    stage.shadows = shadowed()
    const grains = world.particles
    if (!grains?.buffer || settings.draw === 'none') return
    const source = { particleCount: grains.count, positionBuffer: grains.buffer, radius: RADIUS }
    view = new ParticleView(renderer, source, {
      massRange: [1, HEAVIEST],
      massColors,
      look: settings.draw === 'flat' ? 'flat' : deferred() ? 'surface' : 'sphere',
      shape: settings.shape,
      segments: settings.segments,
      lighting: forward() ? (...surface) => stage.lightOn(...surface) : undefined,
    })
    scene.add(view.mesh)
    if (deferred()) view.mesh.layers.set(SURFACES)
    if (!shadowed()) return
    caster = new ParticleView(renderer, source, {
      look: settings.shadows === 'flat' ? 'caster-flat' : 'caster',
      shape: settings.shape,
      segments: settings.segments,
    })
    caster.mesh.layers.set(CASTERS)
    scene.add(caster.mesh)
  }
  const restart = oneAtATime(async () => {
    await build()
    redraw()
  }, showError)
  await restart()

  const pane = new Pane({ title: 'Spheres, light and shadows', expanded: window.innerWidth >= 600 })
  pane.registerPlugin(EssentialsPlugin)
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 1000, max: MOST, step: 1000 })
    .on('change', (event) => {
      if (event.last) restart()
    })
  pane.addBinding(hand, 'radius', { label: 'ball (m)', min: 0.3, max: 2, step: 0.1 })
  const rendering = pane.addFolder({ title: 'Rendering' })
  rendering
    .addBinding(settings, 'draw', {
      options: {
        'spheres, deferred': 'deferred',
        'spheres, forward': 'spheres',
        'flat discs': 'flat',
        nothing: 'none',
      },
    })
    .on('change', () => {
      shadowsMenu.disabled = !deferred() && settings.draw !== 'spheres'
      shadowMapMenu.disabled = darknessSlider.disabled = !shadowed()
      redraw()
    })
  rendering
    .addBinding(settings, 'shape', { options: { impostors: 'impostors', cones: 'cones' } })
    .on('change', () => {
      segmentsSlider.disabled = settings.shape !== 'cones'
      redraw()
    })
  // Only the triangles change: the views stay, so the slider can be dragged.
  const segmentsSlider = rendering
    .addBinding(settings, 'segments', {
      min: SEGMENTS[0],
      max: SEGMENTS[1],
      step: 1,
      disabled: settings.shape !== 'cones',
    })
    .on('change', () => {
      if (view) view.segments = settings.segments
      if (caster) caster.segments = settings.segments
    })
  rendering.addBinding(settings, 'light', { label: 'color, light' }).on('change', () => {
    massColors[0].set(settings.light)
  })
  rendering.addBinding(settings, 'heavy', { label: 'color, heavy' }).on('change', () => {
    massColors[1].set(settings.heavy)
  })
  const shadows = pane.addFolder({ title: 'Shadows' })
  const shadowsMenu = shadows
    .addBinding(settings, 'shadows', {
      label: 'cast',
      options: { 'from spheres': 'sphere', 'from flat discs': 'flat', off: 'off' },
      disabled: !deferred() && settings.draw !== 'spheres',
    })
    .on('change', () => {
      shadowMapMenu.disabled = darknessSlider.disabled = !shadowed()
      redraw()
    })
  const darknessSlider = shadows
    .addBinding(settings, 'darkness', { min: 0, max: 1, step: 0.05, disabled: !shadowed() })
    .on('change', () => {
      stage.darkness.value = settings.darkness
    })
  // a map this device cannot hold is not offered
  const mapSizes = [512, 1024, 2048, 4096, 8192].filter(
    (size) => size <= device.limits.maxTextureDimension2D,
  )
  const shadowMapMenu = shadows
    .addBinding(settings, 'shadowMap', {
      label: 'map',
      options: Object.fromEntries(mapSizes.map((size) => [`${size} px`, size])),
      disabled: !shadowed(),
    })
    .on('change', () => {
      stage.mapSize = settings.shadowMap
    })
  const numbers = pane.addFolder({ title: 'Numbers' })
  const fps = numbers.addBlade({ view: 'fpsgraph', label: 'fps', rows: 2 }) as FpsGraphBladeApi
  // What three.js spends drawing a frame on the GPU, all its passes added up.
  const stats = { draw: Number.NaN }
  numbers.addBinding(stats, 'draw', {
    label: 'GPU draw',
    readonly: true,
    format: (v) => (Number.isNaN(v) ? 'n/a' : `${v.toFixed(2)} ms`),
  })
  pane.addButton({ title: 'restart' }).on('click', restart)

  // The hand is told where to be, the world spends the time of the frame in whole steps, and
  // three.js draws, in the way the panel asks; now and then it says how long that took.
  let last: number | undefined
  let drawn = 0
  let timing = false
  renderer.setAnimationLoop((now) => {
    fps.begin()
    const seconds = last === undefined ? 0 : Math.min((now - last) / 1000, 4 / 60)
    last = now
    if (seconds > 0) {
      hand.move(seconds)
      world.update(seconds)
    }
    orbit.update()
    if (deferred()) stage.render(camera)
    else if (forward()) stage.renderForward(camera)
    else renderer.render(scene, camera)
    if (hasClock && !timing && drawn++ % 30 === 0) {
      timing = true
      renderer.resolveTimestampsAsync('render').then((ms) => {
        timing = false
        if (typeof ms === 'number' && ms > 0) {
          stats.draw = Number.isNaN(stats.draw) ? ms : 0.7 * stats.draw + 0.3 * ms
        }
      }, showError)
    }
    fps.end()
  })
}

start().catch(showError)
