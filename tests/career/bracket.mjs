import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5192 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1060, height: 760 } })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(server.resolvedUrls.local[0] + '?career')
  const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
  const capture = async suffix => {
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + suffix + '.png' })
  }
  await page.getByLabel('Player name').fill('Mina')
  await click('Start career')
  await click(/^Power/)
  await click(/^Rest/)
  await click('Enter seeded draw')
  await click(/Seeded draw · 8 players/)
  const current = page.locator('.bracket-match.route')
  assert.deepEqual(await current.locator('bdi').allTextContents(), ['Lina Chen', 'Mina'])
  assert.equal(await current.locator('.mine small').innerText(), '#8')
  assert.equal(await page.locator('.bracket-match').count(), 4)
  await capture('draw')
  await page.setViewportSize({ width: 360, height: 640 })
  await capture('phone')
  await click('Semifinals')
  await capture('semi')
  assert.equal(await page.locator('.bracket-match').count(), 2)
  await click('Final')
  assert.equal(await page.locator('.bracket-match').count(), 1)
  await click('Back to match')
  assert.deepEqual(await page.locator('.rivals h2').allTextContents(), ['Mina', 'Lina Chen'])
  await click('Return to schedule')
  assert.deepEqual(await page.locator('.rivals h2').allTextContents(), ['Mina', 'Ines Valo'])
  assert.deepEqual(errors, [])
  console.log('Four quarterfinals, two semifinals, final, seeded preview and schedule return passed.')
} finally {
  await browser?.close()
  await server.close()
}
