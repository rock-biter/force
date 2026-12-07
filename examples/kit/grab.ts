// A hand that takes hold of a cloth, a rope or a soft body under the pointer and drags it, with
// the world's `grab` (decision 093). The engine picks what the ray meets and drags it; here, only
// the pointer's ray, and the plane the hand moves on: facing the camera, through the point it
// took. Pressing where there is nothing turns the camera, as before; on a phone one finger grabs
// and two turn the camera.

import type { GrabOptions, Grip, World } from 'force-gpu'
import { Plane, Raycaster, Vector2, Vector3 } from 'three/webgpu'
import type { Stage } from './stage.js'

export function grabWith(stage: Stage, world: World, options: GrabOptions = {}): void {
  const canvas = stage.renderer.domElement
  const raycaster = new Raycaster()
  const screen = new Vector2()
  const plane = new Plane()
  const aim = new Vector3()
  let grip: Grip | undefined
  let holding: number | undefined // the pointer that pressed, by its pointerId
  /** The pointer's ray, from the camera through the point of the canvas under it. */
  const aimAt = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect()
    screen.set(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      -((event.clientY - box.top) / box.height) * 2 + 1,
    )
    raycaster.setFromCamera(screen, stage.camera)
  }
  const letGo = () => {
    grip?.release()
    grip = undefined
    holding = undefined
    stage.orbit.enabled = true
    canvas.style.cursor = ''
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (holding !== undefined || !world.isStarted) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    holding = event.pointerId
    aimAt(event)
    const { origin, direction } = raycaster.ray
    // The camera starts turning meanwhile, as with any press: once the hand holds, it stops.
    world.grab(origin.toArray(), direction.toArray(), options).then((taken) => {
      if (!taken || holding !== event.pointerId) {
        taken?.release()
        if (holding === event.pointerId) holding = undefined
        return
      }
      grip = taken
      stage.orbit.enabled = false
      plane.setFromNormalAndCoplanarPoint(
        stage.camera.getWorldDirection(aim),
        new Vector3(...taken.point),
      )
      canvas.style.cursor = 'grabbing'
    })
  })
  canvas.addEventListener('pointermove', (event) => {
    if (!grip || event.pointerId !== holding) return
    aimAt(event)
    // a ray that misses the plane leaves the hand where it is
    if (raycaster.ray.intersectPlane(plane, aim)) grip.moveTo(aim.toArray())
  })
  // The pointer may be let go anywhere, also outside the canvas.
  for (const type of ['pointerup', 'pointercancel'] as const) {
    window.addEventListener(type, (event) => {
      if (event.pointerId === holding) letGo()
    })
  }
}
