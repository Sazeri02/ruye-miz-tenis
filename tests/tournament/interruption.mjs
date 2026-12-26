// Drop or damage one notification to the observer only. The visible HUD, app
// loop, controls and C++ rules receive no fabricated state or decisions.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { probe } from './probe.mjs'

const invalidSide = process.argv.includes('--side')
const swapped = process.argv.includes('--totals') ? 'games' : process.argv.includes('--score') ? 'score' : null
const missing = swapped || invalidSide || process.argv.includes('--game') ? 'game' : 'match'
const server = await createServer({ plugins: [probe], server: { host: '127.0.0.1', port: 4189 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  page.setDefaultTimeout(90_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const slot = () => page.evaluate(() => JSON.parse(localStorage.getItem('rmt.tournament.v1')))
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('canvas[data-tick]').waitFor()
  await page.keyboard.press('Escape')
  await button('Tournament').click()
  await button('Start circuit').click()
  await page.locator('.tt-name', { hasText: 'Dara Veil' }).waitFor()
  const original = await slot()
  const report = await page.evaluate(async ({ missing, invalidSide, swapped }) => {
    const { tournamentModule } = await import('/src/tournament/index.ts')
    const observer = tournamentModule(document.getElementById('app'))
    const event = observer.event
    const frame = observer.frame
    let lost = false
    if (swapped) observer.frame = (state, dt, alpha) => {
      if (lost || state.phase !== 'game') return frame(state, dt, alpha)
      lost = true
      frame({ ...state, [swapped]: [...state[swapped]].reverse() }, dt, alpha)
    }
    else observer.event = (e, state) => {
      if (e.kind !== missing) return event(e, state)
      lost = true
      if (invalidSide) event({ ...e, side: 2 }, state)
    }
    try {
      const decision = window.finishFixture(missing)
      await Promise.resolve()
      return { lost, decision, id: observer.activeMatchId, reason: observer.error, seed: window.lastReset }
    } finally {
      observer.event = event
      observer.frame = frame
    }
  }, { missing, invalidSide, swapped })
  assert.equal(report.lost, true)
  assert.equal(report.id, null)
  assert.match(report.reason, swapped ? /Inconsistent game/ : invalidSide ? /side/ : new RegExp('Missing ' + missing))
  if (missing === 'game') {
    assert.equal(await page.locator('canvas').getAttribute('data-paused'), 'true')
    await page.keyboard.press('Escape')
  }
  assert.deepEqual(await slot(), original)
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'decision.png' })
  assert.equal(await button('Leave fixture').count(), 0)
  await button('Tournament').click()
  await button('Resume circuit').waitFor()
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'retry.png' })
  await button('Resume circuit').click()
  await page.waitForFunction(() => window.resets === 3)
  assert.equal(await page.evaluate(() => window.lastReset), report.seed)
  const replay = await page.evaluate(() => window.finishFixture())
  assert.deepEqual(replay.card.slice(0, report.decision.card.length), report.decision.card)
  assert.equal((await slot()).events[0].length, 1)
  assert.deepEqual(errors, [])
  console.log('Native interruption and retry', report.reason, report.seed, replay.card)
} finally {
  await browser?.close()
  await server.close()
}
