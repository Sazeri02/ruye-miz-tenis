// Restore saved results, then verify prior meetings for the selected opponent.
import { controller } from './pad.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5214 } })
let browser
try {
  await server.listen()
  const { startCareer, exportCareer, advance, nextMatch } = await server.ssrLoadModule('/src/career/index.ts')
  let save = startCareer({ name: 'Ari Nouri', style: 'control', hand: 'left' })
  const padMode = process.env.GAMEPAD === '1'
  for (let week = 0; week < 4; week++) {
    save = advance(advance(save, 'rest'), 'rest')
    if (week === 0) save = advance(save, { id: nextMatch(save.state).id, games: [3, 0] })
    if (padMode && week > 0) {
      save = advance(save, { id: nextMatch(save.state).id, rival: 'Ines Valo', games: [2, 3],
        card: [[11, 4], [9, 11], [11, 6], [13, 15], [18, 20]] })
    } else save = advance(save, { id: nextMatch(save.state).id, games: [1, 3] })
  }
  save = advance(advance(save, 'rest'), 'rest')
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1060, height: 760 } })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const press = padMode ? await controller(page) : null
  await page.goto(server.resolvedUrls.local[0] + '?career')
  await page.locator('input[type=file]').setInputFiles({
    name: 'rank.json', mimeType: 'application/json', buffer: Buffer.from(exportCareer(save))
  })
  const click = name => page.getByRole('button', { name }).click()
  const toggle = page.getByRole('button', { name: padMode ? /Head to head · 1–3/ : /Head to head · 1–0/ })
  if (press) {
    await page.setViewportSize({ width: 320, height: 568 })
    await toggle.waitFor()
    await page.locator('.tt-career.has-controller').waitFor()
    await toggle.focus()
    await press(0)
    const all = page.locator('.series-details')
    await all.getByText('9 games won · 9 lost').waitFor()
    assert.equal(await all.locator('.series-row').count(), 3)
    if (process.env.CAPTURE) await page.screenshot({path: process.env.CAPTURE + 'opened.png'})
    const box = await all.boundingBox()
    assert.ok(box.y > 0 && box.y + box.height <= 568)
    assert.equal(await all.locator('.series-scores span').count(), 15)
    assert.ok(await all.locator('.series-scores span').evaluateAll(cells => cells.every(c => c.getClientRects().length === 1)))
    assert.equal(await page.locator('.tt-career').evaluate(el => el.scrollWidth - el.clientWidth), 0)
    console.log('Series fits between', box.y, 'and', box.y + box.height)
    await press(13)
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Play match')
    if (process.env.CAPTURE) await page.screenshot({path: process.env.CAPTURE + 'next.png'})
  } else {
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
    console.log('Ines Valo 1–0, no invented game scores, seeded swap to', opponent, 'and schedule recovery passed.')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
