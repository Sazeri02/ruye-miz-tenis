// The production pause menu must keep an unconfirmed tournament save in
// memory until the browser can retain exactly the requested transcript.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4195 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(90_000)
  const key = 'rmt.tournament.v1'
  await page.addInitScript(key => {
    const write = Storage.prototype.setItem
    window.attempts = 0
    Storage.prototype.setItem = function (name, value) {
      if (name === key && ++window.attempts === 1) return
      write.call(this, name, value)
    }
  }, key)
  const button = name => page.getByRole('button', { name, exact: true })
  const saved = () => page.evaluate(key => localStorage.getItem(key), key)
  const menu = async () => {
    await page.locator('canvas[data-tick]').waitFor()
    await page.keyboard.press('Escape')
    await button('Tournament').click()
  }
  await page.goto(server.resolvedUrls.local[0])
  await menu()
  await button('Start circuit').click()
  await page.waitForFunction(() => window.attempts > 0)
  assert.equal(await button('Retry save').count(), 1)
  assert.equal(await saved(), null)
  assert.equal(await page.locator('canvas').getAttribute('data-paused'), 'true')
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'unsaved.png' })
  await button('Retry save').click()
  await button('Resume circuit').waitFor()
  const checkpoint = await saved()
  assert.deepEqual(JSON.parse(checkpoint).events, [[]])
  assert.equal(await page.evaluate(() => window.attempts), 2)
  await page.reload()
  await menu()
  await button('Resume circuit').click()
  await page.locator('.tt-name', { hasText: 'Dara Veil' }).waitFor()
  assert.equal(await saved(), checkpoint)
  assert.equal(await page.evaluate(() => window.attempts), 0)
  assert.deepEqual(errors, [])
  console.log('Silent write loss, guarded retry and native reload passed')
} finally {
  await browser?.close()
  await server.close()
}
