// Restore saved results, then verify prior meetings for the selected opponent.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5214 } })
let browser
try {
  await server.listen()
  const { startCareer, exportCareer, advance, nextMatch } = await server.ssrLoadModule('/src/career/index.ts')
  let save = startCareer({ name: 'Ari Nouri', style: 'control', hand: 'left' })
  for (let week = 0; week < 4; week++) {
    save = advance(advance(save, 'rest'), 'rest')
    if (week === 0) save = advance(save, { id: nextMatch(save.state).id, games: [3, 0] })
    save = advance(save, { id: nextMatch(save.state).id, games: [1, 3] })
  }
  save = advance(advance(save, 'rest'), 'rest')
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1060, height: 760 } })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(server.resolvedUrls.local[0] + '?career')
  await page.locator('input[type=file]').setInputFiles({
    name: 'rank.json', mimeType: 'application/json', buffer: Buffer.from(exportCareer(save))
  })
  const click = name => page.getByRole('button', { name }).click()
  const toggle = page.getByRole('button', { name: /Head to head · 1–0/ })
  await toggle.click()
  const details = page.locator('.series-details')
  await details.getByText('Your record against Ines Valo').waitFor()
  await details.getByText('3 games won · 0 lost').waitFor()
  assert.equal(await details.locator('small').last().innerText(), 'Quarterfinal')
  assert.equal(await details.locator('.series-row b').innerText(), 'W 3–0')
  for (const [width, height] of [[1060,760], [320,568]]) {
    await page.setViewportSize({ width, height })
    await toggle.evaluate(el => el.scrollIntoView({block:'center'}))
    assert.equal(await page.locator('.tt-career').evaluate(el => el.scrollWidth - el.clientWidth), 0)
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + width + '.png' })
  }
  await click('Enter seeded draw')
  await page.locator('.draw-details').waitFor()
  const opponent = await page.locator('.rivals h2').last().innerText()
  assert.notEqual(opponent, 'Ines Valo')
  assert.equal(await page.getByText('Your record against Ines Valo').count(), 0)
  await click('Return to schedule')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await page.reload()
  await toggle.waitFor()
  assert.deepEqual(errors, [])
  console.log('Ines Valo 1–0, no invented game scores, seeded swap to', opponent, 'and schedule recovery passed.')
} finally {
  await browser?.close()
  await server.close()
}
