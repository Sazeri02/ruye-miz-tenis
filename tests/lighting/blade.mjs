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
  for (const [shot, z, lift, angle] of [
    ['touch', 1.19, 0.06, Math.PI / 2], ['tilt', 1.19, 0.1, 0.78],
    ['high', 1.19, 0.28, Math.PI / 2], ['edge', 1.39, 0.06, Math.PI / 2],
  ]) {
    const value = await page.evaluate(args => window.inspectBlade(...args), [z, lift, angle])
    console.log(shot, value)
    readings.push(value)
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + shot + '.png' })
  }
  const [[near], [tilt], [high], [clear]] = readings
  assert(near + 6 < tilt && tilt + 4 < high && high < clear)
  // In the tilted pose the grip overlaps its projected patch. Only
  // compare uncovered table pixels in the two horizontal poses.
  assert(readings[0][2] + 10 < readings[2][2], 'missing grip shadow')
  assert(readings[0][3] + 8 < readings[2][3], 'missing palm shadow')
  const outside = readings.map(pair => pair[1])
  assert(Math.max(...outside) - Math.min(...outside) <= 2)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
