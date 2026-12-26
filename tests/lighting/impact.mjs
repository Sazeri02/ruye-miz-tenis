import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4196, hmr: false } })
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
    for (const [width, tier] of [[800, 'low'], [960, 'medium']]) {
      await page.setViewportSize({ width, height: width * 9 / 16 })
      await page.goto(server.resolvedUrls.local[0] + 'tests/lighting/angles.html?render=' + tier + '&venue=' + venue)
      await page.waitForSelector('canvas[data-angles]', { timeout: 60000 })
      for (const offset of [-3, -2, -1, 0, 1, 2, 3]) {
        const report = await page.evaluate(offset => window.inspectLighting('impact:' + offset, false, true), offset)
        const tick = Number(await page.locator('canvas').getAttribute('data-tick'))
        console.log(JSON.stringify({ offset, venue, tier, tick, report }))
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + [venue, tier, offset].join('-') + '.png' })
      }
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
