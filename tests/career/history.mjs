// Create a deterministic two-season history, then use the actual backup
// restore UI. Check the latest rank, the oldest award and both viewports.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5198 } })
let browser
try {
  await server.listen()
  const { startCareer, exportCareer, advance, nextMatch } = await server.ssrLoadModule('/src/career/index.ts')
  let save = startCareer({ name: 'Ari Nouri', style: 'control', hand: 'left' })
  for (let week = 0; week < 9; week++) {
    save = advance(advance(save, 'rest'), 'rest')
    for (let round = 0; round < 3; round++) {
      const win = week < 8
      save = advance(save, { id: nextMatch(save.state).id, games: win ? [3, 1] : [1, 3] })
      if (!win) break
    }
  }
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
  await click('Calendar')
  await click(/Rank history · 890 pts/)
  const table = page.getByRole('table', { name: 'Events counting toward your rank' })
  const rows = table.locator('tbody tr')
  assert.equal(await rows.count(), 8)
  assert.deepEqual(await rows.first().locator('td').allTextContents(), ['10', '2', '↓ 1'])
  assert.match(await rows.last().innerText(), /Lyon Classic/)
  assert.equal(await table.getByText('Expires next').count(), 1)
  await page.keyboard.press('ArrowDown')
  const latest = table.getByRole('button', { name: /River Open/ })
  assert.ok(await latest.evaluate(el => el === document.activeElement))
  await page.keyboard.press('Enter')
  await table.getByText('960 pts − 80 expired + 10 earned = 890 pts').waitFor()
  assert.equal(await latest.getAttribute('aria-expanded'), 'true')
  for (const [width, height] of [[1060, 760], [360, 640]]) {
    await page.setViewportSize({ width, height })
    await table.evaluate(el => el.scrollIntoView({ block: 'start' }))
    const overflow = await page.locator('.tt-career').evaluate(el => el.scrollWidth - el.clientWidth)
    assert.equal(overflow, 0)
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + width + '.png' })
  }
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  assert.equal(await latest.getAttribute('aria-expanded'), 'false')
  await table.getByText('760 pts + 200 earned = 960 pts').waitFor()
  assert.equal(await table.locator('tr.breakdown').count(), 1)
  await page.keyboard.press('Enter')
  assert.equal(await table.locator('tr.breakdown').count(), 0)
  await page.reload()
  await click('Calendar')
  await click(/Rank history · 890 pts/)
  assert.equal(await rows.count(), 8)
  assert.deepEqual(errors, [])
  console.log('Eight counting stops, rank 2, 890 points, one expiring award. Reload passed.')
} finally {
  await browser?.close()
  await server.close()
}
