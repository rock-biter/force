// Which rule best makes the friction of a pair out of one number for each material?
// Run with: node docs/topics/friction-mixing.mjs
//
// The pairs are the dry, clean, static coefficients of The Engineering ToolBox, "Friction -
// Coefficients for Common Materials and Surfaces" (engineeringtoolbox.com/friction-coefficients-d_778.html,
// read on December 14, 2026), a range taken at its middle. The page names no source for its
// values, and some of its rows disagree with each other (cast iron on steel is 0.4 and 0.23): we
// kept the first. So this says which rule bends best to a table of this kind, not what is true.
//
// For each rule we look for the number of each material that makes the rule's answers nearest
// the table's, and report how far they stay: a material at a time, the best of 0 to 2 in steps of
// 0.005, round and round until nothing changes.

const PAIRS = [
  ['aluminum', 'aluminum', 1.2],
  ['aluminum', 'steel', 0.61],
  ['brass', 'steel', 0.51],
  ['brass', 'cast iron', 0.3],
  ['cast iron', 'oak', 0.49],
  ['cast iron', 'steel', 0.4],
  ['cast iron', 'cast iron', 1.1],
  ['copper', 'copper', 1.6],
  ['copper', 'cast iron', 1.05],
  ['copper', 'steel', 0.53],
  ['copper', 'glass', 0.68],
  ['glass', 'glass', 0.95],
  ['glass', 'nickel', 0.78],
  ['graphite', 'steel', 0.1],
  ['graphite', 'graphite', 0.1],
  ['ice', 'steel', 0.03],
  ['ice', 'ice', 0.1],
  ['nickel', 'nickel', 0.9],
  ['nickel', 'steel', 0.64],
  ['nylon', 'nylon', 0.2],
  ['nylon', 'steel', 0.4],
  ['oak', 'oak', 0.58],
  ['plexiglas', 'plexiglas', 0.8],
  ['plexiglas', 'steel', 0.45],
  ['polystyrene', 'polystyrene', 0.5],
  ['polystyrene', 'steel', 0.325],
  ['teflon', 'teflon', 0.04],
  ['teflon', 'steel', 0.125],
  ['steel', 'steel', 0.65],
  ['zinc', 'cast iron', 0.85],
  ['zinc', 'zinc', 0.6],
]
const RULES = {
  'geometric mean, √(a b)': (a, b) => Math.sqrt(a * b),
  average: (a, b) => (a + b) / 2,
  'product, a b': (a, b) => a * b,
  smaller: Math.min,
  larger: Math.max,
}
const names = [...new Set(PAIRS.flatMap(([a, b]) => [a, b]))]
console.log(`${PAIRS.length} pairs of ${names.length} materials\n`)
console.log('| rule | mean error | worst error | the worst pair |\n| --- | --- | --- | --- |')
for (const [label, rule] of Object.entries(RULES)) {
  const mu = Object.fromEntries(names.map((n) => [n, 0.5]))
  const errors = () => PAIRS.map(([a, b, real]) => Math.abs(rule(mu[a], mu[b]) - real))
  const total = () => errors().reduce((s, e) => s + e * e, 0)
  for (let round = 0; round < 200; round++) {
    let changed = false
    for (const n of names) {
      let best = mu[n]
      let least = total()
      for (let v = 0; v <= 2.0001; v += 0.005) {
        mu[n] = v
        const t = total()
        if (t < least - 1e-12) {
          least = t
          best = v
          changed = true
        }
      }
      mu[n] = best
    }
    if (!changed) break
  }
  const e = errors()
  const worst = e.indexOf(Math.max(...e))
  const [a, b, real] = PAIRS[worst]
  console.log(
    `| ${label} | ${(e.reduce((s, x) => s + x, 0) / e.length).toFixed(3)} | ${e[worst].toFixed(2)} | ${a} on ${b}: ${rule(mu[a], mu[b]).toFixed(2)} for ${real} |`,
  )
}
