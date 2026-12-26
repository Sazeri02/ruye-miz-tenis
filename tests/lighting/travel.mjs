import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4189, hmr: false } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  await page.goto(server.resolvedUrls.local[0] + 'tests/lighting/court.html?view=travel&court=cool&render=low')
  const canvas = page.locator('canvas[data-travel]')
  await canvas.waitFor({ timeout: 60000 })
  const travel = JSON.parse(await canvas.getAttribute('data-travel'))
  console.log(travel)
  for (const [i, { mm, lift, peak }] of travel.entries()) {
    const expected = 1000 * lift / (7 - 0.76 - lift)
    assert(Math.abs(mm - expected) < 1.5, 'shadow centre at lift ' + lift)
    if (i > 0) assert(peak < travel[i - 1].peak, 'increased density on lift')
  }
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'air.png' })
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
