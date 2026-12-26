// Inspect grip recovery in the actual v1 packet stream. Measure displacement
// relative to moving feet so footwork cannot hide a blade discontinuity.
import assert from 'node:assert/strict'
import init from '../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_engine_features() & 16, 16)
const copy = ptr => game.HEAPF64.slice(ptr/8, ptr/8 + 39)
const stats = { transitions: 0, jumps: 0, peakStep: 0, peakDegrees: 0, readyStep: 0, seeks: 0 }
for (let seed = 0; seed < 8; seed++) {
  let s = copy(game._tt_reset(seed))
  for (let t = 1; t <= 12000 && s[3] !== 4; ++t) {
    const a = s
    s = copy(game._tt_step(0, 0, (seed%3-1)*.25, -.25, .5, .1,
      +(t%80 === 66), +(s[3] === 0 && s[4] === 0)))
    assert.equal(s[2], t)
    if (a[3] !== 2 && a[3] !== 3) continue
    if (s[3] === 0) ++stats.transitions
    if (t % 79 === 0) {
      assert.deepEqual(copy(game._tt_engine_replay(t, 1)), s)
      ++stats.seeks
    }
    for (const p of [18, 28]) {
      const delta = i => (s[i+3] - s[i]) - (a[i+3] - a[i])
      const dist = Math.hypot(delta(p), delta(p+1), delta(p+2))
      let dot = 0
      for (let i = p+6; i < p+10; ++i) dot += a[i]*s[i]
      const angle = 2 * Math.acos(Math.min(1, Math.abs(dot))) * 180 / Math.PI
      stats.peakDegrees = Math.max(stats.peakDegrees, angle)
      stats.peakStep = Math.max(stats.peakStep, dist)
      if (s[3] === 0) {
        if (dist > .02) ++stats.jumps
        stats.readyStep = Math.max(stats.readyStep, dist)
      }
    }
  }
}
console.log('Recovery at 240 Hz', stats)
assert.ok(stats.transitions > 0 && stats.seeks > 0)
assert.ok(stats.peakStep < .02 && stats.peakDegrees < 1)
assert.ok(stats.readyStep < 1e-8)
