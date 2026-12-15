// Sand on hills: particles and rigid crates, balls and capsules fall on a ground that is a grid
// of heights, run, roll and slide down its slopes and gather in its valleys. A ball under the
// pointer pushes them.
//
// A ground with hills is `new Ground({ heights, rows, columns, size })`: a height for each point
// of a grid, laid out as the vertices of a three.js PlaneGeometry turned to lie flat. So the same
// numbers make the ground the particles touch and the one that is drawn: height k is the y of
// vertex k.
//
// `ground.update` gives it other heights while the world runs, and another grid if it is said:
// the panel changes how high the hills are and how fine the grid is with what lies on it left
// where it is, and an image can be loaded as the ground, its light parts high. The image is
// drawn again at the size of the grid, by the browser: the engine takes numbers.
//
// Made with the engine's `World` alone, as someone who installs force-gpu would write it. What is
// not physics (the three.js scene, the ball under the pointer, the test with no screen) is in
// ../kit.

import { Body, type BodyShape, Ground, Particles, requestGPUDevice, Wall, World } from 'force-gpu'
import {
  BufferAttribute,
  Color,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  WireframeGeometry,
} from 'three/webgpu'
import { Pane } from 'tweakpane'
import { showError } from '../debug/viewer.js'
import { bodiesView } from '../kit/bodies-view.js'
import { checked } from '../kit/check.js'
import { type Hand, makeHand } from '../kit/hand.js'
import { drawParticles } from '../kit/particles-view.js'
import { seeded } from '../kit/random.js'
import { oneAtATime } from '../kit/serial.js'
import { makeStage, type Stage } from '../kit/stage.js'

const RADIUS = 0.1 // meters, of a particle
const DENSITY = 400 // kg/m³, of the balls and the capsules: about a light wood
const settings = {
  particles: 20000,
  bodies: 60, // rigid crates, balls and capsules that fall with the sand
  size: 32, // meters: how wide the ground is, along x and along z
  points: 65, // heights along each side: with 65 over 32 m, a square of the grid is 50 cm wide
  height: 3, // meters: how high the highest hill is
  friction: 0.5,
}

/**
 * How many heights a side the ground has: as the panel says, but never so many that a square is
 * narrower than a particle's radius, which the engine refuses.
 */
const points = () => Math.min(settings.points, Math.floor(settings.size / RADIUS) + 1)

/**
 * The heights of the ground: a few round hills and a ripple, `rows × columns` numbers, row after
 * row. Row 0 is the one farthest along −z, and each row goes from −x to +x.
 */
function hills(): Float32Array {
  const count = points()
  const half = settings.size / 2
  const heights = new Float32Array(count * count)
  // where each hill is and how wide, in shares of half the ground, and how high in shares of the highest
  const mounds = [
    [0, 0, 0.25, 1], // the one in the middle, which the sand falls on
    [0.56, 0.5, 0.22, 0.6],
    [-0.62, 0.44, 0.19, 0.5],
    [0.5, -0.56, 0.19, 0.55],
    [-0.56, -0.56, 0.22, 0.45],
  ]
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      const x = -half + (column * settings.size) / (count - 1)
      const z = -half + (row * settings.size) / (count - 1)
      let y = 0.04 * (Math.sin(x * 0.9) * Math.cos(z * 0.7) + 1)
      for (const [mx, mz, wide, share] of mounds) {
        y +=
          share *
          Math.exp(-((x - mx * half) ** 2 + (z - mz * half) ** 2) / (2 * (wide * half) ** 2))
      }
      // a rim all around, so that the sand stays on the ground
      const edge = Math.max(Math.abs(x), Math.abs(z)) / half
      heights[column + row * count] = settings.height * (y + 2 * Math.max(edge - 0.85, 0))
    }
  }
  return heights
}

/**
 * The heights of the ground from an image: the browser draws it again as many pixels wide and
 * high as the grid has points, whatever its own size, and each pixel is a height, black the
 * lowest and white as high as the panel says.
 */
function fromPicture(picture: ImageBitmap): Float32Array {
  const count = points()
  const canvas = new OffscreenCanvas(count, count)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('this browser gives no canvas to draw the image on')
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, 0, 0, count, count)
  const pixels = context.getImageData(0, 0, count, count).data
  const heights = new Float32Array(count * count)
  for (let k = 0; k < heights.length; k++) {
    // how light a pixel is, as the eye weighs red, green and blue
    const light =
      (0.2126 * pixels[k * 4] + 0.7152 * pixels[k * 4 + 1] + 0.0722 * pixels[k * 4 + 2]) / 255
    heights[k] = light * settings.height
  }
  return heights
}

/** The particles at the start: a block of layers over the middle, its lowest layer `low` up. */
function block(count: number, low: number): Float32Array {
  const random = seeded(1)
  const side = Math.max(Math.ceil(Math.cbrt(count)), Math.ceil(Math.sqrt(count / 12)))
  const spacing = 2 * RADIUS + 0.01
  const corner = (-(side - 1) * spacing) / 2
  const jitter = () => (random() - 0.5) * 0.01 // so that no particle is exactly over another
  const positions = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    positions.set(
      [
        corner + (i % side) * spacing + jitter(),
        low + Math.floor(i / (side * side)) * spacing + jitter(),
        corner + (Math.floor(i / side) % side) * spacing + jitter(),
        1,
      ],
      i * 4,
    )
  }
  return positions
}

/**
 * The ground as three.js draws it: a plane with a vertex for each height, turned to lie flat,
 * each vertex lifted to its height. Its triangles are the ones the particles touch.
 */
function drawGround(stage: Stage, ground: Ground): () => void {
  const geometry = new PlaneGeometry(
    ground.size[0],
    ground.size[1],
    ground.columns - 1,
    ground.rows - 1,
  ).rotateX(-Math.PI / 2)
  const heights = ground.heights as Float32Array
  const at = geometry.attributes.position
  const colors = new Float32Array(at.count * 3)
  const top = heights.reduce((most, h) => Math.max(most, h), 0.001)
  const low = new Color(0x8a9a78)
  const high = new Color(0xe8e2d0)
  const mixed = new Color()
  for (let k = 0; k < at.count; k++) {
    at.setY(k, heights[k])
    mixed.lerpColors(low, high, heights[k] / top).toArray(colors, k * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true }))
  const lines = new LineSegments(
    new WireframeGeometry(geometry),
    new LineBasicMaterial({ color: 0x6f7a62, transparent: true, opacity: 0.35 }),
  )
  stage.view.add(mesh, lines)
  return () => {
    stage.view.remove(mesh, lines)
    geometry.dispose()
  }
}

async function start(): Promise<void> {
  const device = await requestGPUDevice()
  let hand: Hand | undefined
  /** An image loaded as the ground, if any: else the hills. */
  let picture: ImageBitmap | undefined
  /** The ground as the panel says it now: its heights, its grid and its size. */
  const shape = () => ({
    heights: picture ? fromPicture(picture) : hills(),
    rows: points(),
    columns: points(),
    size: [settings.size, settings.size] as const,
  })
  // One ground and one world for the life of the page: the ground is given other heights, the
  // world is emptied and filled again.
  const ground = new Ground(shape())
  const world = new World({
    device,
    ground,
    particles: { radius: RADIUS, friction: settings.friction },
  })

  /**
   * The scene: the ground as the panel says it, four walls at its rim, a block of particles and
   * a ring of bodies let go over its middle.
   */
  const build = async () => {
    world.clear()
    ground.update(shape())
    const half = settings.size / 2
    world.add(
      new Wall({ normal: [1, 0, 0], constant: half }),
      new Wall({ normal: [-1, 0, 0], constant: half }),
      new Wall({ normal: [0, 0, 1], constant: half }),
      new Wall({ normal: [0, 0, -1], constant: half }),
    )
    world.add(new Particles({ positions: block(settings.particles, settings.height + 1.5) }))
    // Crates, balls and capsules in a ring over the hill in the middle: they roll and slide down
    // its sides.
    const random = seeded(2)
    for (let k = 0; k < settings.bodies; k++) {
      const turn = (k / settings.bodies) * Math.PI * 2
      const far = 1.5 + random() * 2.5
      const position: [number, number, number] = [
        Math.cos(turn) * far,
        settings.height + 3 + random() * 3,
        Math.sin(turn) * far,
      ]
      const turned: [number, number, number, number] = [
        random() - 0.5,
        random() - 0.5,
        random() - 0.5,
        1,
      ]
      const shape: BodyShape =
        k % 3 === 0
          ? { capsule: [0.18 + random() * 0.1, 0.4 + random() * 0.6] }
          : k % 3 === 1
            ? { ball: 0.2 + random() * 0.2 }
            : { box: [0.4 + random() * 0.4, 0.3 + random() * 0.3, 0.4 + random() * 0.4] }
      world.add(new Body({ shape, position, turn: turned, density: DENSITY }))
    }
    hand?.join(world)
    await world.init()
  }
  await build()
  if (await checked(world)) return

  const stage = await makeStage(device, { particles: true })
  // the ball under the pointer keeps its center on the ground, wherever the ground is
  const ball = makeHand(stage, 1.5, undefined, { on: (x, z) => ground.heightAt(x, z) })
  hand = ball
  stage.look([0, 1.5, 0], [15, 12, 20])
  let clearGround: (() => void) | undefined
  const bodies = bodiesView(stage.renderer, world, { hand: false })
  stage.view.add(bodies.group)
  const redraw = drawParticles(stage, world, RADIUS)
  /** The ground drawn again: after it was given other heights. */
  const redrawGround = () => {
    clearGround?.()
    clearGround = drawGround(stage, ground)
  }
  /** A new scene, and what draws it. */
  const again = oneAtATime(async () => {
    await build()
    redrawGround()
    redraw()
  }, showError)
  await again()
  /**
   * The ground given again as the panel says it now, with what lies on it left where it is: what
   * ends up under it is put back on it, and what is left in the air falls.
   */
  const reshape = () => {
    try {
      ground.update(shape())
      redrawGround()
    } catch (error) {
      showError(error)
    }
  }

  const pane = new Pane({ title: 'Sand on hills', expanded: window.innerWidth >= 600 })
  pane
    .addBinding(settings, 'particles', { label: 'particles', min: 1000, max: 200000, step: 1000 })
    .on('change', (event) => {
      if (event.last) again()
    })
  pane
    .addBinding(settings, 'bodies', { label: 'rigid bodies', min: 0, max: 300, step: 10 })
    .on('change', (event) => {
      if (event.last) again()
    })
  // A wider ground has its walls elsewhere, and walls stay where they are: a new scene.
  pane
    .addBinding(settings, 'size', { label: 'ground (m)', min: 16, max: 64, step: 4 })
    .on('change', (event) => {
      if (event.last) again()
    })
  // How fine and how high: the same ground, given again while the world runs.
  pane
    .addBinding(settings, 'points', { label: 'points a side', min: 9, max: 257, step: 8 })
    .on('change', reshape)
  pane
    .addBinding(settings, 'height', { label: 'height (m)', min: 0, max: 6, step: 0.25 })
    .on('change', reshape)
  pane
    .addBinding(settings, 'friction', { label: 'friction µ', min: 0, max: 1, step: 0.05 })
    .on('change', () => world.particles?.set({ friction: settings.friction }))
  // An image as the ground: any size, drawn again at the size of the grid.
  const file = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' })
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0]
    if (!chosen) return
    try {
      picture = await createImageBitmap(chosen)
      reshape()
    } catch (error) {
      showError(error)
    }
    file.value = '' // so that the same image can be chosen again
  })
  pane.addButton({ title: 'load an image' }).on('click', () => file.click())
  /** An image from an address as the ground: one of ours, or the one `?image=` names. */
  const fetched = async (address: string) => {
    try {
      const answer = await fetch(address)
      if (!answer.ok) throw new Error(`no image at ${address}`)
      picture = await createImageBitmap(await answer.blob())
      reshape()
    } catch (error) {
      showError(error)
    }
  }
  // an image of ours, 200 × 120 pixels: an island with a crater and a ridge
  pane
    .addButton({ title: 'an island, from an image' })
    .on('click', () => fetched('../heightmaps/island.png'))
  const asked = new URLSearchParams(location.search).get('image')
  if (asked) await fetched(asked)
  pane.addButton({ title: 'hills again' }).on('click', () => {
    picture = undefined
    reshape()
  })
  pane.addButton({ title: 'restart' }).on('click', again)

  // The hand is told where to be, then the world spends the time of the frame in whole steps.
  stage.start((seconds) => {
    ball.move(seconds)
    world.update(seconds)
    bodies.draw()
  })
}

start().catch(showError)
