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
  async function restore(page, save) {
    await page.goto(server.resolvedUrls.local[0] + '?career')
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Restore backup' }).click()
    await (await chooser).setFiles({ name: 'season.json', mimeType: 'application/json', buffer: Buffer.from(exportCareer(save)) })
  }
  await restore(page, save)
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
  await page.close()

  const tired = await browser.newPage({ viewport: { width: 390, height: 844 } })
  tired.on('pageerror', e => errors.push(e.message))
  let depleted = startCareer({ name: 'Sol', hand: 'left', style: 'control' })
  for (let event = 0; event < 2; event++) {
    depleted = advance(advance(depleted, 'power'), 'power')
    depleted = advance(depleted, { id: nextMatch(depleted.state).id, games: [0, 3] })
  }
  assert.equal(depleted.state.energy, 32)
  await restore(tired, depleted)
  const click = name => tired.getByRole('button', { name }).click()
  await click('Plan sessions')
  await click('Next drill for session 2')
  await click('Next drill for session 1')
  await tired.getByText(/Session 2 switched to rest.*26 energy.*6 remains/).waitFor()
  assert.ok(await tired.getByRole('button', { name: 'Next drill for session 2' }).isDisabled())
  if (process.env.CAPTURE) await tired.screenshot({ path: process.env.CAPTURE + 'restricted.png' })
  await click('Cancel')
  await tired.getByText('2 sessions left').waitFor()
  await click(/^Power/)
  await tired.getByText('Need 26').waitFor()
  await click('Plan sessions')
  await tired.getByText('Only rest is available in session 2.').waitFor()
  await click('Use plan')
  await tired.getByText('Energy 42 / 100').waitFor()
  assert.deepEqual(errors, [])
  console.log('Defending 80 points, rank 1 retained from the semifinal onward.')
} finally {
  await browser?.close()
  await server.close()
}
