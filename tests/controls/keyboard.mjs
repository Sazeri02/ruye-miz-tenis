// Run after npm run release. Exercise the production entry and observe the real
// WASM command stream. Frame-aligned synthetic ages below test mapping only.
// Use tests/controls/latency.py separately for unscheduled trusted input.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4198 } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/wasm/studio.mjs', route => route.fulfill({ contentType: 'text/javascript', body: `
    import create from './studio.mjs?real'
    export default async function() {
      const engine = await create()
      const step = engine._tt_step
      window.calls = []
      engine._tt_step = (...args) => {
        const ptr = step(...args)
        const offset = ptr / 8
        calls.push({ args, tick: engine.HEAPF64[offset + 2], phase: engine.HEAPF64[offset + 3] })
        return ptr
      }
      return engine
    }` }))
  await page.addInitScript(() => {
    // Register ahead of the app so each issued edge has the next available
    // simulation tick. Forward original commands and leave both clocks alone.
    window.probes = []
    function beforeFrame() {
      requestAnimationFrame(beforeFrame)
      if (!window.runShots || !window.calls?.length) return
      const previous = probes.at(-1)
      const { tick, phase } = calls.at(-1)
      if (phase !== 1 || (previous && tick <= previous.tick)) return
      const panel = document.querySelector('.tt-key-shot')
      const read = () => panel.hidden ? '' : panel.querySelector('span').textContent
      const edge = (type, code, age = 0) => {
        const event = new KeyboardEvent(type, { code, bubbles: true, cancelable: true })
        Object.defineProperty(event, 'timeStamp', { value: performance.now() - age })
        document.body.dispatchEvent(event)
        return event.timeStamp
      }
      const probe = { tick, before: read() }
      switch (probes.length) {
        case 0:
          // A real backlog can outlive a keypress. Neither the old up nor
          // the old direction release may retire a newer preparation.
          if (performance.now() - window.started < 200) return
          probe.down = edge('keydown', 'KeyJ', 140)
          edge('keydown', 'ArrowRight', 130)
          edge('keyup', 'KeyJ', 180)
          edge('keyup', 'ArrowRight', 180)
          probe.progress = Number(panel.querySelector('[role=progressbar]').getAttribute('aria-valuenow'))
          break
        case 1:
          document.body.addEventListener('keyup', e => e.stopPropagation(), { once: true })
          probe.up = edge('keyup', 'KeyJ')
          edge('keyup', 'ArrowRight')
          break
        case 2:
          if (performance.now() - previous.at < 140) return
          edge('keydown', 'KeyK', 120)
          edge('keyup', 'KeyK', 100)
          break
        case 3:
          edge('keydown', 'KeyU')
          edge('keyup', 'KeyU')
          break
        default:
          window.runShots = false
      }
      probes.push({ ...probe, after: read(), at: performance.now() })
    }
    requestAnimationFrame(beforeFrame)
  })
  const url = server.resolvedUrls.local[0]
  await page.goto(url)
  await page.waitForFunction(() => window.calls?.length > 8)
  const cue = page.locator('.tt-key-shot')
  const full = page.locator('.tt-key-shot [aria-valuenow="100"]')
  const ignored = await page.evaluate(async () => {
    const button = document.querySelector('.tt-open')
    button.focus()
    const queued = ['keydown', 'keyup'].map(type =>
      new KeyboardEvent(type, { code: 'Space', bubbles: true, cancelable: true }))
    await new Promise(requestAnimationFrame)
    button.blur()
    return queued.every(event => document.body.dispatchEvent(event))
  })
  assert(ignored, 'a pre-blur key was claimed by gameplay')
  await page.keyboard.down('Space')
  await full.waitFor()
  assert.equal(await cue.locator('span').textContent(), 'Release Space')
  // Attaching a touch surface must neither cancel a keyboard hold nor
  // obscure touch buttons. The near player needs the narrow central gap.
  const client = await page.context().newCDPSession(page)
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await page.locator('.tt-touch').waitFor()
  for (const [width, height] of [[320, 300], [320, 440], [640, 360]]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(() => document.querySelector('.tt-touch').classList.contains('tt-touch-side')
      === (innerWidth <= innerHeight && innerHeight >= 440 && innerHeight <= 740))
    const clear = await cue.evaluate(node => {
      const r = node.getBoundingClientRect()
      const targets = document.querySelectorAll('.tt-board,.tt-open,.tt-touch button,.tt-touch-move')
      return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth &&
        r.bottom <= innerHeight && (innerWidth > 320 || r.right <= 80 || r.left >= 240) &&
        [...targets].every(el => {
          const box = el.getBoundingClientRect()
          return box.bottom <= r.top || box.top >= r.bottom || box.left >= r.right || box.right <= r.left
        })
    })
    assert(clear, 'keyboard cue collision at ' + width + 'x' + height)
  }
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await page.locator('.tt-touch').waitFor({ state: 'detached' })
  await full.waitFor()
  await page.keyboard.press('r')
  await cue.waitFor({ state: 'hidden' })
  await page.keyboard.up('Space')
  assert.equal(await page.evaluate(() => calls.some(c => c.args[7])), false)
  await page.keyboard.down('Space')
  await full.waitFor()
  await page.evaluate(() => {
    window.addEventListener('keyup', () => {
      window.started = performance.now()
      window.runShots = true
    }, { capture: true, once: true })
  })
  await page.keyboard.up('Space')
  await page.waitForFunction(() => probes.length === 5)
  const { probes, shots } = await page.evaluate(() => ({
    probes: window.probes, shots: calls.filter(c => c.args[6] || c.args[7]),
  }))
  console.log(JSON.stringify({ probes, shots }))
  assert.equal(probes[0].after, 'Release J')
  assert(probes[0].progress >= 38, 'cue missed the 140 ms of preparation before dispatch')
  assert.equal(probes[1].before, 'Release J')
  assert.equal(probes[1].after, '')
  assert.equal(probes[3].before, 'Input expired')
  assert.equal(probes[4].before, '')
  assert.equal(shots.length, 3)
  assert.equal(shots[0].args[7], 1)
  assert.equal(shots[1].tick, probes[1].tick + 1)
  assert.equal(shots[1].args[2], 0.88)
  const held = probes[1].up - probes[0].down
  const power = 0.85 * (0.28 + 0.72 * Math.min(1, held / 360))
  assert(Math.abs(shots[1].args[4] - power) < 1e-8)
  assert.equal(shots[1].args[5], 0.26)
  assert.equal(shots[2].tick, probes[3].tick + 1)
  assert.equal(shots[2].args[5], -0.04)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
