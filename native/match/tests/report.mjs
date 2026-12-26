// Feed the native competition.cpp output on stdin. This test uses the
// actual release Wasm and the same decoder and career capture as the app.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import init from '../../../dist/wasm/studio.mjs'

const expected = readFileSync(0, 'utf8').split(/\r?\n/).filter(s => s.startsWith('card '))
assert.equal(expected.length, 16)
const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom'
})
try {
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { captureScorecard } = await server.ssrLoadModule('/src/career/scorecard.ts')
  const wasm = await init()
  let games = 0, points = 0
  for (const [seed, row] of expected.entries()) {
    const [id, tick, a, b, ...scores] = row.slice(5).split(' ').map(Number)
    assert.equal(id, seed)
    const capture = captureScorecard()
    const best = [0, 0]
    let streak = 0, last, result
    const initial = wasm._tt_reset(seed)
    let frame = decode(wasm.HEAPF64, initial)
    while (frame.state.phase !== 'match' && frame.state.tick < tick) {
      const { phase, server, tick: previous } = frame.state
      const serve = phase === 'ready' && server === 0
      const offset = wasm._tt_step(0, 0, 0, 0, .55, 0, +((previous + 1) % 43 === 0), +serve)
      frame = decode(wasm.HEAPF64, offset)
      assert.equal(frame.state.tick, previous + 1)
      for (const event of frame.events) {
        if (event.kind === 'point') {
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
  }
  console.log({ matches: expected.length, games, points })
} finally {
  await server.close()
}
