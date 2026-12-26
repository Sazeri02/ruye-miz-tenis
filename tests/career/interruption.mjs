// Play through the shared menu. Leaving forfeits the current score only.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
const server = await createServer({ server: { host: '127.0.0.1', port: 5215 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 390, height: 740 }, deviceScaleFactor: .75 })
  page.setDefaultTimeout(120000)
  const errors = []
  const capture = async name => {
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + name + '.png' })
  }
  page.on('pageerror', e => errors.push(e.message))
  const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
  await page.goto(server.resolvedUrls.local[0] + '?career')
  await page.getByLabel('Player name').fill('Ari Nouri')
  await click('Start career')
  await click(/^Precision/)
  await click(/^Rest/)
  await click('Enter seeded draw')
  await page.locator('.draw-details').waitFor()
  const names = () => page.locator('.rivals h2').allTextContents()
  const first = await names()
  assert.deepEqual(first, ['Ari Nouri', 'Lina Chen'])
  const backup = () => page.evaluate(async () =>
    (await import('/src/career/index.ts')).careerFor(document.querySelector('#app')).backup())
  const before = await backup()
  await click('Play match')
  await page.locator('.tt-board:visible').waitFor()
  assert.deepEqual(await page.locator('.tt-name').allTextContents(), first)
  await page.keyboard.press('Escape')
  await click('Leave fixture')
  await capture('leaving')
  await click('Return to career')
  await page.locator('.rivals h2').first().waitFor()
  await capture('return')
  console.log('After leaving', first, await names())
  assert.deepEqual(await names(), first)
  assert.equal(await backup(), before)
  await click('Return to schedule')
  await page.reload()
  await page.locator('.rivals h2').first().waitFor()
  assert.deepEqual(await names(), ['Ari Nouri','Ines Valo'])
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
