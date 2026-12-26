// Pipe replies.cpp --trace into this after npm run release.
import assert from 'node:assert/strict'
import { text } from 'node:stream/consumers'
import { loadModules } from './release_modules.mjs'
import init from '../../../dist/wasm/studio.mjs'

const rows = (await text(process.stdin)).split(/\r?\n/).filter(s => s.startsWith('reply '))
const commands = new Set([0, 395, 370, 380, 390, 400, 410, 420, 430, 440, 450])
assert.equal(rows.length, 64 * commands.size)
const server = await loadModules()
try {
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const wasm = await init()
  const seen = new Set()
  let ticks = 0, received = 0, replied = 0, landed = 0
  for (const row of rows) {
    const [seed, swing, hit, own, other, receive, bounce, third, landing, end, winner] =
      row.slice(6).split(' ').map(Number)
    const key = seed + '/' + swing
    assert(seed % 2 === 0 && seed >= 0 && seed < 128 && commands.has(swing) && !seen.has(key), key)
    seen.add(key)
    assert(Number.isInteger(end) && end > 0 && end <= 8 * wasm._tt_hz(), key)
    const start = decode(wasm.HEAPF64, wasm._tt_reset(seed))
    assert.equal(start.state.server, 0)
    const events = []
    let frame = start
    for (let tick = 1; tick <= end; ++tick) {
      const ptr = wasm._tt_step(0, 0, 0, 0, .55, 0, +(tick === swing), +(tick === 1))
      frame = decode(wasm.HEAPF64, ptr)
      assert.equal(frame.state.tick, tick, key)
      events.push(...frame.events)
    }
    ticks += end
    const awards = events.filter(e => e.kind === 'point' || e.kind === 'let')
    assert.equal(awards.length, 1, key)
    assert.equal(awards[0].tick, end, key)
    assert.equal(awards[0].kind, winner === 2 ? 'let' : 'point', key)
    if (winner !== 2) assert.equal(awards[0].side, winner, key)
    assert.deepEqual(frame.state.score, winner === 2 ? [0, 0] : [1 - winner, winner], key)
    let cursor = 0
    const contact = (tick, kind, side) => {
      if (!tick) return
      while (cursor < events.length) {
        const e = events[cursor++]
        if (e.tick === tick && e.kind === kind && e.side === side) return
      }
      assert.fail(key + ' missing ' + kind + ' at ' + tick)
    }
    contact(1, 'serve', 0)
    contact(hit, 'paddle', 0)
    contact(own, 'table', 0)
    contact(other, 'table', 1)
    contact(receive, 'paddle', 1)
    contact(bounce, 'table', 0)
    contact(third, 'paddle', 0)
    contact(landing, 'table', 1)
    received += +(bounce > 0)
    replied += +(third > 0)
    landed += +(landing > 0)
  }
  console.log(JSON.stringify({ cases: seen.size, ticks, received, replied, landed }))
} finally {
  await server.close()
}
