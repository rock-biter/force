// The particles of a world as three.js draws them: small spheres, straight from the buffer the
// world writes. That buffer is another after every `world.particles.reset`, so the view is made
// again then.

import type { World } from 'force-gpu'
import { ParticleView, type ParticleViewOptions } from '../debug/particles.js'
import type { Stage } from './stage.js'

/**
 * Draws the particles of the world on the stage, and gives back what makes the drawing again:
 * call it after every `world.particles.reset`, with other options if the colors change. `radius`
 * is the one the world was made with.
 */
export function drawParticles(
  stage: Stage,
  world: World,
  radius: number,
  options?: ParticleViewOptions,
): (again?: ParticleViewOptions) => void {
  let view: ParticleView | undefined
  const draw = (again = options) => {
    options = again
    if (view) stage.view.remove(view.mesh)
    view = undefined
    const particles = world.particles
    if (!particles?.buffer || particles.count === 0) return
    view = new ParticleView(
      stage.renderer,
      {
        particleCount: particles.count,
        positionBuffer: particles.buffer,
        radius,
        propertiesBuffer: particles.sizesBuffer,
      },
      options,
    )
    stage.view.add(view.mesh)
  }
  draw()
  return draw
}
