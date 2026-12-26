import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'

const server = await preview({ preview: { host: '127.0.0.1', port: 4182 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => Number(document.querySelector('canvas[data-tick]')?.dataset.presented) > 0,
    null, { timeout: 45000 })
  const court = page.locator('canvas[data-tick]')
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '640.png' })
  const extension = await court.evaluateHandle(c => c.getContext('webgl2').getExtension('WEBGL_lose_context'))
  const lostAt = await court.evaluate((c, ext) => new Promise((resolve, reject) => {
    if (!ext) return reject(Error('WebGL context loss extension unavailable'))
    const deadline = setTimeout(() => reject(Error('Missing context loss event')), 10000)
    c.addEventListener('webglcontextlost', e => {
      clearTimeout(deadline)
      if (!e.defaultPrevented || c.dataset.presented !== undefined || c.ariaBusy !== 'true') {
        reject(Error('Lost context still marked as presented or unavailable for recovery'))
      } else resolve(Number(c.dataset.tick))
    }, { once: true })
    ext.loseContext()
  }), extension)
  await page.setViewportSize({ width: 360, height: 640 })
  const restoredAt = await court.evaluate((c, ext) => new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(Error('Missing context restoration event')), 15000)
    c.addEventListener('webglcontextrestored', () => {
      clearTimeout(deadline)
      resolve(Number(c.dataset.tick))
    }, { once: true })
    ext.restoreContext()
  }), extension)
  await extension.dispose()
  assert.equal(restoredAt, lostAt)
  await page.waitForFunction(tick => {
    const c = document.querySelector('canvas[data-tick]')
    return Number(c?.dataset.presented) > tick && c.width < c.height && c.ariaBusy !== 'true'
  }, lostAt, { timeout: 45000 })
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '360.png' })
  console.log({ lostAt, restoredAt, resumed: await court.evaluate(c => Number(c.dataset.presented)) })
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
