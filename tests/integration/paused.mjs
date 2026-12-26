import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'

const server = await preview({ preview: { host: '127.0.0.1', port: 4299 } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  page.setDefaultTimeout(60000)
  await page.addInitScript(() => {
    window.draws = 0
    const pad = { id: 'test', index: 0, connected: true, mapping: 'standard',
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
    window.press = async index => {
      pad.buttons[index] = { value: 1, pressed: true }
      await window.next()
      pad.buttons[index] = { value: 0, pressed: false }
      await window.next()
    }
    const raf = window.requestAnimationFrame.bind(window)
    window.next = () => new Promise(raf)
    window.samples = []
    window.requestAnimationFrame = run => raf(time => {
      const start = performance.now()
      run(time)
      window.samples.push(performance.now() - start)
    })
    const api = WebGL2RenderingContext.prototype
    const fence = api.fenceSync
    api.fenceSync = function (...args) {
      window.draws++
      return fence.call(this, ...args)
    }
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => Number(document.querySelector('canvas')?.dataset.presented) > 0)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Match paused' }).waitFor()
  await page.waitForFunction(() => {
    const data = document.querySelector('canvas').dataset
    return data.presented === data.tick && data.paused === 'true'
  })
  const baseline = await page.evaluate(async () => {
    const tick = document.querySelector('canvas').dataset.tick
    const start = window.draws
    window.samples.length = 0
    for (let i = 0; i < 64; ++i) await window.next()
    const durations = window.samples.sort((a, b) => a - b)
    return { tick, start, extra: window.draws - start, callbacks: durations.length,
      median: durations[Math.floor(durations.length / 2)], p90: durations[Math.floor(durations.length * .9)] }
  })
  console.log(baseline)
  assert.ok(baseline.extra <= 1)
  assert.equal(await page.locator('canvas').getAttribute('data-tick'), baseline.tick)
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'pause.png' })
  const before = await page.locator('canvas').evaluate(canvas => {
    const count = window.draws
    canvas.dispatchEvent(new Event('studio:request-frame'))
    canvas.dispatchEvent(new Event('studio:request-frame'))
    if (window.draws !== count) throw Error('Direct draw from a DOM event')
    return count
  })
  await page.waitForFunction(count => window.draws > count, before)
  const after = await page.evaluate(async () => {
    for (let i = 0; i < 8; ++i) await window.next()
    return { tick: document.querySelector('canvas').dataset.tick, count: window.draws }
  })
  console.log({ requests: 2, draws: after.count - before, tick: after.tick })
  assert.deepEqual(after, { tick: baseline.tick, count: before + 1 })
  // A browser toolbar can resize the dynamic viewport without changing
  // window.innerWidth or dispatching a window resize. Exercise CSS only.
  const resized = await page.locator('canvas').evaluate(async canvas => {
    const measure = () => [canvas.clientWidth, canvas.clientHeight, canvas.width, canvas.height]
    const before = measure()
    const initial = window.draws
    canvas.style.height = '300px'
    for (let i = 0; i < 16; ++i) await window.next()
    const after = measure()
    canvas.style.height = '100dvh'
    return { before, after, frames: window.draws - initial, tick: canvas.dataset.tick }
  })
  console.log(resized)
  assert.equal(resized.tick, baseline.tick)
  assert.equal(resized.frames, 1)
  const [width, height, w, h] = resized.after
  assert.ok(Math.abs(w * height - h * width) <= Math.max(width, height))
  await page.waitForFunction(() => {
    const c = document.querySelector('canvas')
    return Math.abs(c.width * 360 - c.height * 640) <= 640
  })
  await page.evaluate(() => window.press(15))
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'How to play')
  await page.evaluate(() => window.press(14))
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Resume')
  await page.evaluate(() => window.press(0))
  await page.waitForFunction(tick => Number(document.querySelector('canvas').dataset.presented) > Number(tick), baseline.tick)
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'resume.png' })
} finally {
  await browser?.close()
  await server.close()
}
