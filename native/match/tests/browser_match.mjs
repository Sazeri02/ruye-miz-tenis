// Full keyboard entry, using only the published UI. Human side serves
// when prompted and deliberately does not swing at returns. Track the
// score independently of the winner, elapsed time or number of games.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const app = await preview({ preview: { host: '127.0.0.1', port: 4196 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(app.resolvedUrls.local[0])
  const board = page.getByRole('region', { name: 'Scoreboard' })
  await board.waitFor({ timeout: 45000 })
  const names = await board.locator('.tt-name').allTextContents()
  const labels = []
  const services = [0, 0], serviceWins = [0, 0], wonPoints = [0, 0]
  const games = [0, 0], points = [0, 0], card = []
  let tick = 0, serves = 0, attempts = 0, retries = 0, awards = 0
  const same = (a, b) => a[0] === b[0] && a[1] === b[1]
  const capture = async tag => {
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + tag + '.png' })
  }
  while (Math.max(...games) < 3) {
    const handle = await page.waitForFunction(({ points, games, tick }) => {
      const rows = [...document.querySelectorAll('.tt-board .tt-row')]
      const canvas = document.querySelector('canvas[data-presented]')
      if (rows.length !== 2 || !canvas || canvas.hasAttribute('aria-busy')) return
      const frame = {
        tick: Number(canvas.dataset.tick),
        points: rows.map(row => Number(row.querySelector('.tt-points').textContent)),
        games: rows.map(row => Number(row.querySelector('.tt-games').textContent)),
        server: rows.findIndex(row => row.classList.contains('tt-serving')),
        status: document.querySelector('.tt-stakes').textContent,
        banner: document.querySelector('.tt-flash').textContent,
        game: document.querySelector('.tt-board .tt-game').textContent,
        ready: !!document.querySelector('.tt-cue').textContent
      }
      if (frame.ready || frame.tick > tick + 3600 ||
          frame.points.some((value, i) => value !== points[i]) ||
          frame.games.some((value, i) => value !== games[i])) return frame
    }, { points, games, tick }, { timeout: 150000 })
    const frame = await handle.jsonValue()
    await handle.dispose()
    assert(frame.tick > tick && frame.tick <= tick + 3600, JSON.stringify(frame))
    tick = frame.tick
    const total = points[0] + points[1]
    const nextServer = (games[0] + games[1] + (total < 20 ? Math.floor(total / 2) : total)) % 2
    if (same(frame.points, points) && same(frame.games, games)) {
      assert(frame.ready && frame.server === 0 && nextServer === 0)
      ++attempts
      await page.keyboard.press('Space')
      const response = await page.waitForFunction(t => {
        const now = Number(document.querySelector('canvas[data-tick]').dataset.tick)
        if (!document.querySelector('.tt-cue').textContent) return 'started'
        if (now - t > 180) return 'dropped'
      }, tick, { timeout: 45000 })
      if (await response.jsonValue() === 'started') {
        ++serves
        retries = 0
      } else {
        console.warn('Dropped Space', tick)
        assert(++retries <= 2)
      }
      await response.dispose()
      continue
    }
    const winner = frame.points[0] > points[0] ? 0 : 1
    ++services[nextServer]
    if (winner === nextServer) ++serviceWins[winner]
    ++wonPoints[winner]
    ++points[winner]
    ++awards
    assert.deepEqual(frame.points, points)
    const won = points[winner] >= 11 && points[winner] >= points[1 - winner] + 2
    if (won) ++games[winner]
    assert.deepEqual(frame.games, games)
    console.log(JSON.stringify(frame))
    const final = games[winner] === 3
    assert.equal(frame.game, 'Game ' + String(card.length + 1).padStart(2, '0'))
    assert.equal(frame.banner, final ? names[winner] + ' wins' :
      (won ? 'Game · ' : 'Point · ') + names[winner])
    if (won) {
      assert.equal(frame.status, games[winner] === 3 ? 'Final' : 'Game over')
      card.push([...points])
      points.fill(0)
      await capture('game-' + card.length)
      if (games[winner] < 3) {
        await page.waitForFunction(() => [...document.querySelectorAll('.tt-board .tt-points')]
          .every(n => n.textContent === '0'), undefined, { timeout: 90000 })
      }
    } else {
      const n = total + 1
      assert.equal(frame.server, (games[0] + games[1] + (n < 20 ? Math.floor(n / 2) : n)) % 2)
      const leader = points[0] > points[1] ? 0 : 1
      const expected = points[leader] < 10 ? '' : points[0] === points[1] ? 'Deuce'
        : games[leader] === 2 ? 'Match point' : 'Game point'
      if (frame.status !== expected) labels.push({ tick, actual: frame.status, expected })
      if (expected === 'Game point' && !card.length) await capture('game-point')
      if (expected === 'Match point') await capture('match-point')
    }
  }
  // The result modal makes the underlying live region inert.
  const dialog = page.getByRole('dialog')
  await dialog.waitFor({ timeout: 30000 })
  const champion = games.indexOf(3)
  assert.equal(await dialog.locator('h2').textContent(), names[champion] + ' wins')
  const table = dialog.getByRole('table', { name: 'Match score' })
  for (const side of [0, 1]) {
    assert.deepEqual(await table.locator('tbody tr').nth(side).locator('th, td').allTextContents(),
      [names[side], String(games[side]), String(card.at(-1)[side])])
  }
  await dialog.getByRole('button', { name: 'Match stats' }).click()
  const summary = dialog.locator('.tt-breakdown tbody tr')
  assert.deepEqual(await summary.nth(0).locator('td').allTextContents(), wonPoints.map(String))
  assert.deepEqual(await summary.nth(1).locator('td').allTextContents(),
    services.map((n, i) => n ? serviceWins[i] + '/' + n : '—'))
  for (const [index, line] of card.entries()) {
    if (index && !(index % 3)) await dialog.getByRole('button', { name: 'More games' }).click()
    const row = dialog.locator('.tt-result-row').nth(index % 3)
    assert.deepEqual(await row.locator('span, bdi, strong').allTextContents(), [
      'G' + (index + 1), names[line[0] > line[1] ? 0 : 1], Math.max(...line) + '–' + Math.min(...line)
    ])
  }
  await capture('stats')
  assert.deepEqual(errors, [])
  console.log({ tick, card, games, awards, serves, dropped: attempts - serves, labels })
  // Keep the full scorecard even if the default UI omitted the format.
  if (process.argv.includes('--strict-labels')) assert.deepEqual(labels, [], 'Incorrect stakes in the singles scoreboard')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser?.close()
  await app.close()
}
