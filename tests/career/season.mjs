import { controller } from './pad.mjs'
// Create a deterministic two-season history, then use the actual backup
// restore UI. Check the latest rank, the oldest award and both viewports.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5194 } })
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
  const pad = process.env.GAMEPAD === '1' ? await controller(page) : null
  const press = key => pad ? pad({ ArrowDown: 13, ArrowUp: 12, Enter: 0 }[key]) : page.keyboard.press(key)
  await page.goto(server.resolvedUrls.local[0] + '?career')
  await page.locator('input[type=file]').setInputFiles({
    name: 'rank.json', mimeType: 'application/json', buffer: Buffer.from(exportCareer(save))
  })
  const click = name => page.getByRole('button', { name }).click()
  await click('Record')
  if (pad) {
    await page.locator('.tt-career.has-controller').waitFor()
    await press('ArrowDown')
    await press('Enter')
  } else await click('Season records')
  const report = page.locator('.season-content')
  await report.getByText('10 season points').waitFor()
  await report.getByText('Rank 1 → 2').waitFor()
  assert.deepEqual(await report.locator('.skills strong').allInnerTexts(), ['0–1', '1–3', '0'])
  await press('ArrowDown')
  await press('Enter')
  await report.getByText('960 season points').waitFor()
  assert.deepEqual(await report.locator('.skills strong').allInnerTexts(), ['24–0', '72–24', '8'])
  assert.equal(await report.locator('li').count(), 8)
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Next season')
  for (const [width, height] of [[1060, 760], [360, 640]]) {
    await page.setViewportSize({ width, height })
    await page.locator('.season-panel .step').evaluate(el => el.scrollIntoView({ block: 'start' }))
    assert.equal(await page.locator('.tt-career').evaluate(el => el.scrollWidth - el.clientWidth), 0)
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + width + '.png' })
  }
  await press('Enter')
  await report.getByText('10 season points').waitFor()
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Previous season')
  await press('ArrowDown')
  await press('Enter')
  await report.getByText('Quarterfinal · Lost 1–3').waitFor()
  await report.getByText('Last season · Champion · 80 pts').waitFor()
  await report.getByText('−70 pts').waitFor()
  const btn = report.getByRole('button', { name: /River Open/ })
  assert.equal(await btn.getAttribute('aria-expanded'), 'true')
  await page.locator('.season-panel .step').evaluate(el => el.scrollIntoView({ block: 'start' }))
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'comparison.png' })
  await press('Enter')
  assert.equal(await btn.getAttribute('aria-expanded'), 'false')
  await press('ArrowUp')
  await press('Enter')
  await report.getByText('960 season points').waitFor()
  for (let i = 0; i < 8; i++) await press('ArrowDown')
  await press('Enter')
  const detail = report.getByText('Final · Won 3–1')
  await detail.waitFor()
  assert.ok(await detail.evaluate(el => {
    const b = el.getBoundingClientRect()
    return b.top >= 0 && b.bottom <= window.innerHeight
  }))
  await press('ArrowDown')
  const recent = page.locator('.recent-match')
  assert.equal(await recent.count(), 6)
  assert.equal(await recent.first().getAttribute('aria-label'), 'S2 · River Open · Quarterfinal')
  assert.equal(await recent.first().locator('.series-scores').count(), 0)
  assert.ok(await recent.first().evaluate(el => el === document.activeElement))
  await press('ArrowDown')
  assert.equal(await page.locator('.recent-match:focus').getAttribute('aria-label'), 'S1 · Tour Finals · Final')
  for (let i = 0; i < 4; i++) await press('ArrowDown')
  assert.ok(await recent.last().evaluate(el => el === document.activeElement && el.getBoundingClientRect().bottom <= innerHeight))
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'recent.png' })
  assert.deepEqual(errors, [])
  console.log('Season totals, title history, current points, keyboard navigation passed.')
} finally {
  await browser?.close()
  await server.close()
}
