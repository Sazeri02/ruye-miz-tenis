// Mixed starts in the release bridge. Bias toward the stick limits and
// capture the exact command for any failure. No pre-positioned athletes.
import assert from 'node:assert/strict'
import init from '../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_engine_features() & 31, 31)
const count = process.argv.includes('--full') ? 10000 : 1000

for (const seed of [345678, 923821]) {
  let word = seed
  const sample = () => ((word = (Math.imul(word, 1664525) + 1013904223) >>> 0) / 2**32)
  const axis = () => 2*sample()-1
  const stick = (v = axis()) => sample() < .4 ? Math.sign(v) : v
  let neutral = 0, landed = 0, signed = 0
  for (let trial = 0; trial < count; ++trial) {
    const x = stick(), z = stick(), duration = Math.floor(sample()*210)
    const aim = stick(), depth = stick(), spin = trial % 11 === 0 ? 0 : axis(), power = sample()
    const context = JSON.stringify({seed,trial,x,z,duration,aim,depth,spin,power})
    game._tt_reset(2*trial + 9000)
    let bounces = 0, hits = 0
    for (let t = 0; t < duration+1100 && bounces < 2; ++t) {
      const i = game._tt_step(t < duration ? x : 0, t < duration ? z : 0,
        aim, depth, power, spin, 0, +(t === duration))/8
      const p = game.HEAPF64
      assert.equal(p[i+2], t+1, context)
      for (let j = 0; j < p[i+38]; ++j) {
        const e = i+39+7*j, kind = p[e+1], side = p[e+2]
        if (kind === 0) {
          assert.equal(side, 0, context)
          ++hits
          if (spin) {
            assert.ok(p[i+15]*spin < 0, context)
            ++signed
          } else neutral = Math.max(neutral, Math.abs(p[i+15]))
        } else if (kind === 1) {
          assert.equal(side, bounces++, context)
        } else assert.equal(kind, 4, context)
      }
    }
    assert.equal(hits, 1, context)
    assert.equal(bounces, 2, context)
    ++landed
  }
  console.log({seed, count, landed, signed, neutral})
  assert.ok(neutral < .0001)
}
