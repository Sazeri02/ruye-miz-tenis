import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4199, hmr: false } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  const venues = process.argv.slice(2)
  for (const venue of venues.length ? venues : ['blue', 'graphite']) {
    const readings = []
    await page.setViewportSize({ width: 800, height: 450 })
    await page.goto(server.resolvedUrls.local[0] + 'tests/lighting/angles.html?render=medium&venue=' + venue)
    await page.waitForSelector('canvas[data-angles]', { timeout: 60000 })
    for (const view of ['approach', 'serve']) await page.evaluate(view => window.inspectLighting(view, false, true), view)
    for (const view of ['mapped', 'fallback', 'restored']) {
      const contrast = await page.evaluate(value => window.shadowMode(value), view !== 'fallback')
      console.log(venue, view, contrast)
      readings.push(contrast)
      if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + venue + view + '.png' })
    }
    const [mapped, fallback, restored] = readings
    assert.deepEqual(restored, mapped)
    for (let i = 0; i < 2; i++) {
      assert.ok(mapped[i] > 5 && mapped[i] < 18)
      assert.ok(Math.abs(fallback[i] - mapped[i]) < 1.4, 'excessive shadow change')
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
