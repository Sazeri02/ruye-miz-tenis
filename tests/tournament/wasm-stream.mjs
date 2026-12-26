// Optional check with architecture, engine, ball, paddle, motion, AI and match integrated.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4174 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('canvas[data-tick]')
  const report = await page.evaluate(async () => {
    const { loadEngine } = await import('/src/app/engine.ts')
    const { createLoop } = await import('/src/app/loop.ts')
    const { Tour, createModule, beginAppearance } = await import('/src/tournament/index.ts')
    const { field, spec } = await import('/tests/tournament/fixture.ts')
    const engine = await loadEngine()
    const ctx = {}
    const module = createModule(ctx)
    let tour = new Tour('p2', field(2), spec.startsAt, 5)
    const results = []
    let decisions = 0
    for (let seed = 0; seed < 3; seed++) {
      if (seed) tour.nextEvent()
      let loop, terminal
      const controls = {
        input(command, state) {
          command.power = 0.55
          command.serve = state.phase === 'ready' && state.server === 0
        },
        event(event, state) {
          if (event.kind === 'match') terminal = { tick: state.tick, winner: event.side }
        },
      }
      const fixture = await beginAppearance(ctx, tour, request => {
        if (request.bestOf !== 5) throw Error('Unsupported native match length')
        loop = createLoop(engine, [controls, module], seed)
      }, () => decisions++)
      // Drive 240 Hz through the real app loop. The local input serves but never swings.
      for (let frame = 0; frame < 21000 && !terminal; frame++) {
        const step = loop.advance(frame * 50)
        if (step.dropped !== 0) throw Error('Dropped simulation steps')
      }
      if (!terminal || module.error) throw Error(module.error || 'Engine stalled')
      tour = Tour.load(tour.save())
      results.push({
        tick: terminal.tick, games: tour.current.matches[0].games,
        actual: tour.current.champion?.id, expected: fixture.ids[terminal.winner],
      })
    }
    return { results, decisions, complete: tour.complete }
  })
  console.log(JSON.stringify(report))
  assert.deepEqual(errors, [])
  assert.equal(report.complete, true)
  assert.equal(report.decisions, 3)
  for (const match of report.results) {
    assert.ok(match.games.length >= 3 && match.games.length <= 5)
    assert.equal(match.actual, match.expected)
  }
} finally {
  await browser?.close()
  await server.close()
}
