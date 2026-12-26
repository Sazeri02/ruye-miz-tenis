// Requires the integrated app, keyboard controls, and the compiled match adapters.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

// An optional short serve exercises the real controls, launch and CPU
// reception. Run each spin in a fresh page to keep the starting ends fixed.
const trim = process.argv.includes('--short-cut') ? -1 : process.argv.includes('--short-top') ? 1 : 0
const pad = process.argv.includes('--pad-cut') ? -.5 : process.argv.includes('--pad-top') ? .5 : 0
const key = trim < 0 ? 'KeyQ' : 'KeyE'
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
          if (input[7]) window.serveInput = input
          const ptr = step(...input)
          const i = ptr / 8, p = game.HEAPF64
          for (let j = 0; j < p[i+38]; ++j) {
            const e = i + 39 + 7*j
            window.events.push([p[e],p[e+1],p[e+2]])
            if (p[e+1] === 0 && p[e+2] === 0) window.launchSpin ??= p[i+15]
            if (p[e+1] === 1 && p[e+2] === 1) window.bounceDepth ??= -p[e+5]
          }
          return ptr
        }
        return game
      }`
  }))
  if (pad) {
    // Emulate the browser API only. The app polls its ordinary standard
    // gamepad mapper, charge clock, action queue and simulation bridge.
    await page.addInitScript(() => {
      window.buttons = Array.from({length: 17}, () => ({pressed: false, value: 0}))
      const controller = { id: 'standard', index: 0, mapping: 'standard', connected: true,
        buttons: window.buttons, axes: [0,0,0,0] }
      Object.defineProperty(navigator, 'getGamepads', { value: () => [controller] })
    })
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('canvas[data-tick]', { timeout: 15000 })
  assert.ok(await page.evaluate(() => window.features & 16))
  await page.waitForFunction(() => Number(document.querySelector('canvas').dataset.tick) >= 64)
  if (trim) {
    await page.keyboard.down('ArrowDown')
    await page.keyboard.down(key)
  }
  if (pad) {
    const tick = await page.evaluate(pressure => {
      window.buttons[pressure < 0 ? 6 : 7].value = Math.abs(pressure)
      window.buttons[5].pressed = true
      return Number(document.querySelector('canvas').dataset.tick)
    }, pad)
    await page.waitForFunction(t => Number(document.querySelector('canvas').dataset.tick) > t, tick)
    await page.evaluate(() => { window.buttons[5].pressed = false })
  } else if (trim) {
    // Queue both real key edges before waiting on the software renderer.
    // A frame between the two calls can turn a tap into a charged serve.
    await Promise.all([page.keyboard.down('Space'), page.keyboard.up('Space')])
  } else await page.keyboard.press('Space')
  if (trim) {
    await page.keyboard.up(key)
    await page.keyboard.up('ArrowDown')
  }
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
  if (trim || pad) {
    const shot = await page.evaluate(() => ({
      input: window.serveInput, spin: window.launchSpin, depth: window.bounceDepth
    }))
    console.log(pad ? 'Half trigger' : 'Short service', shot)
    assert.ok(shot.spin*(pad || trim) < 0)
    if (pad) {
      assert.ok(shot.input[5]*pad > 0 && Math.abs(shot.input[5]) < 1)
      assert.ok(shot.depth > 0 && shot.depth <= 1.37)
    } else {
      assert.equal(shot.input[5], trim)
      assert.ok(shot.input[3] > 0)
      assert.ok(shot.depth > 0 && shot.depth < .65)
      const hit = events.findIndex(e => e[1] === 0 && e[2] === 1)
      assert.ok(hit > 0, 'CPU did not reach the serve')
      assert.deepEqual(events[hit+1].slice(1), [1,0], 'first return surface must be the near table')
    }
  }
  console.log('Serve to point [tick, kind, side]', events)
} finally {
  await browser?.close()
  await server.close()
}
