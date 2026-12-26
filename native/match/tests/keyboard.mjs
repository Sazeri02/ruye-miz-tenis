// Optional integration test. Run after npm run release with the controls,
// UI, engine, ball, paddle and match modules in the architecture app.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4175 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0])
  const board = page.getByRole('region', { name: 'Scoreboard' })
  await board.waitFor({ timeout: 10000 })
  const points = () => board.locator('.tt-points').allTextContents()
  const tick = () => page.locator('canvas[data-tick]').evaluate(c => Number(c.dataset.tick))
  assert.deepEqual(await points(), ['0', '0'])
  const serverName = () => board.locator('.tt-serving .tt-name').textContent()
  const opener = await serverName()
  for (let n = 1; n <= 2; ++n) {
    const start = await tick()
    await page.keyboard.press('Space')
    await page.waitForFunction(total => {
      const scores = [...document.querySelectorAll('.tt-points')].map(e => Number(e.textContent))
      return scores[0] + scores[1] >= total
    }, n, { timeout: 20000 })
    const end = await tick()
    const score = await points()
    assert.equal(score.map(Number).reduce((a, b) => a + b), n)
    assert.equal(await serverName() === opener, n === 1)
    console.log({ start, end, score, server: await serverName() })
    if (n === 1) {
      await page.waitForFunction(t => Number(document.querySelector('canvas').dataset.tick) > t + 260,
        end, { timeout: 15000 })
      assert.deepEqual(await points(), score)
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
