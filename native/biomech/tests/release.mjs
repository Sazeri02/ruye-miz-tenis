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
let peak = 0
let sideTicks = 0
let seeks = 0
for (let run = 0; run < 2; ++run) {
  const initial = game._tt_reset(0)
  assert.deepEqual(read(initial, 0), start)
  // Exercise both sideline approaches with the same deterministic drive.
  const sign = run ? -1 : 1
  // Reverse input, not handedness. Read the ready grip after the
  // first idle step because some engines initialize it on that tick.
  const ready = game._tt_step(0, 0, 0, 0, 0, 0, 0, 0) / 8
  const grip = game.HEAPF64[ready + 21] - game.HEAPF64[ready + 18]
  assert.deepEqual(read(game._tt_reset(0), 0), start)
  const args = [...start, sign, grip].map(String)
  const trace = execFileSync('build/biomech/trace', args, { encoding: 'utf8' })
    .trim().split('\n').map(row => row.split(' ').map(Number))
  assert.equal(trace.length, 3600)
  trace.forEach(([mx, mz, swing, x, z], index) => {
    const [px, pz] = read(game._tt_step(mx, mz, 0, 0, 0, 0, swing, 0), index + 1)
    const error = Math.hypot(px - x, pz - z)
    if (pz < 1.61) {
      ++sideTicks
      assert.ok(Math.abs(px) >= 1.0025 && pz >= .55)
    }
    assert.ok(error < 1e-9, 'Movement mismatch on tick ' + (index + 1) + ' by ' + error + ' m')
    if (index === 3059 || index === 3599) {
      const goalX = (index === 3059 ? sign : -sign) * 1.0025
      assert.ok(Math.hypot(px - goalX, pz - .65) < .005, 'Missed assisted sideline approach')
    }
    peak = Math.max(peak, error)
    if (!game._tt_engine_replay || index % 240 !== 239) return
    // Seek backwards over every block, alternating tick and half-tick
    // samples. Interpolated roots must respect the same corner clearance.
    for (let offset = 0; offset < 240; ++offset) {
      const tick = index + 1 - offset
      const alpha = offset % 2 ? .5 : 1
      const [rx, rz] = read(game._tt_engine_replay(tick, alpha), tick)
      const [, , , x1, z1] = trace[tick - 1]
      const [x0, z0] = tick === 1 ? start : trace[tick - 2].slice(3)
      const predictedX = x0 + (x1 - x0) * alpha
      const predictedZ = z0 + (z1 - z0) * alpha
      assert.ok(Math.hypot(rx - predictedX, rz - predictedZ) < 1e-9)
      assert.ok(rz >= 1.61 || Math.abs(rx) >= 1.0025)
      ++seeks
    }
  })
}
assert.ok(sideTicks > 0)
console.log({ releaseTicks: 7200, peakErrorMetres: peak, sideTicks, seeks })
