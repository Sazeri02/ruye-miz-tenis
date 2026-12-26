import { controller } from './pad.mjs'
// Synthetic standard controller in the unmodified production app.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
const server = await preview({ preview: { host: '127.0.0.1', port: 5194 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const press = await controller(page)
  await page.goto(server.resolvedUrls.local[0] + '?career')
  await page.getByText('Press A to use Alex').waitFor()
  await press(0)
  assert.equal(await page.getByLabel('Player name').inputValue(), 'Alex')
  await press(13, 6)
  await press(0)
  await page.getByText('2 sessions left').waitFor()
  await press(13, 8)
  await press(0)
  await page.getByRole('table', { name: 'Training projection' }).waitFor()
  await press(13, 4)
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel')
  await press(0)
  await page.getByText('2 sessions left').waitFor()
  await press(13, 3)
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'focus.png' })
  await press(0)
  await page.getByText('1 session left').waitFor()
  await press(13, 7)
  await press(0)
  await page.getByText('Match ratings').waitFor()
  await press(13, 3)
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'launch.png' })
  await press(0)
  assert.equal(await page.locator('.tt-career[open]').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Controller completed player setup, two training sessions and match launch.')
} finally {
  await browser?.close()
  await server.close()
}
