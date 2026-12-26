// Feed the native competition.cpp output on stdin. This test uses the
// actual release Wasm and the same decoder and career capture as the app.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import init from '../../../dist/wasm/studio.mjs'

const rows = (await text(process.stdin)).split(/\r?\n/)
const expected = rows.filter(s => s.startsWith('card '))
const decisions = rows.filter(s => s.startsWith('shots ')).map(s => s.slice(6).split(' ').map(Number))
assert.equal(expected.length, 16)
const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom'
})
try {
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { captureScorecard } = await server.ssrLoadModule('/src/career/scorecard.ts')
  const ui = existsSync('src/ui/statistics.ts')
    ? await server.ssrLoadModule('/src/ui/statistics.ts') : null
  const wasm = await init()
  let games = 0, points = 0
  const contactDifferences = []
  for (const [seed, row] of expected.entries()) {
    const [id, tick, shots, pa, pb, sa, sb, wa, wb, a, b, ...scores] = row.slice(5).split(' ').map(Number)
    assert.equal(id, seed)
    const stats = ui && new ui.MatchStatistics()
    const capture = captureScorecard()
    const best = [0, 0]
    let streak = 0, last, result
    let striker, court, bounces, strikes
    const initial = wasm._tt_reset(seed)
    let frame = decode(wasm.HEAPF64, initial)
    while (frame.state.phase !== 'match' && frame.state.tick < tick) {
      const { phase, server, tick: previous } = frame.state
      const serve = phase === 'ready' && server === 0
      const offset = wasm._tt_step(0, 0, 0, 0, .55, 0, +((previous + 1) % 43 === 0), +serve)
      frame = decode(wasm.HEAPF64, offset)
      assert.equal(frame.state.tick, previous + 1)
      for (const event of frame.events) {
        stats?.observe(event, frame.state.score)
        // Independent v1 presentation check. A raw contact can be
        // an obstruction or a dead ball. Wait for both service bounces
        // and the correct landing for every further strike.
        if (event.kind === 'serve') {
          striker = court = event.side
          bounces = strikes = 0
        }
        if (event.kind === 'table' && event.side === court && event.position.y > .76) {
          ++bounces
          court = 1 - court
        }
        if (event.kind === 'paddle' && event.side === striker &&
            (!strikes || bounces === strikes + 1)) {
          ++strikes
          striker = 1 - striker
        }
        if (event.kind === 'point') {
          assert.deepEqual(decisions[points], [seed, event.tick, strikes])
          ++points
          streak = last === event.side ? streak + 1 : 1
          last = event.side
          best[last] = Math.max(best[last], streak)
        }
        if (event.kind === 'game') {
          ++games
          last = undefined
        }
        result = capture(event, frame.state) ?? result
      }
    }
    assert.equal(frame.state.tick, tick)
    assert.equal(frame.state.phase, 'match')
    assert.deepEqual(result.card.flat(), scores)
    assert.deepEqual(best, [a, b])
    if (stats) {
      const summary = stats.read()
      assert.deepEqual(summary.games.flat(), scores)
      assert.deepEqual(summary.players.map(p => p.won), [pa, pb])
      assert.deepEqual(summary.players.map(p => p.services), [sa, sb])
      assert.deepEqual(summary.players.map(p => p.serviceWins), [wa, wb])
      // UI versions which count every paddle contact can overstate a
      // shot count. Keep this diagnostic separate from score parity.
      if (summary.longest !== shots) contactDifferences.push({ seed, shots, ui: summary.longest })
    }
  }
  assert.equal(points, decisions.length)
  const summary = { matches: expected.length, games, points, ui: !!ui, contactDifferences }
  console.log(process.argv.includes('--json') ? JSON.stringify(summary) : summary)
} finally {
  await server.close()
}
