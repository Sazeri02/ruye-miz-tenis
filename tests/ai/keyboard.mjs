// Requires the integrated app with controls and all five engine features.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const host = await preview({ preview: { host: '127.0.0.1', port: 4217 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  // Observe the public input and event packet without supplying any
  // substitute simulation state or overriding the browser clock.
  await page.route('**/wasm/studio.mjs', route => route.fulfill({
    contentType: 'text/javascript',
    body: `import init from './studio.mjs?real'
      export default async function(...args) {
        const game = await init(...args)
        const trace = window.serviceTrace = { features: game._tt_engine_features(), events: [] }
        const next = game._tt_step
        game._tt_step = (...command) => {
          const pointer = next(...command)
          const heap = game.HEAPF64
          const start = pointer / 8
          if (command[7]) trace.serve = command
          for (let j=0; j<heap[start+38]; ++j) {
            const at = start+39+j*7
            trace.events.push([heap[at],heap[at+1],heap[at+2]])
          }
          return pointer
        }
        return game
      }`
  }))
  for (const [direction, spin, hold] of [
    ['ArrowDown', '', 0], ['ArrowDown', 'KeyE', 0], ['ArrowUp', 'KeyQ', 400]
  ]) {
    await page.goto(host.resolvedUrls.local[0])
    await page.waitForFunction(() => Number(document.querySelector('canvas')?.dataset.tick) >= 64)
    await page.keyboard.down(direction)
    if (spin) await page.keyboard.down(spin)
    await page.keyboard.press('Space', { delay: hold })
    if (spin) await page.keyboard.up(spin)
    await page.keyboard.up(direction)
    await page.waitForFunction(() => window.serviceTrace.events.some(e => e[1] === 5))
    const { features, serve, events } = await page.evaluate(() => window.serviceTrace)
    assert.equal(features & 31, 31)
    assert.deepEqual(errors, [])
    assert.equal(serve[3], direction === 'ArrowDown' ? .88 : -.88)
    assert.equal(serve[5], spin === 'KeyQ' ? -1 : spin === 'KeyE' ? 1 : 0)
    const hit = events.find(([_,kind,side]) => kind === 0 && side === 1)
    const landed = events.find(([tick,kind,side]) => tick > hit?.[0] && kind === 1 && side === 0)
    console.log({ direction, spin, power: serve[4], hit: hit?.[0], landing: landed?.[0] })
    assert.ok(hit && landed, JSON.stringify(events))
  }
} finally {
  await browser?.close()
  await host.close()
}
