// After npm run release. Drive the production desk through the same controls as a player.
// The second profile uses the public save API to reach a second-season final.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'

async function finalBackup() {
  const source = await createServer({ server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true } })
  try {
    const { advance, startCareer, exportCareer } = await source.ssrLoadModule('/src/career/save.ts')
    const { nextMatch, calendar } = await source.ssrLoadModule('/src/career/progression.ts')
    let save = startCareer({ name: 'W'.repeat(28), hand: 'left', style: 'control' })
    const play = score => { save = advance(save, { id: nextMatch(save.state).id, ...score }) }
    // Defend one title after seven opening losses. A perfect first year
    // would cap both projected ranks at No. 1, masking an expiry mistake.
    for (let week = 0; week < calendar.length; week++) {
      save = advance(advance(save, 'rest'), 'rest')
      if (week === 0) {
        for (let round = 0; round < 3; round++) play({ games: [3, 0] })
      } else play({ games: [1, 3] })
    }
    save = advance(advance(save, 'power'), 'power')
    play({ games: [3, 1] })
    play({ games: [3, 2], card: [[11, 8], [8, 11], [11, 9], [10, 12], [13, 11]] })
    return Buffer.from(exportCareer(save))
  } finally {
    await source.close()
  }
}

const server = await preview({ preview: { host: '127.0.0.1', port: 5241 } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'] })
  const errors = []
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 } })
    page.setDefaultTimeout(90000)
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(server.resolvedUrls.local[0] + '?career')
    await page.locator('canvas[data-presented="0"]').waitFor()
    return page
  }
  const page = await open()
  const button = name => page.getByRole('button', { name, exact: true })
  // Exercise rotation and both sides of the short-screen layout breakpoints.
  const sizes = [
    [320, 568], [360, 640], [375, 667], [390, 844], [412, 915], [540, 720],
    [560, 320], [568, 320], [620, 478], [621, 478], [640, 360], [667, 375],
    [680, 478], [740, 360], [844, 390], [915, 412], [800, 541], [800, 620],
    [800, 621], [960, 540], [1024, 768], [1060, 760], [1280, 720], [1440, 900]
  ]
  async function inspect(step, ...actions) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      const desk = page.locator('.tt-career')
      assert.equal(await desk.evaluate(d => d.scrollWidth - d.clientWidth), 0, step + ' width at ' + width)
      if (step === 'training') {
        const hint = await desk.locator('.training .hint').boundingBox()
        assert.ok(hint && hint.y + hint.height <= height, 'Fatigue hint clipped at ' + width + '×' + height)
      }
      for (const name of actions) {
        const visible = await button(name).evaluate(el => {
          const box = el.getBoundingClientRect()
          return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth &&
            el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
        })
        assert.ok(visible, name + ' clipped or covered at ' + width + '×' + height)
      }
      if (process.env.CAPTURE) await page.screenshot({
        path: process.env.CAPTURE + step + '-' + width + 'x' + height + '.jpg', quality: 90
      })
    }
  }
  await page.getByLabel('Player name').fill('Ari Nouri')
  await inspect('setup', 'Start career', 'Restore backup')
  await button('Start career').click()
  await inspect('training', 'Plan sessions')
  await button('Plan sessions').click()
  await button('Next drill for session 2').click()
  await inspect('plan', 'Use plan', 'Cancel')
  await button('Use plan').click()
  await inspect('fixture', 'Play match', 'Enter seeded draw')
  assert.deepEqual(await page.locator('.stakes dd').allTextContents(), ['Semifinal', '10 pts · Rank 99'])
  assert.equal(await page.locator('.rivals small').count(), 0)
  assert.equal(await page.locator('.weeks [aria-current]').count(), 1)
  assert.equal(await page.locator('progress.tired').getAttribute('value'), '74')
  await button('Enter seeded draw').click()
  await page.locator('.draw-details').waitFor()
  await inspect('seed', 'Play match', 'Return to schedule')
  assert.deepEqual(await page.locator('.rivals h2').allTextContents(), ['Ari Nouri', 'Lina Chen'])
  assert.deepEqual(await page.locator('.rivals small').allTextContents(), ['Seed 8', 'Seed 1'])
  await page.locator('.match-panel').getByText('Table 1').waitFor()
  await button('Return to schedule').click()
  assert.equal(await page.locator('.rivals small').count(), 0)
  assert.equal(await page.locator('.match-panel').getByText(/Table/).count(), 0)
  await page.setViewportSize({ width: 568, height: 320 })
  await button('Calendar').click()
  await page.getByRole('button', { name: /Rank forecast/ }).click()
  await page.keyboard.press('ArrowDown')
  const forecast = page.getByRole('table', { name: 'Projected standings by event finish' })
  assert.ok(await forecast.evaluate(el => {
    const box = el.getBoundingClientRect()
    return document.activeElement === el && box.top >= 0 && box.bottom <= innerHeight
  }))
  await page.keyboard.press('ArrowDown')
  assert.ok(await page.locator('.schedule [aria-current]').evaluate(el => el === document.activeElement))
  assert.equal(await page.locator('.schedule li').count(), 8)
  await page.close()

  const final = await open()
  await final.locator('input[type=file]').setInputFiles({
    name: 'final.json', mimeType: 'application/json', buffer: await finalBackup()
  })
  await final.getByText('80 pts expire after this event.', { exact: true }).waitFor()
  assert.equal(await final.locator('.location b').textContent(), 'Rank 80')
  assert.deepEqual(await final.locator('.stakes dd').allTextContents(), ['80 pts · Rank 80', '40 pts · Rank 84'])
  assert.equal(await final.locator('.rivals h2').first().innerText(), 'W'.repeat(28))
  for (const [width, height] of sizes) {
    await final.setViewportSize({ width, height })
    assert.equal(await final.locator('.tt-career').evaluate(d => d.scrollWidth - d.clientWidth), 0)
  }
  await final.getByRole('button', { name: 'Record', exact: true }).click()
  const matches = final.locator('.recent-match')
  assert.deepEqual(await matches.first().locator('.series-scores b').allTextContents(), ['11', '11', '11', '12', '13'])
  assert.equal(await matches.first().getByRole('listitem').nth(3).getAttribute('aria-label'), 'Game 4, lost 10 to 12')
  assert.equal(await matches.nth(1).locator('.series-scores').count(), 0)
  assert.equal(await matches.nth(2).locator('strong').textContent(), 'L 1–3')
  assert.equal(await matches.nth(2).locator('.series-scores').count(), 0)
  assert.deepEqual(errors, [])
  console.log(sizes.length, 'viewport sizes, forecast focus, player order, final projections and mixed scorecards passed.')
} finally {
  await browser?.close()
  await server.close()
}
