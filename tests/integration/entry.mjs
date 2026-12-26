import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4173 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const errors = []
  const page = await browser.newPage()
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  const downloads = []
  page.on('response', r => { if (r.url().endsWith('.wasm')) downloads.push(r.status()) })
  await page.goto(server.resolvedUrls.local[0])
  let last = 0
  for (const [width, height] of [[960, 540], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(({ last, width }) => {
      const c = document.querySelector('canvas[data-tick]')
      return c?.clientWidth === width && Number(c.dataset.tick) > last + 8
    }, { last, width }, { timeout: 12000 })
    const result = await page.locator('canvas[data-tick]').evaluate(c => ({
      tick: Number(c.dataset.tick), width: c.clientWidth, height: c.clientHeight,
      webgl: !!c.getContext('webgl2')
    }))
    console.log(result)
    assert.equal(result.height, height)
    assert(result.webgl)
    last = result.tick
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + width + '.png' })
  }
  assert.deepEqual(downloads, [200])
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
