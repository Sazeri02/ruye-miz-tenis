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
    const { Tournament, createModule } = await import('/src/tournament/index.ts')
    const { fixture, spec } = await import('/tests/tournament/fixture.ts')
    const engine = await loadEngine()
    const module = createModule({})
    const draw = fixture(2, { ...spec, bestOf: 5 })
    let state = engine.reset(0)
    let decisions = 0
    module.bind(draw, draw.next[0].id, 0, () => decisions++, 'court')
    // Real physics, AI and rules. Near-end input serves when ready and never swings.
    for (let i = 0; i < 250000 && state.phase !== 'match'; i++) {
      const packet = engine.step({
        moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0.55, spin: 0,
        swing: false, serve: state.phase === 'ready' && state.server === 0,
      })
      if (packet.state.tick !== state.tick + 1) throw Error('Engine stalled')
      state = packet.state
      for (const event of packet.events) module.event(event, state)
    }
    const loaded = Tournament.load(draw.save())
    return {
      tick: state.tick, phase: state.phase, games: loaded.matches[0].games,
      champion: loaded.champion?.id, decisions, error: module.error,
    }
  })
  console.log(report)
  assert.deepEqual(errors, [])
  assert.equal(report.phase, 'match')
  assert.equal(report.error, null)
  assert.equal(report.decisions, 1)
  assert.ok(report.games.length >= 3 && report.games.length <= 5)
  assert.ok(report.champion)
} finally {
  await browser?.close()
  await server.close()
}
