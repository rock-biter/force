// A short-sleeved T-shirt made the way a garment is made: two flat pieces cut from a pattern, front
// and back, sewn at the shoulders, along the sleeves and down the sides. Triangles of one size,
// from a net of triangles inside the outline (chapter 080). The T-shirt itself is made by
// examples/tshirt/pattern.ts, which the page of the T-shirt uses too: this script writes it as an
// OBJ file.
// Run with: node docs/topics/tshirt-pattern.mjs <out.obj> [spacing in meters, default 0.025]
// v: the shirt in 3D, front at +z and back at -z, puffed apart; vt: the flat pattern, in meters
// (the rest shape). A vertex on a seam is one vertex, shared by the two pieces, with a point of the
// pattern on each piece, as in the Berkeley files: an edge whose two triangles name different vt
// is on a seam.
import { writeFileSync } from 'node:fs'
import { toObj, tshirt } from '../../examples/tshirt/pattern.ts'

const out = process.argv[2] ?? 'tshirt.obj'
const h = Number(process.argv[3]) || 0.025
const shirt = tshirt(h)
writeFileSync(out, toObj(shirt, h))
console.log(
  `${out}: ${shirt.positions.length / 3} vertices, ${shirt.triangles.length / 3} triangles, ${shirt.sewn} on seams`,
)
