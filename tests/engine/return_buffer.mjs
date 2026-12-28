// Run after npm run release. Use the production tap controls and match host.
// Only the display timestamps and keyboard events are synthetic.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4191 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))

  // Copy the public packet before the next step. Seek in reverse afterwards
  // so the replay must load the keyframe at 390 with the retry pending.
  await page.route('**/wasm/studio.mjs', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      import init from './studio.mjs?observed'
      export default async function (...args) {
        const game = await init(...args)
        if (typeof window === 'undefined') return game
        const step = game._tt_step, frames = [], edges = [], events = []
        function packet(ptr) {
          const p = game.HEAPF64, i = ptr / 8
          return p.slice(i, i + 39 + 7 * p[i + 38])
        }
        game._tt_step = (...args) => {
          const ptr = step(...args), data = packet(ptr)
          if (args[6] || args[7]) edges.push(data[2])
          for (let j = 39; j < data.length; j += 7) events.push([...data.slice(j, j + 3)])
          frames.push(data)
          return ptr
        }
        window.reviewFrames = () => {
          for (let t = frames.length; t > 0; --t) {
            const ptr = game._tt_engine_replay(t, 1)
            if (!ptr) throw Error('Missing replay tick ' + t)
            const replay = packet(ptr), live = frames[t - 1]
            if (live.length !== replay.length || !live.every((n, i) => Object.is(n, replay[i])))
              throw Error('Replay mismatch at tick ' + t)
          }
          return { edges, events, compared: frames.length }
        }
        return game
      }`
  }))

  // Stop exactly before each input. The retry is polled as tick 390, the
  // last step of one frame. Tick 394 is the first free pose in the next.
  await page.addInitScript(() => {
    const schedule = window.requestAnimationFrame.bind(window)
    const queue = new Map()
    let id = 0
    window.requestAnimationFrame = cb => { queue.set(++id, cb); return id }
    window.cancelAnimationFrame = id => queue.delete(id)
    function render() {
      const tick = Number(document.querySelector('canvas[data-tick]')?.dataset.tick)
      const code = tick === 28 ? 'Space' : tick === 360 || tick === 389 ? 'KeyJ' : null
      if (code) for (const type of ['keydown', 'keyup']) {
        window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }))
      }
      const stop = [28, 360, 389, 390, 510].find(t => t > tick)
      const target = stop ? Math.min(stop, tick + 16) : 0
      const batch = [...queue.values()]
      queue.clear()
      for (const cb of batch) cb(Math.ceil(target * 1e6 / 240) / 1000)
      if (target < 510) schedule(render)
    }
    schedule(render)
  })
  await page.goto(server.resolvedUrls.local[0] + '?controlMode=tap')
  await page.waitForFunction(() => document.querySelector('canvas[data-tick="510"]'),
    null, { polling: 100, timeout: 45000 })
  const result = await page.evaluate(() => window.reviewFrames())
  console.log(result)
  assert.deepEqual(errors, [])
  assert.deepEqual(result.edges, [29, 361, 390])
  assert.equal(result.compared, 510)
  assert.deepEqual(result.events.filter(([tick]) => tick > 390).map(e => e.slice(1)),
    [[1, 0], [0, 0], [1, 1]])
} finally {
  await browser?.close()
  await server.close()
}
