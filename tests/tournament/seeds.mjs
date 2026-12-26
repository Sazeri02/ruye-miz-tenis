// Reproduce any sample with TOURNAMENT_SAMPLE=<printed integer>.
// Each draw plays a real rival fixture twice, on independently loaded engines.
import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const sample = Number(process.env.TOURNAMENT_SAMPLE ?? randomInt(0x100000000))
assert.ok(Number.isInteger(sample) && sample >= 0 && sample <= 0xffffffff)
console.log('TOURNAMENT_SAMPLE=' + sample)

const server = await createServer({ server: { host: '127.0.0.1', port: 4187 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('canvas[data-tick]').waitFor({ timeout: 90_000 })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Tournament', exact: true }).click()
  await page.getByRole('button', { name: 'Start circuit' }).waitFor()
  const rows = await page.evaluate(async state => {
    const { createWorkerTable, fixtureSeed, invitation, Tour } = await import('/src/tournament/index.ts')
    const table = createWorkerTable()
    const results = []
    try {
      for (let i = 0; i < 8; i++) {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0
        const tour = invitation('You', Date.UTC(2027, 0, 1) + state)
        const match = tour.current.next[1]
        if (match.players.some(p => p.id === tour.playerId)) throw Error('Expected a rival pairing')
        const snapshot = tour.save()
        const games = await table.run(match, tour.current.event)
        tour.current.record({ matchId: match.id, games })
        table.release()
        const retry = Tour.load(snapshot)
        const same = retry.current.next.find(row => row.id === match.id)
        const repeat = await table.run(same, retry.current.event)
        retry.current.record({ matchId: same.id, games: repeat })
        if (retry.save() !== tour.save()) throw Error('Changed transcript for ' + match.id)
        results.push({ seed: fixtureSeed(match.id), games })
      }
    } finally {
      table.dispose()
    }
    if (localStorage.getItem('rmt.tournament.v1') !== null) throw Error('Touched the player slot')
    return results
  }, sample)
  const seeds = rows.map(row => row.seed)
  const distinct = new Set(rows.map(row => JSON.stringify(row.games))).size
  console.log({ seeds, distinct, games: rows.reduce((n, row) => n + row.games.length, 0) })
  assert.equal(new Set(seeds).size, rows.length)
  assert.ok(distinct > 1)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
