// Production UI regression for keyboard or gamepad-only training decisions.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 5195 } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0] + '?career')
  await page.getByLabel('Player name').fill('Sol')
  await page.keyboard.press('Enter')
  const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
  const focus = () => page.evaluate(() => document.activeElement.getAttribute('aria-label') ||
    document.activeElement.textContent.trim())
  const down = async (n = 1) => {
    for (let i = 0; i < n; i++) await page.keyboard.press('ArrowDown')
  }
  await click('Calendar')
  await click(/Rank forecast/)
  const rank = page.getByRole('table', { name: 'Projected standings by event finish' })
  assert.deepEqual(await rank.locator('tbody tr').allTextContents(),
    ['Quarterfinal+101099', 'Semifinal+202098', 'Final+404096', 'Champion+808092'])
  await click('Play')
  await click('Plan sessions')
  await page.keyboard.press('Escape')
  assert.equal(await focus(), 'Plan sessions')
  await page.keyboard.press('Enter')
  await down(4)
  assert.equal(await focus(), 'Cancel')
  await page.keyboard.press('Enter')
  await page.getByText('2 sessions left').waitFor()
  await click('Plan sessions')
  await down(3)
  assert.equal(await focus(), 'Next drill for session 2')
  await page.keyboard.press('Enter')
  await page.getByText(/Fatigue costs 1 point/).waitFor()
  const hint = page.getByText(/Fatigue costs 1 point/)
  assert.ok(await hint.evaluate(el => {
    const b = el.getBoundingClientRect()
    return document.elementFromPoint(b.left + 8, b.top + b.height / 2) === el
  }))
  await down()
  assert.match(await focus(), /Swap order.*100 energy/)
  await page.keyboard.press('Enter')
  const report = page.getByRole('table', { name: 'Training projection' })
  assert.equal(await report.locator('tbody td').nth(2).innerText(), '58 +3')
  await down(2)
  assert.equal(await focus(), 'Use plan')
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'use.png' })
  await page.keyboard.press('Enter')
  await page.getByText('Energy 100 / 100').waitFor()
  await page.reload()
  await page.getByRole('button', { name: 'Play match' }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Calendar, cancel, swap, commit and reload passed.')
} finally {
  await browser?.close()
  await server.close()
}
