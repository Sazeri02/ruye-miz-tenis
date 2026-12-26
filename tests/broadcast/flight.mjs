// After npm run release in a checkout with architecture and the native engine.
// CHROME selects Chromium. CAPTURE optionally names an output path prefix.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1' } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const views = process.env.VIEW ? [process.env.VIEW] : ['broadcast', 'court', 'player']
  for (const view of views) {
    const viewport = view === 'broadcast'
      ? (process.env.SMALL ? { width: 568, height: 320 } : { width: 800, height: 450 })
      : { width: 390, height: 844 }
    const page = await browser.newPage({ viewport })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0 })
    await page.goto(server.resolvedUrls.local[0] + '?camera=' + view)
    await page.waitForSelector('canvas', { state: 'attached' })
    await page.evaluate(async () => {
      const { mountFlight } = await import('/tests/broadcast/fixture.js')
      window.advanceFlight = await mountFlight(document.querySelector('#app'))
    })
    let last
    for (const tick of [513, 684, 685, 750, 925]) {
      const frame = await page.evaluate(tick => window.advanceFlight(tick), tick)
      console.log(view, frame.tick, frame.phase, frame.shot, frame.peak, frame.misses, frame.blocked, frame.clearance, frame.ball)
      if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + view + tick + '.png' })
      assert.equal(frame.tick, tick)
      if ((tick === 685 || tick === 925) && view !== 'broadcast') assert(frame.clearance > 12, 'Point title hides the receiver')
      const master = view === 'broadcast' ? 'sideline' : view === 'court' ? 'wide' : 'player'
      assert.equal(frame.shot, tick === 750 && view !== 'player' ? 'reaction' : master)
      assert.equal(frame.phase, tick < 685 ? 'rally' : tick < 925 ? 'point' : 'ready')
      last = frame
    }
    assert(last.peak > 2)
    assert.equal(last.calls, 1)
    assert.equal(last.misses, 0)
    assert.equal(last.blocked, 0)
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
