// After npm run release in a checkout with architecture and the native engine.
// CHROME selects Chromium. CAPTURE optionally names an output path prefix.
// VIEW=broadcast with ROUTINE=1 checks the low score-side miss.
// TABLET=1, SMALL=1 and LARGE=1 exercise other viewport and score layouts.
// ROUTINE=1 VIEW=court WIDTH=630 checks the short miss beneath a portrait title.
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
    const viewport = view !== 'broadcast' ? { width: Number(process.env.WIDTH || 390), height: 844 }
      : process.env.SMALL ? { width: 568, height: 320 }
      : process.env.TABLET ? { width: 640, height: 540 } : { width: 800, height: 450 }
    const page = await browser.newPage({ viewport })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(large => {
      if (large) localStorage.setItem('ruye.ui.v1', JSON.stringify({ large: true }))
      window.requestAnimationFrame = () => 0
    }, !!process.env.LARGE)
    await page.goto(server.resolvedUrls.local[0] + '?camera=' + view)
    await page.waitForSelector('canvas', { state: 'attached' })
    const mode = process.env.ROUTINE ? 'routine' : process.env.WIDE ? 'wide' : 'high'
    const { apex, point, ready } = await page.evaluate(async mode => {
      const { mountFlight } = await import('/tests/broadcast/fixture.js')
      const { times, advance } = await mountFlight(document.querySelector('#app'), mode)
      window.advanceFlight = advance
      return times
    }, mode)
    const cut = point + 48
    let last
    for (const tick of [apex, point - 1, point, cut - 1, cut, point + 65, ready - 1, ready]) {
      const frame = await page.evaluate(tick => window.advanceFlight(tick), tick)
      console.log(view, frame.tick, frame.phase, frame.shot, frame.peak, frame.misses, frame.blocked, frame.clearance, frame.ball)
      if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + view + tick + '.png' })
      assert.equal(frame.tick, tick)
      if (tick === point) {
        console.log('Vertical shift at point', frame.netY - last.netY)
        assert(Math.abs(frame.netY - last.netY) < 3, 'Vertical crop snapped at the decision')
      }
      if ((tick === point || tick === ready) && view !== 'broadcast') assert(frame.clearance > 12, 'Point title hides the receiver')
      if (tick === point || tick === cut - 1) {
        const [x, y] = frame.ball
        assert(Math.abs(x) < 0.901 && Math.abs(y) < 0.881, 'Landing left the action-safe area before the cut')
      }
      const master = view === 'broadcast' ? 'sideline' : view === 'court' ? 'wide' : 'player'
      assert.equal(frame.shot, tick >= cut && tick < ready && view !== 'player' ? 'reaction' : master)
      assert.equal(frame.phase, tick < point ? 'rally' : tick < ready ? 'point' : 'ready')
      last = frame
    }
    assert(last.peak > (mode === 'high' ? 2 : mode === 'wide' ? 1.3 : 1.2))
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
