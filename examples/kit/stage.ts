// What a demo needs around its physics, and is not physics: a three.js renderer on the device the
// world simulates on, a scene with a floor of 1 m cells, a camera that the pointer turns, and a
// loop that says how long each frame lasted. Each demo keeps its own world, scene and panel.

import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Color, GridHelper, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu'

export interface Stage {
  renderer: WebGPURenderer
  /** The three.js scene: a demo adds what it draws. */
  view: Scene
  camera: PerspectiveCamera
  orbit: OrbitControls
  /** Puts the camera at `from`, looking at `target`: both in meters. */
  look(target: readonly [number, number, number], from: readonly [number, number, number]): void
  /**
   * Starts drawing. Before each frame `frame` is called with the seconds since the last one, a
   * fifteenth of a second at most: there the demo moves its world on.
   */
  start(frame: (seconds: number) => void): void
}

/** A stage on the given device: the same the world is made with, so that drawing copies nothing. */
export async function makeStage(device: GPUDevice): Promise<Stage> {
  const renderer = new WebGPURenderer({ device, antialias: true })
  await renderer.init()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  document.body.append(renderer.domElement)

  const view = new Scene()
  view.background = new Color(0xd8d8d8)
  view.add(new GridHelper(40, 40, 0x888888, 0xb0b0b0)) // cells of 1 m

  const camera = new PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 400)
  const orbit = new OrbitControls(camera, renderer.domElement)
  orbit.enableDamping = true
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  return {
    renderer,
    view,
    camera,
    orbit,
    look(target, from) {
      orbit.target.set(...target)
      camera.position.set(...from)
    },
    start(frame) {
      let last: number | undefined
      renderer.setAnimationLoop((now) => {
        const seconds = last === undefined ? 0 : Math.min((now - last) / 1000, 4 / 60)
        last = now
        if (seconds > 0) frame(seconds)
        orbit.update()
        renderer.render(view, camera)
      })
    },
  }
}
