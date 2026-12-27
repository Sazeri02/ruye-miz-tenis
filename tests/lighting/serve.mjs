// Run after npm run release. Capture the real exhibition at an identical
// simulation tick on both courts, without changing the camera or the engine.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4389 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  for (const venue of ['blue', 'graphite']) {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
    const errors = []
    const downloads = []
    page.on('response', response => {
      if (response.url().endsWith('.wasm')) downloads.push(response.status())
    })
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
    await page.addInitScript(() => {
      const pending = new Map()
      let id = 0
      window.requestAnimationFrame = cb => { pending.set(++id, cb); return id }
      window.cancelAnimationFrame = key => pending.delete(key)
      window.advanceDisplay = frame => {
        const batch = [...pending.values()]
        pending.clear()
        // Each 67 ms interval advances the host by 16 simulation ticks.
        for (const callback of batch) callback(1000 + frame * 67)
        const canvas = document.querySelector('canvas[data-presented]')
        const gl = canvas.getContext('webgl2')
        // Finish the previous submission before the next animation callback.
        // Otherwise the host may skip a frame when its GPU fence is busy.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
        return {
          tick: Number(canvas.dataset.tick), presented: Number(canvas.dataset.presented),
          buffer: [canvas.width, canvas.height], error: gl.getError(),
          cue: document.querySelector('.tt-cue')?.textContent,
        }
      }
    })
    await page.goto(server.resolvedUrls.local[0] + '?render=medium&venue=' + venue)
    await page.waitForSelector('canvas', { state: 'attached', timeout: 45000 })
    for (let frame = 0; frame <= 6; frame++) {
      if (frame === 1) await page.keyboard.down('Space')
      if (frame === 2) await page.keyboard.up('Space')
      const report = await page.evaluate(i => window.advanceDisplay(i), frame)
      assert.equal(report.tick, 16 * frame)
      assert.equal(report.presented, report.tick)
      assert.equal(report.error, 0)
      if (frame === 1) assert.match(report.cue, /Release/)
      if (frame === 6) {
        assert.deepEqual(report.buffer, [960, 540])
        console.log(venue, report)
        if (process.env.CAPTURE) {
          await page.screenshot({ path: process.env.CAPTURE + venue + '.jpg', quality: 87 })
        }
      }
    }
    assert.deepEqual(downloads, [200])
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
