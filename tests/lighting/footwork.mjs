import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4187, hmr: false } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  const errors = []
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  const venue = process.argv[2] ?? 'blue'
  await page.goto(server.resolvedUrls.local[0] + 'tests/lighting/angles.html?render=low&venue=' + venue)
  await page.waitForSelector('canvas[data-angles]', { timeout: 60000 })
  const readings = []
  for (const [shot, pitch, lift] of [
    ['flat', 0, 0], ['toe', 0.48, 0], ['heel', -0.48, 0], ['lift', 0, 0.11],
  ]) {
    const values = await page.evaluate(([a, b]) => window.inspectShoe(a, b), [pitch, lift])
    console.log(shot, values)
    readings.push(values)
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + shot + '.png' })
  }
  const [flat, toe, heel, lift] = readings
  // Subtract the lifted pose at each landmark to cancel floor gradients.
  const attenuation = flat.map((value, i) => lift[i] - value)
  assert(Math.abs(attenuation[0] - attenuation[1]) < 4, 'asymmetric planted shadow')
  assert((lift[1] - toe[1]) - (lift[0] - toe[0]) > 8, 'missing toe contact')
  assert((lift[0] - heel[0]) - (lift[1] - heel[1]) > 8, 'missing heel contact')
  assert(lift.every((value, i) => value > flat[i] + 5), 'lingering contact on lift')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
