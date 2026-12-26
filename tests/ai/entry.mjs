// Optional end-to-end check for a release built with the engine and peers.
import assert from 'node:assert/strict'
import createStudio from '../../public/wasm/studio.mjs'
const w = await createStudio()
assert.equal(w._tt_engine_features() & 31, 31)
const release = new Set()
let landed = 0
for (let seed = 1; seed < 512; seed += 2) {
  w._tt_reset(seed)
  let served = false
  for (let tick = 1; tick <= 900; tick++) {
    const offset = w._tt_step(0, 0, 0, 0, 0, 0, 0, 0) / 8
    const state = w.HEAPF64
    assert.equal(state[offset], 1)
    assert.equal(state[offset+2], tick)
    let second = false
    for (let i = 0; i < state[offset+38]; i++) {
      const item = offset + 39 + i*7
      const kind = state[item+1], side = state[item+2]
      if (kind === 4) {
        assert.equal(side, 1)
        assert.equal(served, false)
        served = true
        release.add(tick)
      }
      if (kind === 1 && side === 0) second = true
    }
    if (second) { landed++; break }
    if (state[offset+3] >= 2) break
  }
  assert.ok(served)
}
console.log('256 production CPU services', { landed, releaseTicks: release.size })
assert.ok(landed >= 240 && release.size >= 40)
