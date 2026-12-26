// Requires the integrated app, keyboard controls, and the compiled match adapters.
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
  page.on('pageerror', error => errors.push(error.message))
  // Observe the public packet immediately after the real bridge runs. Keep
  // the original module, inputs, pointer, wasmBinary and timing untouched.
  await page.route('**/wasm/studio.mjs', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      import init from './studio.mjs?observed'
      export default async function(...args) {
        const game = await init(...args)
        window.events = []
        window.features = game._tt_engine_features()
        const step = game._tt_step
        game._tt_step = (...input) => {
          const ptr = step(...input)
          const i = ptr / 8, p = game.HEAPF64
          for (let j = 0; j < p[i+38]; ++j) {
            const e = i + 39 + 7*j
            window.events.push([p[e],p[e+1],p[e+2]])
          }
          return ptr
        }
        return game
      }`
  }))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('canvas[data-tick]', { timeout: 15000 })
  assert.ok(await page.evaluate(() => window.features & 16))
  await page.waitForFunction(() => Number(document.querySelector('canvas').dataset.tick) >= 64)
  await page.keyboard.press('Space')
  await page.waitForFunction(() => window.events.some(e => e[1] === 5), undefined,
    { timeout: 30000 }).catch(async error => {
      console.error(await page.evaluate(() => ({
        tick: document.querySelector('canvas')?.dataset.tick,
        events: window.events, focused: document.hasFocus()
      })), errors)
      throw error
    })
  const events = await page.evaluate(() => window.events)
  assert.deepEqual(errors, [])
  assert.deepEqual(events.slice(0, 2).map(e => e.slice(1)), [[4, 0], [0, 0]])
  assert.equal(events.filter(e => e[1] === 4).length, 1)
  console.log('Space to point [tick, kind, side]', events)
} finally {
  await browser?.close()
  await server.close()
}
