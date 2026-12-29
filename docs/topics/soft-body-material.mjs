// Regions against a material (chapter 196): node soft-body-material.mjs
// The same block held by shape matching in regions, and by a neo-Hookean material in XPBD solved
// cell by cell, at several numbers of substeps × passes. A block of particles of 1 kg, 10 cm
// apart: 1000 kg/m³.
import { block, makeSim } from './soft-body-lab.mjs'

const H = 0.1
const budgets = [
  [2, 2],
  [2, 4],
  [4, 2],
  [8, 1],
  [16, 1],
]
const methods = {
  'regions 0.5': { method: 'R', stiffness: 0.5, vol: 1 },
  'regions 0.5 firm 0.3': { method: 'R', stiffness: 0.5, vol: 1, firm: 0.3 },
  'material 30 kPa': { method: 'N', young: 3e4 },
  'material 100 kPa': { method: 'N', young: 1e5 },
  'material 1 MPa': { method: 'N', young: 1e6 },
  'material 10 MPa': { method: 'N', young: 1e7 },
  '1 MPa, one by one': { method: 'N', young: 1e6, coupled: false },
}
const only = process.argv[2]
const top = (sim) => Math.max(...sim.x.map((p) => p[1])) + sim.radius
const mm = (v) => (Number.isFinite(v) ? (v * 1000).toFixed(0) : String(v))

const scenes = {
  // a cube at rest: how much lower than 600 mm; for a material, ρ g L² / 2E
  sag(o) {
    const sim = makeSim(block(6, 6, 6, H, [0, H / 2, 0]), o)
    for (let s = 0; s < 300; s++) sim.step()
    return `${mm(0.6 - top(sim))}${sim.speed() > 0.05 ? '~' : ''}`
  },
  // a beam of 4 × 4 × 10 held by an end: how far its tip hangs
  beam(o) {
    const body = block(10, 4, 4, H, [0, 2, 0])
    const pins = []
    for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) pins.push(body.id(0, j, k))
    const sim = makeSim(body, { ...o, floor: false, pins })
    const tip = body.id(9, 2, 2)
    const y0 = sim.x[tip][1]
    for (let s = 0; s < 600; s++) sim.step()
    return `${mm(y0 - sim.x[tip][1])}${sim.speed() > 0.05 ? '~' : ''}`
  },
  // dropped from 3 m: the lowest its top goes, and tetrahedra inside out at the end
  drop(o) {
    const sim = makeSim(block(6, 6, 6, H, [0, 3, 0]), o)
    let low = 9
    for (let s = 0; s < 300; s++) {
      sim.step()
      if (s > 30) low = Math.min(low, top(sim))
    }
    return `${mm(low)}/${sim.inverted()}${sim.speed() > 0.05 ? '~' : ''}`
  },
  // under a lid that comes down to half its height: width, and volume left
  press(o) {
    let lid = 0.7
    const sim = makeSim(block(6, 6, 6, H, [0, H / 2, 0]), { ...o, lid: () => lid })
    const v0 = sim.volume()
    for (let s = 0; s < 170; s++) {
      if (s < 120) lid = 0.7 - (0.4 * s) / 120
      sim.step()
    }
    let lo = 9
    let hi = -9
    for (const p of sim.x) {
      lo = Math.min(lo, p[0])
      hi = Math.max(hi, p[0])
    }
    return `${mm(hi - lo + H)}/${((sim.volume() / v0) * 100).toFixed(0)}%`
  },
  // every particle on one plane, no gravity: volume back, and still inside out
  flat(o) {
    const sim = makeSim(block(5, 5, 5, H, [0, 1, 0]), { ...o, floor: false, gravity: 0 })
    const v0 = sim.volume()
    for (const p of sim.x) p[1] = 1.2
    for (let s = 0; s < 240; s++) sim.step()
    return `${((sim.volume() / v0) * 100).toFixed(0)}%/${sim.inverted()}`
  },
}
console.log(
  '~ after a number: still moving faster than 5 cm/s. Budgets, substeps × passes:',
  budgets.map((b) => b.join('×')).join('  '),
)
for (const [sname, scene] of Object.entries(scenes)) {
  if (only && sname !== only) continue
  console.log(`\n== ${sname}`)
  for (const [name, o] of Object.entries(methods)) {
    const row = budgets.map(([substeps, passes]) => {
      try {
        return scene({ ...o, substeps, passes })
      } catch (e) {
        return `FAILED ${e.message}`.slice(0, 24)
      }
    })
    console.log(`${name.padEnd(22)} ${row.join(' | ')}`)
  }
}
