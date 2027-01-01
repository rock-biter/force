// The surface where a field is zero, as a mesh of quads (surface nets): a point in each cell the
// surface crosses, at the middle of its crossings, and a quad around each edge it crosses. `low`
// and `high` are the corners of the box looked at, in meters; a box as wide on both sides of x = 0
// is read on one side only and mirrored, so the two halves come out the same.
export function net(field, low, high, cell) {
  const n = [0, 1, 2].map((k) => Math.ceil((high[k] - low[k]) / cell) + 1)
  if (low[0] === -high[0]) low = [(-(n[0] - 1) * cell) / 2, low[1], low[2]]
  const at = (i, j, k) => i + n[0] * (j + n[1] * k)
  const v = new Float32Array(n[0] * n[1] * n[2])
  const mirror = Math.abs(low[0] + low[0] + (n[0] - 1) * cell) < 1e-9
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++)
        v[at(i, j, k)] =
          mirror && 2 * i > n[0] - 1
            ? v[at(n[0] - 1 - i, j, k)]
            : field([low[0] + i * cell, low[1] + j * cell, low[2] + k * cell])
  // The points: one for each cell with corners both inside and outside.
  const index = new Int32Array(v.length).fill(-1),
    points = [],
    faces = []
  for (let k = 0; k + 1 < n[2]; k++)
    for (let j = 0; j + 1 < n[1]; j++)
      for (let i = 0; i + 1 < n[0]; i++) {
        let sum = [0, 0, 0],
          many = 0
        for (let axis = 0; axis < 3; axis++)
          for (let c = 0; c < 4; c++) {
            const o = [0, 0, 0]
            o[(axis + 1) % 3] = c & 1
            o[(axis + 2) % 3] = c >> 1
            const e = [...o]
            e[axis] = 1
            const a = v[at(i + o[0], j + o[1], k + o[2])],
              b = v[at(i + e[0], j + e[1], k + e[2])]
            if (a < 0 === b < 0) continue
            const t = a / (a - b)
            for (let x = 0; x < 3; x++) sum[x] += o[x] + (e[x] - o[x]) * t
            many++
          }
        if (!many) continue
        index[at(i, j, k)] = points.length / 3
        points.push(
          low[0] + (i + sum[0] / many) * cell,
          low[1] + (j + sum[1] / many) * cell,
          low[2] + (k + sum[2] / many) * cell,
        )
      }
  // The quads: around each edge with one end inside and one outside, the four cells that share it.
  for (let k = 1; k + 1 < n[2]; k++)
    for (let j = 1; j + 1 < n[1]; j++)
      for (let i = 1; i + 1 < n[0]; i++)
        for (let axis = 0; axis < 3; axis++) {
          const o = [i, j, k],
            e = [i, j, k]
          e[axis]++
          const a = v[at(o[0], o[1], o[2])],
            b = v[at(e[0], e[1], e[2])]
          if (a < 0 === b < 0) continue
          const [u, w] = [(axis + 1) % 3, (axis + 2) % 3]
          const q = [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ].map(([du, dw]) => {
            const c = [...o]
            c[u] -= du
            c[w] -= dw
            return index[at(c[0], c[1], c[2])]
          })
          faces.push(...(a < 0 ? q : q.reverse()))
        }
  return largest(points, faces)
}

/** The largest of the pieces of a mesh: a field that is not quite a distance leaves crumbs about. */
function largest(points, faces) {
  const parent = Int32Array.from({ length: points.length / 3 }, (_, i) => i)
  const root = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (let i = 0; i < faces.length; i += 4) {
    for (let k = 1; k < 4; k++) parent[root(faces[i])] = root(faces[i + k])
  }
  const many = new Map()
  for (const i of parent.keys()) many.set(root(i), (many.get(root(i)) ?? 0) + 1)
  const [most] = [...many].reduce((a, b) => (b[1] > a[1] ? b : a))
  const number = new Map()
  for (const i of parent.keys()) if (root(i) === most) number.set(i, number.size)
  const kept = [...number.keys()].flatMap((i) => points.slice(i * 3, i * 3 + 3))
  const quads = []
  for (let i = 0; i < faces.length; i += 4) {
    if (number.has(faces[i])) for (let k = 0; k < 4; k++) quads.push(number.get(faces[i + k]))
  }
  return { points: Float32Array.from(kept), quads: Int32Array.from(quads) }
}
