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
    for (const [width, tier] of [[800, 'low'], [960, 'medium']]) {
      await page.setViewportSize({ width, height: width * 9 / 16 })
      await page.goto(server.resolvedUrls.local[0] + 'tests/lighting/angles.html?render=' + tier + '&venue=' + venue)
      await page.waitForSelector('canvas[data-angles]', { timeout: 60000 })
      for (const view of ['sideline', 'near', 'far', 'end']) {
        const report = await page.evaluate(view => window.inspectLighting(view, true), view)
        const draws = Number(await page.locator('canvas').getAttribute('data-lens-draws'))
        console.log(JSON.stringify({ view, venue, tier, report, draws }))
        assert.equal(draws, 0, 'overhead lenses outside the camera should be culled')
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + [venue, tier, view].join('-') + '.png' })
        const [crowd, arms, ...players] = report
        if (venue === 'blue' && (view === 'near' || view === 'far')) {
          assert(arms.n > 1000 && arms.y[1] >= 17, 'sleeves and arms in shadow')
        }
        assert(crowd.n > 100)
        const warm = venue === 'graphite'
        assert(crowd.y[0] >= (warm ? 32 : 10), 'lost detail in dark rows')
        assert(crowd.y[1] >= (warm ? 55 : 26), 'underexposed gallery')
        assert(crowd.y[1] <= (warm ? 80 : 50), 'gallery too bright')
        for (const region of players) {
          if (region.name.startsWith('skin') && region.n > 100) {
            assert(region.y[1] >= crowd.y[1] + 24, 'lost separation from the audience')
          }
        }
      }
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
