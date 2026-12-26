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
    const losses = []
    for (const [width, tier] of [[800, 'low'], [960, 'medium'], [800, 'high']]) {
      await page.setViewportSize({ width, height: width * 9 / 16 })
      await page.goto(server.resolvedUrls.local[0] + 'tests/lighting/angles.html?render=' + tier + '&venue=' + venue)
      await page.waitForSelector('canvas[data-angles]', { timeout: 60000 })
      const peaks = []
      let previous
      for (const offset of tier === 'high' ? [0] : [-3, -2, -1, 0, 1, 2, 3]) {
        const regions = await page.evaluate(offset => window.inspectLighting('impact:' + offset, false, true), offset)
        const tick = Number(await page.locator('canvas').getAttribute('data-tick'))
        if (previous !== undefined) assert.equal(tick, previous + 1)
        previous = tick
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + [venue, tier, offset].join('-') + '.png' })
        const result = await page.evaluate(() => window.measureImpact())
        console.log(JSON.stringify({ offset, venue, tier, tick, ...result }))
        assert.equal(result.brightened, 0)
        peaks.push(result.peak)
        if (!offset) {
          // Guard the ID pass against the oversized shadow proxy.
          assert.ok(regions.some(r => r.name.startsWith('jersey') && r.n > 1000))
          assert.ok(result.count > 150 && result.peak > 6 && result.peak < 36, 'contact visibility')
          losses.push(result.loss)
        }
      }
      if (tier !== 'high') {
        assert.ok(peaks[0] < 4 && peaks[6] < 4)
        assert.ok(Math.max(...peaks) === peaks[3], 'strongest at impact')
      }
    }
    assert.ok(Math.max(...losses) < 1.3 * Math.min(...losses), 'quality drift')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
