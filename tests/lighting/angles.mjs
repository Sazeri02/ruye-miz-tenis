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
  const tiers = process.argv.length > 3 ? process.argv.slice(3) : ['medium', 'low']
  const start = server.resolvedUrls.local[0]
  const reference = new Map()
  for (const tier of tiers) {
    assert(['low', 'medium', 'high'].includes(tier))
    await page.goto(start + 'tests/lighting/angles.html?render=' + tier + '&venue=' + venue)
    await page.waitForSelector('canvas[data-angles]', { timeout: 60000 })
    const medians = new Map()
    for (const view of ['sideline', 'near', 'far', 'approach', 'follow', 'player']) {
      const report = await page.evaluate(view => window.inspectLighting(view), view)
      if (view === 'sideline') {
        const contrast = await page.evaluate(() => window.shadowContrast())
        console.log('ground contrast', contrast)
        assert(contrast.every(delta => delta >= 5 && delta <= 18))
      }
      console.log(JSON.stringify({ view, venue, tier, report }))
      if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + (tiers.length > 1 ? tier + '-' : '') + view + '.png' })
      for (const { name, n, y, clipped } of report) {
        if (view === 'near' && name.endsWith('1') || view === 'far' && name.endsWith('0')) continue
        const skin = name.startsWith('skin')
        const tag = view + '/' + name
        assert(n > 100, tag + ' missing surface')
        assert(clipped < n * 0.02, tag + ' clipping')
        assert(y[0] >= (skin ? 50 : 12) && y[2] < 230, tag + ' exposure')
        assert(y[2] - y[0] >= 15, tag + ' lost contrast')
        if (!reference.has(tag)) reference.set(tag, y[1])
        assert(Math.abs(y[1] - reference.get(tag)) <= (skin ? 10 : 7),
          tag + ' median changed between tiers ' + reference.get(tag) + ' vs ' + y[1])
        if (!medians.has(name)) medians.set(name, [])
        medians.get(name).push(y[1])
      }
    }
    for (const [name, values] of medians) {
      // Visible surfaces change between cuts. These bounds allow the player
      // camera to see the shaded back of the server instead of the face.
      assert(Math.max(...values) - Math.min(...values) <= (name.startsWith('skin') ? 26 : 14),
        name + ' exposure across cuts ' + values)
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
