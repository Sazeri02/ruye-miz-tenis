import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4198, hmr: false } })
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
    const reference = new Map()
    // Pair tiers at a fixed pixel grid. The far trim occupies only a
    // handful of interior pixels in the follow shot. Changing resolution
    // changes that population as well as the lighting.
    for (const width of [800, 960]) for (const tier of ['low', 'medium']) {
      await page.setViewportSize({ width, height: width * 9 / 16 })
      await page.goto(server.resolvedUrls.local[0] + 'tests/lighting/angles.html?render=' + tier + '&venue=' + venue)
      await page.waitForSelector('canvas[data-angles]', { timeout: 60000 })
      let wideTick
      for (const view of ['approach', 'serve', 'wide', 'contact', 'follow']) {
        const report = await page.evaluate(view => window.inspectLighting(view, false, true), view)
        const tick = Number(await page.locator('canvas').getAttribute('data-tick'))
        const draws = Number(await page.locator('canvas').getAttribute('data-lens-draws'))
        console.log(JSON.stringify({ view, venue, width, tier, tick, report, draws }))
        if (view === 'wide') wideTick = tick
        if (view === 'contact') assert.equal(tick, wideTick, 'two views of the same impact')
        const visible = report.filter(region => region.n >= 100)
        assert.ok(visible.some(region => region.name.startsWith('skin')), 'athlete in frame')
        for (const { name, y, p99, clipped, n } of visible) {
          const label = [venue, width, view, name].join('/')
          assert.ok(clipped / n < 0.01 && p99 < 215, label + ' highlights')
          if (tier === 'low') reference.set(label, { y, p99 })
          else {
            const low = reference.get(label)
            assert.ok(low, label + ' missing at low quality')
            assert.ok(Math.abs(low.y[0] - y[0]) <= 8, label + ' shadow drift')
            assert.ok(Math.abs(low.y[1] - y[1]) <= 4, label + ' midtone drift')
            assert.ok(Math.abs(low.p99 - p99) <= (name.startsWith('skin') ? 6 : 14), label + ' highlight drift')
          }
        }
        assert.equal(draws, 0, 'overhead lenses outside the camera should be culled')
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + [venue, width, tier, view].join('-') + '.png' })
      }
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
