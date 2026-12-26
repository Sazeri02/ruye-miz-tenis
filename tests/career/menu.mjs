// Verify both generations of the shared HUD on a test-only Vite slot.
// Requires gameplay WASM and the UI module.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { testCareerHost } from './testHost.mjs'

const server = await testCareerHost()
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0] + '?career')
  const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
  await page.getByLabel('Player name').fill('Sia Noor')
  await click('Start career')
  await click(/^Power/)
  await click(/^Rest/)
  await click('Play match')
  await page.locator('.tt-board:visible .tt-name').first().waitFor()
  assert.equal(await page.locator('.tt-hud').count(), 1)
  assert.deepEqual(await page.locator('.tt-name').allTextContents(), ['Sia Noor', 'Ines Valo'])
  const event = page.locator('.tt-event bdi')
  const separate = await page.locator('.tt-event.tt-circuit').count() === 1
  assert.equal(await event.textContent(), separate ? 'Quarterfinal' : 'River Open · QF')
  if (separate) assert.equal(await page.locator('.tt-event').getAttribute('title'), 'River Open · Quarterfinal')
  assert.ok(await event.evaluate(el => el.clientWidth >= el.scrollWidth))
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'hud.png' })
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Match paused' }).waitFor()
  assert.deepEqual(await page.locator('.tt-menu tbody th').allTextContents(), ['Sia Noor', 'Ines Valo'])
  if (separate) assert.equal(await page.locator('.tt-menu .tt-kicker').innerText().then(t => t.toLowerCase()), 'river open · quarterfinal')
  assert.equal(await page.getByRole('button', { name: 'Restart match' }).count(), 0)
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'paused.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await click('Resume')
  await page.locator('.tt-board:visible').waitFor()
  assert.deepEqual(await page.locator('.tt-name').allTextContents(), ['Sia Noor', 'Ines Valo'])
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'phone.png' })
  assert.deepEqual(errors, [])
  console.log('One host HUD, correct names on court and in pause menu.')
} finally {
  await browser?.close()
  await server.close()
}
