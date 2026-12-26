// Optional integration test. Run after npm run release with the controls,
// UI, engine, ball, paddle and match modules in the architecture app.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

// Optional --short compares short serves under the actual keyboard
// controls. A change to the opponent can legitimately change the winner.
const short = process.argv.includes('--short')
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
  await board.waitFor({ timeout: 45000 })
  await page.waitForFunction(() => {
    const court = document.querySelector('canvas[data-presented]')
    return court && Number(court.dataset.presented) > 0 && !court.hasAttribute('aria-busy')
  }, undefined, { timeout: 45000 })
  const points = () => board.locator('.tt-points').allTextContents()
  const tick = () => page.locator('canvas[data-tick]').evaluate(c => Number(c.dataset.tick))
  assert.deepEqual(await points(), ['0', '0'])
  const serverName = () => board.locator('.tt-serving .tt-name').textContent()
  const opener = await serverName()
  let previous = [0, 0]
  for (let n = 1; n <= 2; ++n) {
    const start = await tick()
    const began = performance.now()
    await page.evaluate(() => {
      document.addEventListener('keyup', e => {
        document.documentElement.dataset.releaseAge = String(Math.round(performance.now() - e.timeStamp))
      }, { once: true })
    })
    if (short) await page.keyboard.down('ArrowDown')
    try {
      await page.keyboard.press('Space')
    } finally {
      if (short) await page.keyboard.up('ArrowDown')
    }
    await page.waitForFunction(since => {
      const cue = document.querySelector('.tt-cue')?.textContent
      const tick = Number(document.querySelector('canvas[data-tick]')?.dataset.tick)
      return cue === '' || tick > since + 240
    }, start, { timeout: 45000 })
    const releaseAgeMs = await page.locator('html').getAttribute('data-release-age')
    assert.equal(await board.locator('.tt-cue').textContent(), '',
      'Serve did not leave ready. Key release age (ms) ' + releaseAgeMs)
    // Limit by simulation progress even when SwiftShader takes seconds
    // per frame. The separate wall deadline also catches a frozen loop.
    const latest = start + 8 * 240
    const observed = await page.waitForFunction(({ total, latest }) => {
      const scores = [...document.querySelectorAll('.tt-points')].map(e => Number(e.textContent))
      const tick = Number(document.querySelector('canvas[data-tick]')?.dataset.tick)
      if (tick > latest || scores[0] + scores[1] >= total) return tick
    }, { total: n, latest }, { timeout: 90000 })
    const end = await observed.jsonValue()
    await observed.dispose()
    const elapsedMs = Math.round(performance.now() - began)
    assert(end > start && end <= latest, 'No timely score transition at tick ' + end)
    const score = await points()
    const delta = score.map((value, i) => Number(value) - previous[i])
    assert.deepEqual(delta.slice().sort(), [0, 1])
    const names = await board.locator('.tt-name').allTextContents()
    const winner = names[delta.indexOf(1)]
    previous = score.map(Number)
    assert.equal(await page.locator('.tt-flash').textContent(), 'Point · ' + winner)
    assert.equal(await serverName() === opener, n === 1)
    console.log({ short, start, end, elapsedMs, releaseAgeMs, score, winner, server: await serverName() })
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'point-' + n + '.png' })
    if (n === 1) {
      await page.waitForFunction(t => Number(document.querySelector('canvas[data-tick]').dataset.tick) > t + 260,
        end, { timeout: 45000 })
      assert.deepEqual(await points(), score)
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
