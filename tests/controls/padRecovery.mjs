// Run after npm run release. Drive the actual exhibition through navigator;
// the observer forwards every command unchanged and reads native snapshots.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4286 } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 800, height: 450 }, reducedMotion: 'no-preference' })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    window.calls = []
    window.hits = []
    window.pulses = []
    window.device = index => ({
      id: 'virtual', index, mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: [],
      vibrationActuator: {
        async playEffect(type, params) {
          pulses.push({ index, type, params, tick: calls.at(-1).tick })
          return 'complete'
        },
      },
    })
    window.pads = [device(0), device(1)]
    Object.defineProperty(navigator, 'getGamepads', { value() {
      if (window.blocked) throw new DOMException('Gamepads unavailable', 'SecurityError')
      return pads
    } })
  })
  await page.route('**/wasm/studio.mjs', route => route.fulfill({
    contentType: 'text/javascript',
    body: `import create from './studio.mjs?real'
      export default async function() {
        const engine = await create()
        const step = engine._tt_step
        engine._tt_step = (...args) => {
          const ptr = step(...args)
          const heap = engine.HEAPF64, i = ptr / 8, tick = heap[i + 2]
          calls.push({ tick, args, x: heap[i + 18], z: heap[i + 20] })
          for (let n = 0; n < heap[i + 38]; n++) {
            const e = i + 39 + n * 7
            if (heap[e + 1] === 0) hits.push({ tick, side: heap[e + 2], speed: heap[e + 6] })
          }
          return ptr
        }
        return engine
      }`,
  }))
  async function open(query = '') {
    await page.goto(server.resolvedUrls.local[0] + query)
    await page.waitForFunction(() => calls.length > 8 && +document.querySelector('canvas[data-tick]')?.dataset.presented > 0)
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight &&
      document.documentElement.scrollWidth <= innerWidth), 'controller status must not expand the viewport')
  }
  async function sample(change, count = 1, capture) {
    const start = await page.evaluate(change)
    await page.waitForFunction(n => calls.length >= n, start + count)
    if (capture && process.env.CAPTURE) {
      await page.waitForFunction(n => +document.querySelector('canvas[data-tick]').dataset.presented >= n, start + count)
      await page.screenshot({ path: process.env.CAPTURE + capture + '.png' })
    }
    return page.evaluate(([s, n]) => calls.slice(s, s + n), [start, count])
  }
  const notice = page.getByRole('status', { name: 'Controller' })
  await open()
  assert.equal(await notice.textContent(), 'Controller ready.')
  const diagonal = await sample(() => {
    pads[1].axes = [.3, -.3, 0, 0]
    return calls.length
  }, 64, 'diagonal')
  const last = diagonal.at(-1)
  console.log('Diagonal after 64 ticks', last)
  assert.ok(last.x > 0 && last.z < 1.92 && last.args[0] === -last.args[1])
  await sample(() => { pads[1].axes = []; return calls.length }, 48)
  const [held] = await sample(() => { pads[0].buttons[5] = { pressed: true }; return calls.length })
  assert.ok(held.args[4] > 0)
  const replacement = await sample(() => {
    const event = new Event('gamepaddisconnected')
    Object.defineProperty(event, 'gamepad', { value: { ...pads[0], connected: false } })
    window.dispatchEvent(event)
    pads[0] = device(0)
    pads[0].axes = [1, 0, 1, 0]
    pads[0].buttons[5] = pads[0].buttons[12] = { pressed: true }
    pads[0].buttons[7] = { value: .65 }
    return calls.length
  }, 96, 'replacement')
  console.log('Replacement after 96 ticks', replacement.at(-1))
  assert.ok(replacement.every(frame => frame.args.every(v => v === 0)))
  assert.match(await notice.textContent(), /Release held/)
  await sample(() => { pads[0] = device(0); return calls.length })
  assert.equal(await notice.textContent(), 'Controller ready.')
  await sample(() => { pads[0].buttons[5] = { pressed: true }; return calls.length })
  await sample(() => { window.blocked = true; return calls.length })
  assert.equal(await notice.textContent(), 'Controller unavailable.')
  const [recovered] = await sample(() => {
    window.blocked = false
    pads[0].axes[0] = 1
    return calls.length
  })
  assert.ok(recovered.args.every(v => v === 0))

  async function serve(index, feedback) {
    await sample(() => { window.pads = [device(0), device(1)]; return calls.length })
    await page.evaluate(i => {
      pads[i].axes = [0, 0, -1, -1]
      pads[i].buttons[5] = { pressed: true }
      pads[i].buttons[6] = { value: .55 }
    }, index)
    await page.waitForFunction(() => calls.at(-1).args[4] > 0)
    await page.evaluate(i => { pads[i] = device(i) }, index)
    await page.waitForFunction(() => hits.some(hit => hit.side === 0))
    const result = await page.evaluate(() => ({ serves: calls.filter(c => c.args[7]), hits, pulses }))
    console.log('Service', JSON.stringify(result))
    assert.equal(result.serves.length, 1)
    const { args } = result.serves[0]
    assert.deepEqual(args.slice(2, 4), [-.88, -.88])
    assert.ok(Math.abs(args[5] + .5 / .95) < 1e-10)
    assert.equal(result.pulses.length, Number(feedback))
    if (feedback) {
      const [pulse] = result.pulses
      assert.equal(pulse.index, index)
      assert.equal(pulse.type, 'dual-rumble')
      assert.equal(pulse.tick, result.hits.find(hit => hit.side === 0).tick)
    }
  }
  await serve(1, true)
  await open('?controlHaptics=off')
  await serve(0, false)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open()
  await serve(0, false)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
