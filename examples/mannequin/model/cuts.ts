/** Where the mannequin is cut flat, on its left side: a point of each cut, and the way out of it. */
export const CUTS = {
  neck: { at: [0, 0.285, -0.03], out: [0, 0.985, 0.174] },
  hips: { at: [0, -0.285, 0], out: [0, -1, 0] },
  arm: { at: [0.222, 0.085, -0.05], out: [0.82, -0.572, 0] },
}
/**
 * Where the arm is: farther out than `out`, higher than `up`, not as far forward as `front`. Its cut is
 * only there, or it would go on through the hips and the side of the breast.
 */
export const ARM = { out: 0.15, up: -0.02, front: 0.025 }
