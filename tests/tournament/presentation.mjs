// Run after npm run release. Use a private Chromium context and the actual table worker.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4187 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(90_000)
  const button = name => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const saved = () => page.evaluate(() => localStorage.getItem('rmt.tournament.v1'))
  async function menu() {
    await page.waitForSelector('canvas[data-presented]')
    await page.keyboard.press('Escape')
    await button('Tournament').click()
    await button('Draw & results').waitFor()
  }
  async function inspect(name) {
    const overflow = await dialog.evaluate(d => [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight])
    assert.deepEqual(overflow, [0, 0], name)
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + name + '.png' })
  }

  await page.goto(server.resolvedUrls.local[0])
  await menu()
  await inspect('invitation')
  const tick = await page.locator('canvas[data-tick]').getAttribute('data-tick')
  await button('Draw & results').click()
  assert.deepEqual(await page.locator('.tt-scorecard bdi').allTextContents(),
    ['Dara Veil', 'You', 'Theo Daire', 'Mei Arden'])
  await button('Previous page').click()
  assert.deepEqual(await page.locator('.tt-scorecard bdi').allTextContents(),
    ['Winner of SF 1', 'Winner of SF 2'])
  assert.equal(await page.locator('.tt-scorecard time').count(), 0)
  await button('Standings').click()
  assert.deepEqual(await page.locator('.tt-ranks tbody td:nth-child(4)').allTextContents(), Array(8).fill('–'))
  await button('Draw & results').click()
  assert.equal(await dialog.getAttribute('aria-label'), 'Final')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('button:focus').textContent(), 'Draw & results')
  assert.equal(await saved(), null)
  assert.equal(await page.locator('canvas[data-tick]').getAttribute('data-tick'), tick)

  // Keep both scores and identity order from the accepted transcript. No scripted wins.
  const event = await page.evaluate(async () => {
    const api = await import('/src/tournament/index.ts')
    const tour = api.invitation('You', 1800000000000)
    const slot = api.tourSlot(localStorage)
    if (slot.read().status !== 'empty') throw Error('Expected a clean browser')
    const worker = api.createWorkerTable()
    const draw = tour.current
    try {
      while (!draw.champion) {
        const match = draw.next[0]
        draw.record({ matchId: match.id, games: await worker.run(match, draw.event) })
      }
      if (slot.write(tour) !== 'saved') throw Error('Could not save native event')
      const local = api.playerRoute(draw, tour.playerId).at(-1)
      return { data: tour.save(), matches: draw.matches, standings: draw.rankings, local }
    } finally { worker.dispose() }
  })
  await page.reload()
  await menu()
  await inspect('settled')
  assert.deepEqual(await page.locator('.tt-sets span').allTextContents(), event.local.scores.map(p => p.join('–')))
  assert.ok((await page.locator('.tt-fixture strong').textContent()).includes(event.local.match.round))
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.locator('.tt-tree').waitFor()
  await inspect('bracket')
  assert.deepEqual(await page.locator('.tt-tree .tt-advanced bdi').allTextContents(),
    event.matches.map(m => m.winner.name))
  await page.setViewportSize({ width: 640, height: 360 })
  await button('Draw & results').click()
  assert.equal(await dialog.getAttribute('aria-label'), 'Final')
  for (const [pageNumber, indices] of [[1, [6]], [2, [0, 1]], [3, [2, 3]], [4, [4, 5]]]) {
    await inspect('scorecards-' + pageNumber)
    const cards = page.locator('.tt-scorecard')
    assert.equal(await cards.count(), indices.length)
    for (const [i, index] of indices.entries()) {
      const card = cards.nth(i)
      const match = event.matches[index]
      assert.equal(await card.locator('time').getAttribute('datetime'), new Date(match.start).toISOString())
      assert.equal(await card.locator('.tt-advanced bdi').textContent(), match.winner.name)
      for (const side of [0, 1]) {
        const row = card.locator('tbody tr').nth(side)
        assert.equal(await row.locator('bdi').textContent(), match.players[side].name)
        const points = match.games.map(game => game[side])
        const total = match.games.filter(game => game[side] > game[1 - side]).length
        const columns = Math.max(...indices.map(j => event.matches[j].games.length))
        const blanks = Array(columns - points.length).fill('')
        assert.deepEqual(await row.locator('td').allTextContents(), [...points.map(String), ...blanks, String(total)])
      }
    }
    await button('Next page').click()
  }
  await button('Standings').click()
  await inspect('standings')
  await page.setViewportSize({ width: 390, height: 844 })
  await inspect('portrait')
  const rows = await page.locator('.tt-ranks tbody tr').evaluateAll(rows =>
    rows.map(row => Array.from(row.cells, cell => cell.textContent)))
  assert.deepEqual(rows, event.standings.map(p =>
    [String(p.rank), p.name, String(p.place), '+' + p.award, String(p.points)]))
  await button('Back').click()
  assert.equal(await saved(), event.data)

  // Advance only the saved tour through its public API, then inspect the old final.
  const next = await page.evaluate(async () => {
    const { tourSlot } = await import('/src/tournament/index.ts')
    const slot = tourSlot(localStorage)
    const { tour } = slot.read()
    tour.nextEvent()
    if (slot.write(tour) !== 'saved') throw Error('Could not save next stop')
    return tour.save()
  })
  await page.reload()
  await menu()
  await button('Draw & results').click()
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.locator('button:focus').textContent(), 'Next page')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.locator('button:focus').textContent(), 'Standings')
  await page.keyboard.press('Enter')
  await button('Previous event').click()
  await inspect('previous-event')
  assert.deepEqual(await page.locator('.tt-ranks tbody tr').evaluateAll(trs =>
    trs.map(row => Array.from(row.cells, cell => cell.textContent))), rows)
  await button('Draw & results').click()
  assert.equal(await dialog.getAttribute('aria-label'), 'Final')
  assert.equal(await page.locator('.tt-scorecard .tt-advanced bdi').textContent(), event.matches[6].winner.name)
  await page.keyboard.press('Escape')
  await button('Resume circuit').waitFor()
  assert.equal(await dialog.getAttribute('aria-label'), 'Cinder Arch Masters')
  assert.equal(await saved(), next)
  assert.deepEqual(errors, [])
  console.log('Verified all seven native decisions, all eight standings, preview and saved-state navigation')
} finally {
  await browser?.close()
  await server.close()
}
