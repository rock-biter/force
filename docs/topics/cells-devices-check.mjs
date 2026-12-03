// The rules of chapter 042, read again against every device that ran the benchmark page
// (cells-devices.json) and our Mac M1 (cells-study.json). The same six questions as the charts page
// (examples/cells-study/main.ts, section 7), the same measures and the same grouping: by the maker
// of the GPU, and by phone or computer. A model sent more than once counts once, as the mean of its
// runs. A ratio divides two times of one device: above 1.05 the rule holds there, below 0.95 it is
// broken, in between the two ways are level.
// Run with: node docs/topics/cells-devices-check.mjs
import { readFileSync } from 'node:fs'

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
const mac = {
  device: 'our Mac M1',
  gpu: 'apple',
  browser: 'Chrome on macOS',
  rows: read('./cells-study.json').reference.rows,
}
const devices = [mac, ...read('./cells-devices.json').devices]

// A step, in ms, of one measure of the plan on one device; undefined if it did not run.
const stepOf = (d, sweep, count, way, inOrder, world = 0) => {
  const row = d.rows.find(
    (r) =>
      r[0] === sweep &&
      r[2] === count &&
      r[3] === world &&
      r[4] === way &&
      r[6] === inOrder &&
      (way !== 'blocks' || sweep === 'hash' || r[5] === 32),
  )
  const value = row?.[10]
  return typeof value === 'number' && value > 0 ? value : undefined
}
const over = (a, b) => (a !== undefined && b !== undefined ? a / b : undefined)

const VENDOR = {
  apple: 'Apple',
  nvidia: 'NVIDIA',
  amd: 'AMD',
  intel: 'Intel',
  qualcomm: 'Qualcomm',
  arm: 'ARM',
  'img-tec': 'Imagination',
}
const phone = (d) => /iOS|Android/.test(d.browser)
const groupOf = (d) =>
  `${VENDOR[d.gpu.split(' ')[0].toLowerCase()] ?? 'unnamed GPU'}, ${phone(d) ? 'phones' : 'computers'}`

// one entry per model, with all its runs
const models = []
for (const d of devices) {
  const same = d.model ? models.find((m) => m.label === d.model) : undefined
  if (same) same.runs.push(d)
  else models.push({ label: d.model ?? d.device, runs: [d], group: groupOf(d) })
}
const meanOf = (value) => (m) => {
  const values = m.runs.map(value).filter((v) => v !== undefined)
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined
}

const blocks = (d) => stepOf(d, 'count', 100000, 'blocks', 1)
const QUESTIONS = [
  [
    'order: random over in order, table',
    (d) => over(stepOf(d, 'count', 100000, 'blocks', 0), blocks(d)),
  ],
  [
    'order: random over in order, grid',
    (d) => over(stepOf(d, 'count', 100000, 'grid', 0), stepOf(d, 'count', 100000, 'grid', 1)),
  ],
  ['small world: table over grid', (d) => over(blocks(d), stepOf(d, 'count', 100000, 'grid', 1))],
  [
    'world of 20 m: grid over table',
    (d) =>
      over(stepOf(d, 'world', 100000, 'grid', 1, 20), stepOf(d, 'world', 100000, 'blocks', 1, 20)),
  ],
  [
    'world of 40 m: grid over table',
    (d) =>
      over(stepOf(d, 'world', 100000, 'grid', 1, 40), stepOf(d, 'world', 100000, 'blocks', 1, 40)),
  ],
  [
    'hash: rows together over blocks of 32',
    (d) => over(stepOf(d, 'hash', 100000, 'rows', 1), blocks(d)),
  ],
  [
    'hash: scattered over blocks of 32',
    (d) => over(stepOf(d, 'hash', 100000, 'scattered', 1), blocks(d)),
  ],
  [
    'hash: blocks of 8 over blocks of 32',
    (d) => over(stepOf(d, 'hash', 100000, 'blocks', 1), blocks(d)),
  ],
  [
    'hash: Z-order over blocks of 32',
    (d) => over(stepOf(d, 'count', 100000, 'zorder', 1), blocks(d)),
  ],
  [
    '4 places over the best, 100 000',
    (d) =>
      over(
        stepOf(d, 'count', 100000, 'places', 0),
        Math.min(
          ...['grid', 'blocks', 'zorder']
            .map((w) => stepOf(d, 'count', 100000, w, 1))
            .filter((v) => v !== undefined),
        ),
      ),
  ],
  [
    '4 places over the best, 10 000',
    (d) =>
      over(
        stepOf(d, 'count', 10000, 'places', 0),
        Math.min(
          ...['grid', 'blocks', 'zorder']
            .map((w) => stepOf(d, 'count', 10000, w, 1))
            .filter((v) => v !== undefined),
        ),
      ),
  ],
]

const median = (list) => {
  const s = [...list].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
/** above / level / below, the median and the range, for a set of models. */
function tally(list, value) {
  const v = list.map(meanOf(value)).filter((x) => x !== undefined)
  if (!v.length) return '—'
  const above = v.filter((x) => x > 1.05).length
  const below = v.filter((x) => x < 0.95).length
  return `${String(above).padStart(2)} ↑ ${String(v.length - above - below).padStart(2)} = ${String(below).padStart(2)} ↓  median ${median(v).toFixed(2)}  (${Math.min(...v).toFixed(2)} to ${Math.max(...v).toFixed(2)})`
}

const groups = [...new Set(models.map((m) => m.group))].sort()
console.log(`${devices.length} runs, ${models.length} models (our Mac among them).`)
console.log(`Each line: models where the ratio is above 1.05 ↑, level =, below 0.95 ↓.\n`)
for (const [question, value] of QUESTIONS) {
  console.log(question)
  console.log(`  ${'all'.padEnd(22)} ${tally(models, value)}`)
  for (const g of groups) {
    const list = models.filter((m) => m.group === g)
    console.log(`  ${`${g} (${list.length})`.padEnd(22)} ${tally(list, value)}`)
  }
  console.log()
}
const noGrid = models.filter((m) =>
  m.runs.every((d) => stepOf(d, 'world', 100000, 'grid', 1, 320) === undefined),
)
console.log(`world of 320 m: the grid did not fit on ${noGrid.length} of ${models.length}`)
const frame = models.map(meanOf(blocks)).filter((v) => v !== undefined)
console.log(
  `a step of 100 000 with the table fits in a frame (16.7 ms) on ${frame.filter((v) => v < 1000 / 60).length} of ${frame.length}; slowest ${Math.max(...frame).toFixed(1)} ms`,
)
