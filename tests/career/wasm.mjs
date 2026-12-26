// Optional integrated regression. Requires the architecture host, a gameplay
// Emscripten build and Chromium. Uses only the normal public browser modules.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5186 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(server.resolvedUrls.local[0])
  let prior
  for (let seed = 0; seed < 3; seed++) {
    if (seed) await page.reload()
    await page.waitForSelector('canvas[data-tick]')
    const report = await page.evaluate(async seed => {
      const { careerFor, launchCareerMatch } = await import('/src/career/index.ts')
      const { loadEngine } = await import('/src/app/engine.ts')
      const { createLoop } = await import('/src/app/loop.ts')
      const root = document.getElementById('app')
      const career = careerFor(root)
      const before = career.state ? career.backup() : null
      if (!career.state) career.start({ name: 'Min', style: 'control', hand: 'left' })
      if (career.state.sessions) {
        career.train('power')
        career.train('rest')
      }
      // Step a separate engine synchronously. The live host cannot interleave
      // callbacks during the accelerated run. Never inject scores or contacts.
      const engine = await loadEngine()
      let terminal, games = 0, serves = 0
      const player = {
        input(command, state) {
          command.power = 0.55
          command.serve = state.phase === 'ready' && state.server === 0
          if (command.serve) serves++
        },
        event(event, state) {
          if (event.kind === 'game') games++
          if (event.kind === 'match') terminal = { tick: event.tick, side: event.side, games: [...state.games] }
        }
      }
      const loop = createLoop(engine, [player, career], seed)
      const fixture = launchCareerMatch(root, loop)
      for (let frame = 0; !terminal && frame < 24000; frame++) {
        if (loop.advance(frame * 50).dropped) throw Error('Dropped simulation step')
      }
      if (!terminal || career.scoringError) throw Error(career.scoringError || 'Match unfinished')
      const result = career.state.results.at(-1)
      return {
        before, after: career.backup(), fixture: fixture.id, result, games, terminal,
        serves, count: career.state.wins + career.state.losses, status: career.status
      }
    }, seed)
    if (seed) assert.equal(report.before, prior)
    prior = report.after
    assert.equal(report.status, 'saved')
    assert.equal(report.count, seed + 1)
    assert.equal(report.result.id, report.fixture)
    assert.equal(report.result.card.length, report.games)
    assert.equal(report.result.won, report.terminal.side === 0)
    assert.deepEqual(report.result.games, report.terminal.games)
    assert.ok(report.serves > 0)
    console.log(report.fixture, report.terminal, report.result.card)
  }
  await page.reload()
  await page.waitForSelector('canvas[data-tick]')
  const final = await page.evaluate(async () => {
    const { careerFor } = await import('/src/career/index.ts')
    return careerFor(document.getElementById('app')).backup()
  })
  assert.equal(final, prior)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
