// The fixed scenes of the soft body lab (chapter 194), run for every method: node soft-body-scenes.mjs
// One line a method and scene. 2 substeps and 3 passes of each method a substep, unless said.
import { block, makeSim } from './soft-body-lab.mjs'

const H = 0.1
const methods = {
  springs: { method: 'S' },
  'tets+volume': { method: 'T' },
  'neo-Hookean VBD 1e6': { method: 'V', young: 1e6 },
  regions: { method: 'R', stiffness: 1, vol: 1 },
  'regions soft': { method: 'R', stiffness: 0.5, vol: 1 },
}
const only = process.argv[2]
const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : String(v))

function height(sim) {
  let top = -Infinity
  for (const p of sim.x) top = Math.max(top, p[1])
  return top + sim.radius
}

// 1. a cube of 6x6x6 at rest on the floor: how much it sinks under its own weight, its volume,
//    and whether it comes to rest
function rests(o, extra = {}) {
  const body = block(6, 6, 6, H, [0, H / 2, 0])
  const sim = makeSim(body, { ...o, ...extra })
  const v0 = sim.volume()
  for (let s = 0; s < 240; s++) sim.step()
  return `h ${fmt(height(sim) * 1000)} mm of 600  vol ${fmt((sim.volume() / v0 - 1) * 100, 2)}%  speed ${fmt(sim.speed() * 1000, 2)} mm/s  inv ${sim.inverted()}`
}

// 2. a beam of 4x4x16 held by one end: how far its tip hangs, with few and many passes
function beam(o, extra = {}) {
  const body = block(10, 4, 4, H, [0, 2, 0])
  const pins = []
  for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) pins.push(body.id(0, j, k))
  const sim = makeSim(body, { ...o, ...extra, floor: false, pins })
  const tip = body.id(9, 2, 2)
  const y0 = sim.x[tip][1]
  for (let s = 0; s < 900; s++) sim.step()
  return `tip ${fmt((y0 - sim.x[tip][1]) * 1000)} mm  speed ${fmt(sim.speed() * 1000, 1)} mm/s  inv ${sim.inverted()}`
}

// 3. a cube dropped from 3 m: the lowest its top goes, and what is left after
function drop(o) {
  const body = block(6, 6, 6, H, [0, 3, 0])
  const sim = makeSim(body, o)
  const v0 = sim.volume()
  let low = Infinity
  let inv = 0
  let minVol = 1
  const tops = []
  for (let s = 0; s < 300; s++) {
    sim.step()
    tops.push(height(sim))
    if (s > 30) low = Math.min(low, height(sim))
    inv = Math.max(inv, sim.inverted())
    minVol = Math.min(minVol, sim.volume() / v0)
  }
  const tail = tops.slice(60, 180)
  const mean = tail.reduce((a, b) => a + b) / tail.length
  let cross = 0
  for (let i = 1; i < tail.length; i++) if ((tail[i] - mean) * (tail[i - 1] - mean) < 0) cross++
  return `wobble ${fmt(cross / 4, 1)} Hz  lowest top ${fmt(low * 1000)} mm  min vol ${fmt(minVol * 100)}%  worst inv ${inv}  end h ${fmt(height(sim) * 1000)}  speed ${fmt(sim.speed() * 1000, 1)}  inv ${sim.inverted()}`
}

// 4. every particle thrown onto one plane, then let go with no gravity: does the cube come back
function flat(o) {
  const body = block(5, 5, 5, H, [0, 1, 0])
  const sim = makeSim(body, { ...o, floor: false, gravity: 0 })
  const v0 = sim.volume()
  for (const p of sim.x) p[1] = 1.2
  for (let s = 0; s < 240; s++) sim.step()
  return `vol ${fmt((sim.volume() / v0) * 100)}%  inv ${sim.inverted()}  speed ${fmt(sim.speed() * 1000, 1)}`
}

// 5. every particle put at a random place in a box of 1 m: the same question
function scrambled(o) {
  const body = block(5, 5, 5, H, [0, 1, 0])
  const sim = makeSim(body, { ...o, floor: false, gravity: 0 })
  const v0 = sim.volume()
  let seed = 7
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (const p of sim.x) {
    p[0] = rnd()
    p[1] = 1 + rnd()
    p[2] = rnd()
  }
  for (let s = 0; s < 300; s++) sim.step()
  return `vol ${fmt((sim.volume() / v0) * 100)}%  inv ${sim.inverted()}  speed ${fmt(sim.speed() * 1000, 1)}`
}

// 6. a cube under a lid that comes down to half its height and goes back: volume while pressed,
//    and how far it bulges sideways
function pressed(o) {
  const body = block(6, 6, 6, H, [0, H / 2, 0])
  let lid = 0.7
  const sim = makeSim(body, { ...o, lid: () => lid })
  const v0 = sim.volume()
  let minVol = 1
  let inv = 0
  let wide = 0
  for (let s = 0; s < 360; s++) {
    if (s < 120) lid = 0.7 - (0.4 * s) / 120
    else if (s >= 180 && s < 240) lid = 0.3 + (0.6 * (s - 180)) / 60
    sim.step()
    if (s === 170) {
      let lo = Infinity,
        hi = -Infinity
      for (const p of sim.x) {
        lo = Math.min(lo, p[0])
        hi = Math.max(hi, p[0])
      }
      wide = hi - lo + 2 * sim.radius
    }
    minVol = Math.min(minVol, sim.volume() / v0)
    inv = Math.max(inv, sim.inverted())
  }
  return `width pressed ${fmt(wide * 1000)} mm of 600  min vol ${fmt(minVol * 100)}%  worst inv ${inv}  end h ${fmt(height(sim) * 1000)}  inv ${sim.inverted()}`
}

const scenes = { rests, beam, drop, flat, scrambled, pressed }
for (const [sname, scene] of Object.entries(scenes)) {
  if (only && !sname.startsWith(only)) continue
  console.log(`\n== ${sname}`)
  for (const [name, o] of Object.entries(methods)) {
    const t = performance.now()
    let out
    try {
      out = scene(o)
    } catch (e) {
      out = `FAILED ${e.message}`
    }
    console.log(`${name.padEnd(20)} ${out}  [${fmt(performance.now() - t, 0)} ms]`)
  }
}
if (!only || only === 'passes') {
  console.log('\n== beam, tip in mm by passes × substeps (2x3, 2x10, 3x4, 6x4, 2x30)')
  for (const [name, o] of Object.entries(methods)) {
    const row = [
      [2, 3],
      [2, 10],
      [3, 4],
      [6, 4],
      [2, 30],
    ].map(([substeps, passes]) => beam(o, { substeps, passes }).split('  ')[0].slice(4))
    console.log(`${name.padEnd(20)} ${row.join(' | ')}`)
  }
  console.log('\n== cost: groups (launches a pass)')
  for (const [name, o] of Object.entries(methods)) {
    const sim = makeSim(block(6, 6, 6, H), o)
    console.log(`${name.padEnd(20)} ${JSON.stringify(sim.stats)}`)
  }
}
