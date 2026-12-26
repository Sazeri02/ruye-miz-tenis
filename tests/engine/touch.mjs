// Release integration with actual movement, one-tick requests and AI replies.
// The serve counts only after the two legal table impacts in order.
import assert from 'node:assert/strict'
import init from '../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_engine_features() & 31, 31)
let total = 0, landed = 0, returned = 0, clean = 0
for (const x of [-1,0,1]) for (const z of [-1,0,1])
for (const aim of [-.88,0,.88]) for (const spin of [-1,-.75,-.5,-.25,0,.5,1])
for (const power of [.166,.21,.285,.335,.4]) {
  ++total
  game._tt_reset(0)
  let bounces = 0, hit = false
  point: for (let tick = 1; tick <= 1000; ++tick) {
    const moving = tick <= 150
    const i = game._tt_step(moving ? x : 0, moving ? z : 0, aim, .88, power, spin, 0, +(tick === 151))/8
    const p = game.HEAPF64
    assert.equal(p[i+2], tick)
    for (let n = 0; n < p[i+38]; ++n) {
      const j = i+39+7*n
      const kind = p[j+1], side = p[j+2]
      if (kind === 1 && bounces < 2) {
        assert.equal(side, bounces)
        if (++bounces === 2) ++landed
      } else if (kind === 1) {
        if (side === 0 && hit) ++clean
        break point
      } else if (kind === 0 && side === 1 && !hit) {
        ++returned
        hit = true
      } else if ([2,5,6].includes(kind)) break point
    }
  }
}
console.log({ total, landed, returned, clean })
assert.equal(landed, total)
assert.ok(returned > .8*total && clean > .5*total)
