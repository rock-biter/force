// The T-shirt of its page (chapter 081): made from its pattern with triangles as wide as the
// particles, converted into a cloth, and placed where it starts. The engine
// (../heap-simulation/main.ts) reads `cloth` and `pose` when it builds the simulation; its panel
// changes the radius, the shape the springs rest in, and the way the T-shirt starts.

import { Euler, Matrix4, Vector3 } from 'three/webgpu'
import { type Cloth, convert, type RestShape } from './convert.js'
import { type Shirt, tshirt } from './pattern.js'

/** How the T-shirt starts: lying, a little above the floor, to fall; or upright in the air, with no gravity. */
export type Mode = 'drop' | 'float'

/** Where it starts, for each way: turned, then moved so that its lowest point is this high. */
const POSES: Record<Mode, { turn: Euler; lowest: number }> = {
  // lying on its back, a little tilted, its lowest point 30 cm above the floor
  drop: { turn: new Euler(-Math.PI / 2 + 0.25, 0.4, 0.12), lowest: 0.3 },
  // upright, as it was modelled, its middle about 1 m up
  float: { turn: new Euler(0.15, 0.5, 0), lowest: 0.65 },
}

export class TShirt {
  /** The model: the same T-shirt, 70 cm tall, whatever the size of its particles. */
  model!: Shirt
  /** Its particles and springs. */
  cloth!: Cloth
  /** Where the cloth starts: the model turned and moved over the middle of the floor. */
  pose = new Matrix4()
  rest: RestShape = 'pattern'
  mode: Mode = 'drop'
  radius = 0

  constructor(radius: number) {
    this.remake(radius)
  }

  /**
   * Makes the T-shirt again for particles of this radius: its pattern is cut into triangles one
   * diameter wide, so that a particle on each vertex touches its neighbours.
   */
  remake(radius: number): void {
    this.radius = radius
    this.model = tshirt(2 * radius)
    this.convert()
  }

  /** Makes the cloth again, with springs resting as `rest` says. */
  convert(): void {
    this.cloth = convert(this.model, this.rest, this.radius)
    this.place(this.mode)
  }

  /** Turns and moves the model as `mode` asks. */
  place(mode: Mode): void {
    this.mode = mode
    const { turn, lowest } = POSES[mode]
    const pose = new Matrix4().makeRotationFromEuler(turn)
    const low = new Vector3(Infinity, Infinity, Infinity)
    const high = new Vector3(-Infinity, -Infinity, -Infinity)
    const point = new Vector3()
    const { positions } = this.model
    for (let i = 0; i < positions.length / 3; i++) {
      point.fromArray(positions, 3 * i).applyMatrix4(pose)
      low.min(point)
      high.max(point)
    }
    const middle = low.clone().add(high).multiplyScalar(0.5)
    this.pose = new Matrix4().makeTranslation(-middle.x, lowest - low.y, -middle.z).multiply(pose)
  }

  /** The numbers of the conversion, for the panel. */
  get numbers() {
    const { cloth, model } = this
    const edges = cloth.links.filter((link) => !link[4]).length
    return {
      particles: cloth.positions.length / 3,
      triangles: model.triangles.length / 3,
      edges,
      folds: cloth.links.length - edges,
      groups: cloth.groups,
      typical: cloth.typical,
      short: (100 * cloth.short) / edges,
      seams: cloth.seams,
      freeFolds: cloth.freeFolds,
    }
  }
}
