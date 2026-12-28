// Run after npm run release. The existing fixture clock accelerates the browser
// and presses Space on serve cues. The exhibition engine decides every point.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { observeFixture } from '../integration/fixtureClock.mjs'

const server = await preview({ preview: { host: '127.0.0.1', port: 4256 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(90000)
  await observeFixture(page)
  await page.goto(server.resolvedUrls.local[0] + '?render=low')
  const board = page.getByRole('region', { name: 'Scoreboard' })
  await board.waitFor()
  await board.evaluate(node => {
    // A batch can include a pressure call and the end of a game. Read each
    // text node in order instead of polling only the last displayed frame.
    window.calls = []
    new MutationObserver(records => {
      for (const change of records) {
        for (const value of change.addedNodes) window.calls.push(value.textContent)
      }
    }).observe(node.querySelector('.tt-stakes'), { childList: true })
    window.playFixture = true
  })
  await page.getByRole('dialog', { name: /wins/ }).waitFor({ timeout: 240000 })
  const calls = await page.evaluate(() => window.calls)
  assert.ok(calls.includes('Game point'))
  assert.ok(calls.includes('Game over'))
  assert.deepEqual(calls.slice(-2), ['Match point', 'Final'])
  await page.getByRole('button', { name: 'View court' }).click()
  assert.equal(await board.locator('.tt-winner').count(), 1)
  assert.equal(await board.locator('.tt-at-point, .tt-serving').count(), 0)
  assert.match(await board.getByRole('status').first().textContent(), /wins the match\.$/)
  assert.deepEqual(errors, [])
  console.log({ calls, games: await board.locator('.tt-games').allTextContents() })
} finally {
  await browser?.close()
  await server.close()
}
