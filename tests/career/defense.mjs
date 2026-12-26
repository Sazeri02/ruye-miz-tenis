// Synthetic completed season to test aging points in a real Chromium session.
// Creates an export through the public reducer, then uses the visible restore flow.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5196 } })
let browser
try {
  await server.listen()
  const { startCareer, nextMatch, advance, exportCareer } = await server.ssrLoadModule('/src/career/index.ts')
  let save = startCareer({ name: 'Ari Nouri', style: 'balanced', hand: 'right' })
  for (let week = 0; week < 8; week++) {
    save = advance(advance(save, 'rest'), 'rest')
    for (let round = 0; round < 3; round++) {
      const { id } = nextMatch(save.state)
      save = advance(save, { id, games: [3, 0] })
    }
  }
  assert.equal(save.state.season, 2)
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0] + '?career')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Restore backup' }).click()
  await (await chooser).setFiles({ name: 'season.json', mimeType: 'application/json', buffer: Buffer.from(exportCareer(save)) })
  await page.getByRole('button', { name: 'Calendar' }).click()
  await page.getByRole('button', { name: /Rank forecast/ }).click()
  await page.getByText('Reach the semifinal to hold rank').waitFor()
  const rank = page.getByRole('table', { name: 'Projected standings by event finish' })
  assert.deepEqual(await rank.locator('tbody tr').first().locator('th,td').allInnerTexts(),
    ['Quarterfinal', '+10', '-70', '890', '2'])
  assert.deepEqual(await rank.locator('tbody tr').last().locator('th,td').allInnerTexts(),
    ['Champion', '+80', '0', '960', '1'])
  assert.ok(await rank.evaluate(el => el.scrollWidth <= el.closest('dialog').clientWidth))
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'defense.png' })
  assert.deepEqual(errors, [])
  console.log('Defending 80 points, rank 1 retained from the semifinal onward.')
} finally {
  await browser?.close()
  await server.close()
}
