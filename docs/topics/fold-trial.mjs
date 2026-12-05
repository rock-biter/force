// A cloth dropped on its edge, that folds onto itself: do its particles pass through each other?
// The scene of three-avbd's fold (scripts/cloth-self-collision.ts at commit 54a0fce), on our page.
//
//   npm run dev                        in one terminal
//   node docs/topics/fold-trial.mjs    in another; a number after it: how many runs of each row
//
// The scene: one square cloth of 21 by 21 particles of 2.5 cm, 1 m a side, standing upright with
// its lowest row 2 cm over the floor, tipped 5 degrees so that it falls one way. No bend links,
// as theirs has none; friction 0.5, no drag. 6 seconds, 360 steps of 1/60 s.
//
// What is read, on the page (watchFold in examples/heap-simulation/main.ts), at every step: the
// closest two particles that no spring joins. Two particles at rest on each other are 2 radii
// apart, center to center; at 1.41 one sits in the dimple between four of the other layer; under
// 1 it is deep inside. The worst of the run is what counts. Theirs is read every 15 steps.
//
// It opens the page in Chrome without a window, through its debugging port, as
// scripts/demo-shots.mjs does, and the page sends its numbers to a small server here.

import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SITE = process.env.SHOTS_URL ?? 'http://localhost:5173/'
const PORT = 9341
const HOOK = 9342
const STEPS = 360
const RUNS = Number(process.argv[2]) || 3
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

// Each row: what it is called, and what the address of the page says.
const ROWS = [
  ['1 m, 1 substep', { substeps: 1 }],
  ['1 m, 1 substep, no speed limit', { substeps: 1, maxspeed: 'off' }],
  ['1 m, 2 substeps', { substeps: 2 }],
  ['1 m, 2 substeps, no speed limit', { substeps: 2, maxspeed: 'off' }],
  ['1 m, 3 substeps: our pages', { substeps: 3 }],
  ['3 m, 1 substep, no speed limit', { substeps: 1, maxspeed: 'off', side: 60 }],
  ['3 m, 3 substeps: our pages', { substeps: 3, side: 60 }],
]

let run = 0 // the page says which run a line is of: a late line of the run before is dropped
let lines = []
const server = createServer((request, answer) => {
  let body = ''
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    answer.writeHead(200, { 'Access-Control-Allow-Origin': '*' })
    answer.end()
    if (Number(new URL(request.url, SITE).searchParams.get('run')) !== run) return
    lines.push(JSON.parse(body))
  })
}).listen(HOOK)

const profile = mkdtempSync(join(tmpdir(), 'force-fold-'))
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--no-first-run',
    `--user-data-dir=${profile}`,
    `--remote-debugging-port=${PORT}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
)

try {
  let page
  for (let tries = 0; tries < 40 && !page; tries++) {
    await sleep(250)
    try {
      const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      page = pages.find((each) => each.type === 'page')
    } catch {}
  }
  if (!page) throw new Error('Chrome did not start')
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((done) => socket.addEventListener('open', done))
  let last = 0
  const answers = new Map()
  const errors = []
  socket.addEventListener('message', (message) => {
    const { id, result, method, params } = JSON.parse(message.data)
    if (id) answers.get(id)?.(result)
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.text)
  })
  const send = (method, params = {}) =>
    new Promise((done) => {
      answers.set(++last, done)
      socket.send(JSON.stringify({ id: last, method, params }))
    })
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', {
    width: 640,
    height: 400,
    deviceScaleFactor: 1,
    mobile: false,
  })

  console.log(`${RUNS} runs of each. In radii: the closest two particles no spring joins.\n`)
  console.log('| Scene | Worst of the run | At the end | Pairs under 1 radius, at most |')
  console.log('| --- | --- | --- | --- |')
  for (const [name, asked] of ROWS) {
    const worst = []
    const end = []
    const under = []
    for (let k = 0; k < RUNS; k++) {
      run++
      lines = []
      errors.length = 0
      const query = new URLSearchParams({
        fold: 5,
        cloths: 1,
        side: 21,
        radius: 0.025,
        links: 8,
        friction: 0.5,
        drag: 0,
        every: 1,
        ...asked,
        report: `http://localhost:${HOOK}/?run=${run}`,
      })
      await send('Page.navigate', { url: `${SITE}cloth-pile/?${query}` })
      const until = Date.now() + 60000
      while (Date.now() < until && !(lines.at(-1)?.step >= STEPS)) await sleep(100)
      if (errors.length) throw new Error(`${name}: ${errors[0]}`)
      if (!(lines.at(-1)?.step >= STEPS)) throw new Error(`${name}: the page stopped answering`)
      if (lines.some((line) => line.bad)) throw new Error(`${name}: positions that are not numbers`)
      // no pair within 2 radii is sent as null: nothing touches
      const far = lines.map((line) => (line.closest ?? 2 * line.radius) / line.radius)
      worst.push(Math.min(...far))
      end.push(far.at(-1))
      under.push(Math.max(...lines.map((line) => line.under)))
    }
    const range = (values) =>
      `${Math.min(...values).toFixed(2)} to ${Math.max(...values).toFixed(2)}`
    console.log(`| ${name} | ${range(worst)} | ${range(end)} | ${Math.max(...under)} |`)
  }
} finally {
  chrome.kill()
  server.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
