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
  await page.addInitScript(() => {
    const pad = {
      id: 'test', connected: true, index: 0, mapping: 'standard', axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }))
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  })
  await page.goto(server.resolvedUrls.local[0] + '?career')
  await page.getByText('Press A to use Alex').waitFor()
  const press = async (button, count = 1) => {
    for (let i = 0; i < count; i++) {
      for (const pressed of [true, false]) {
        const tick = await page.evaluate(({ button, pressed }) => {
          const pad = navigator.getGamepads()[0]
          pad.buttons[button] = { pressed, value: Number(pressed) }
          return Number(document.querySelector('canvas[data-tick]').dataset.tick)
        }, { button, pressed })
        await page.waitForFunction(n => Number(document.querySelector('canvas[data-tick]').dataset.tick) > n, tick)
      }
    }
  }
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
