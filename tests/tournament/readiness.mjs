// Drop two worker startup messages on the release entry. Trigger a timeout,
// cancel the retry, then let the replacement run real WASM.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4191 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  page.setDefaultTimeout(90_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.clock.install()
  await page.addInitScript(() => {
    const terminate = Worker.prototype.terminate
    const tables = new Set()
    window.tableCount = () => tables.size
    Worker.prototype.terminate = function () {
      tables.delete(this)
      terminate.call(this)
    }
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (data, ...rest) {
      if (data?.check && data.wasmUrl) tables.add(this)
      if (data?.check && data.wasmUrl && (window.dropped ?? 0) < 2) {
        window.dropped = (window.dropped ?? 0) + 1
        return
      }
      return send.call(this, data, ...rest)
    }
  })
  const button = name => page.getByRole('button', { name, exact: true })
  const empty = () => page.evaluate(() => localStorage.getItem('rmt.tournament.v1') === null)
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('canvas[data-tick]').waitFor()
  await page.keyboard.press('Escape')
  await button('Tournament').click()
  await page.waitForFunction(() => window.dropped)
  await page.clock.fastForward(15_001)
  await button('Retry').waitFor({ timeout: 10_000 })
  assert.ok(await empty())
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'timeout.png' })
  await button('Retry').click()
  await page.waitForFunction(() => window.dropped === 2)
  await button('Cancel').click()
  assert.equal(await page.evaluate(() => window.tableCount()), 0)
  assert.ok(await empty())
  await button('Tournament').click()
  await button('Start circuit').waitFor()
  assert.ok(await empty())
  assert.equal(await page.evaluate(() => window.tableCount()), 1)
  await button('Back').click()
  await page.clock.fastForward(30_001)
  assert.equal(await page.evaluate(() => window.tableCount()), 0)
  await button('Tournament').click()
  await button('Start circuit').click()
  await page.locator('.tt-name', { hasText: 'Dara Veil' }).waitFor()
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('rmt.tournament.v1')).events), [[]])
  assert.deepEqual(errors, [])
  console.log('Timeout, cancelled retry, preview release and native launch passed')
} finally {
  await browser?.close()
  await server.close()
}
