// Cloths dropped in a column on a ball and a cube: does the pile tangle?
// The pile of three-avbd (examples/cloth-pile-scene.ts and scripts/cloth-pile.ts at commit
// 54a0fce), on our page.
//
//   npm run dev                        in one terminal
//   node docs/topics/pile-trial.mjs    in another; after it, the counts of cloths and the
//                                      substeps to try: 4,8,16 1,3; and then off, for
//                                      no speed limit
//
// The scene: square cloths of 32 by 32 particles of 1.61 cm of radius, 1 m a side, level, the
// first 0.75 m up and each 7 cm over the last and turned 0.65 radians more. They fall on a ball
// of 30 cm of radius and a cube of 50 cm that never move, on the floor. Theirs are smooth
// solids; ours are shells of held particles that touch, so bumpy, with a dimple between four. No bend links, as theirs has
// none; friction 0.5, no drag. 10 seconds, 600 steps of 1/60 s, read every half second.
//
// What is read, on the page (watchFold in examples/heap-simulation/main.ts), as they read it:
// - the closest two particles of the cloths that no spring joins, over the last two seconds: at
//   least one radius, their line. And the worst of the whole run, which they do not bound.
// - the height of the pile over the cube: in each of 9 by 9 columns, the top cloth's height over
//   the cube as a part of the height of as many layers of touching spheres as there are cloths
//   in that column; the middle column's, at the end, between 0.8 and 1.2. A pile that tangled is
//   lower: its layers are in each other.
// Our layers rest 2 radii apart; theirs 1.38, since their contacts let two things sit 1 cm into
// each other. So the closest pair is given in radii and as a part of the resting distance.

import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SITE = process.env.SHOTS_URL ?? 'http://localhost:5173/'
const PORT = 9344
const HOOK = 9345
const STEPS = 600
const COUNTS = (process.argv[2] ?? '4,8,16,32,64').split(',').map(Number)
const SUBSTEPS = (process.argv[3] ?? '1,2,3').split(',').map(Number)
const NO_LIMIT = process.argv[4] === 'off'
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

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

const profile = mkdtempSync(join(tmpdir(), 'force-pile-'))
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

  console.log(
    '| Cloths | Substeps | Closest pair, last 2 s, radii | Part of resting distance | Pairs under a radius, last 2 s | Worst of the run, radii | Height over the cube | Seconds the run took |',
  )
  console.log('| --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const cloths of COUNTS)
    for (const substeps of SUBSTEPS) {
      run++
      lines = []
      errors.length = 0
      const query = new URLSearchParams({
        drop: 0.07,
        cloths,
        side: 32,
        radius: 0.0161,
        links: 8,
        friction: 0.5,
        drag: 0,
        half: 2,
        substeps,
        every: 30,
        cloth: 'particles',
        ...(NO_LIMIT ? { maxspeed: 'off' } : {}),
        report: `http://localhost:${HOOK}/?run=${run}`,
      })
      const began = Date.now()
      await send('Page.navigate', { url: `${SITE}cloth-pile/?${query}` })
      const until = began + 600000
      while (Date.now() < until && !(lines.at(-1)?.step >= STEPS)) await sleep(100)
      const name = `${cloths} cloths, ${substeps} substeps`
      if (errors.length) throw new Error(`${name}: ${errors[0]}`)
      if (!(lines.at(-1)?.step >= STEPS)) throw new Error(`${name}: the page stopped answering`)
      // positions that are not numbers: the run is lost, and said so
      const lost = Math.max(...lines.map((line) => line.bad))
      if (lost) {
        console.log(`| ${cloths} | ${substeps} | ${lost} particles are not numbers | | | | | |`)
        continue
      }
      // a picture of the end, when SHOT says where: SHOT=/tmp/pile
      if (process.env.SHOT) {
        const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 })
        writeFileSync(`${process.env.SHOT}-${cloths}-${substeps}.jpg`, Buffer.from(data, 'base64'))
      }
      // no pair within 2 radii is sent as null: nothing touches
      const far = lines.map((line) => (line.closest ?? 2 * line.radius) / line.radius)
      const settled = lines.map((line, k) => (line.step >= 480 ? k : -1)).filter((k) => k >= 0)
      const closest = Math.min(...settled.map((k) => far[k]))
      const under = Math.max(...settled.map((k) => lines[k].under))
      console.log(
        `| ${cloths} | ${substeps} | ${closest.toFixed(2)} | ${(closest / 2).toFixed(2)} | ${under} | ${Math.min(...far).toFixed(2)} | ${lines.at(-1).height?.toFixed(2) ?? 'no cloth on it'} | ${((Date.now() - began) / 1000).toFixed(0)} |`,
      )
    }
} finally {
  chrome.kill()
  server.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
