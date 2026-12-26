import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import init from '../../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_hz(), 240)
assert.ok(game._tt_engine_features?.() & 1, 'Release requires the engine movement adapter')
function read(pointer, tick) {
  const i = pointer / Float64Array.BYTES_PER_ELEMENT
  const p = game.HEAPF64
  assert.equal(p[i], 1, 'Expected packet ABI v1')
  assert.equal(p[i + 2], tick)
  assert.equal(p[i + 19], 0, 'Root left floor plane')
  return [p[i + 18], p[i + 20]]
}

const start = read(game._tt_reset(0), 0)
const trace = execFileSync('build/biomech/trace', start.map(String), { encoding: 'utf8' })
  .trim().split('\n').map(row => row.split(' ').map(Number))
assert.equal(trace.length, 3600)
let peak = 0
for (let run = 0; run < 2; ++run) {
  assert.deepEqual(read(game._tt_reset(0), 0), start)
  trace.forEach(([mx, mz, swing, x, z], index) => {
    const [px, pz] = read(game._tt_step(mx, mz, 0, 0, 0, 0, swing, 0), index + 1)
    const error = Math.hypot(px - x, pz - z)
    assert.ok(error < 1e-9, 'Movement mismatch on tick ' + (index + 1) + ' by ' + error + ' m')
    peak = Math.max(peak, error)
  })
}
console.log('Two 3600-tick release replays, peak native position error (m)', peak)
