// The mannequin, step 4: ../rest.bin, the shape of the flesh with no weight, for the size it is given.
// The engine looks for it, so this opens Chrome without a window (CHROME says where it is).
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { MeshoptEncoder as encoder } from 'meshoptimizer/encoder'
import { createServer } from 'vite'

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 9335
const size = process.argv[2] ?? 'medium'
const suffix = size === 'medium' ? '' : `-${size}`
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

const folder = mkdtempSync(join(tmpdir(), 'force-rest-'))
const root = fileURLToPath(new URL('../../', import.meta.url))
const server = await createServer({
  root,
  configFile: join(root, 'vite.config.ts'),
  cacheDir: join(folder, 'vite'), // not the one of a dev server that may be running
  server: { port: 5390, hmr: false },
  optimizeDeps: { include: ['three', 'meshoptimizer/decoder'] },
  logLevel: 'error',
})
await server.listen()
const site = server.resolvedUrls.local[0]
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${join(folder, 'chrome')}`,
    '--enable-unsafe-webgpu',
    `${site}favicon.svg`,
  ],
  { stdio: 'ignore' },
)
try {
  let tab
  for (let i = 0; i < 50 && !tab; i++) {
    await sleep(200)
    const tabs = await fetch(`http://127.0.0.1:${PORT}/json`).then(
      (answer) => answer.json(),
      () => [],
    )
    tab = tabs.find(({ type, url }) => type === 'page' && url.startsWith(site))
  }
  if (!tab) throw new Error('Chrome did not open')
  const socket = new WebSocket(tab.webSocketDebuggerUrl)
  await new Promise((done) => {
    socket.onopen = done
  })
  const ask = async (expression) => {
    const { result } = await new Promise((done, fail) => {
      socket.onmessage = ({ data }) => done(JSON.parse(data))
      socket.onclose = () => fail(new Error('Chrome closed'))
      const params = { expression, awaitPromise: true, returnByValue: true }
      socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params }))
    })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception.description)
    return result.result.value
  }
  const open = `location.href.startsWith('${site}') && document.readyState === 'complete'`
  for (let i = 0; !(await ask(open)); i++) {
    if (i === 50) throw new Error('The page did not open')
    await sleep(200)
  }
  const { away, off } = await ask(
    `import('${site}mannequin/model/rest.ts').then((it) => it.find('${size}'))`,
  )
  await encoder.ready
  const numbers = new Uint8Array(Int16Array.from(away).buffer)
  const count = away.length / 4
  const file = gzipSync(
    Buffer.concat([
      new Uint8Array(Uint32Array.of(count).buffer),
      encoder.encodeVertexBufferLevel(numbers, count, 8, 3),
    ]),
    { level: 9 },
  )
  writeFileSync(new URL(`../rest${suffix}.bin`, import.meta.url), file)
  console.log(
    `rest${suffix}.bin`,
    file.length,
    'bytes, off by mm',
    off.map((v) => +(v * 1e3).toFixed(2)),
  )
} finally {
  const closed = new Promise((done) => chrome.once('exit', done))
  chrome.kill()
  await closed
  await server.close()
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
}
