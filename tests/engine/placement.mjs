// Check side-to-side control under identical footwork, spin and power.
// Count a success only after a first and second bounce on the proper ends.
import assert from 'node:assert/strict'
import init from '../../dist/wasm/studio.mjs'
const game = await init()
assert.equal(game._tt_engine_features() & 17, 17)

function deliver(x, z, aim, depth, power, spin) {
  game._tt_reset(0)
  let bounces = 0
  for (let tick = 1; tick <= 1500; ++tick) {
    const move = tick <= 150
    const i = game._tt_step(move ? x : 0, move ? z : 0, aim, depth, power, spin, 0, +(tick === 151))/8
    const p = game.HEAPF64
    assert.equal(p[i+2], tick)
    for (let n = 0; n < p[i+38]; ++n) {
      const j = i+39+7*n
      if (p[j+1] === 1 && p[j+2] === bounces) {
        if (++bounces === 2) return p[j+3]
      }
      if (p[j+1] === 5 || p[j+1] === 6) return
    }
  }
  throw Error('service timeout')
}

let ordered = 0, groups = 0
const landed = []
for (const x of [-1,0,1]) for (const z of [-1,0,1]) {
  for (const depth of [-.7,0,.7]) for (const spin of [-.4,0,.4]) {
    for (const power of [.25,.55,.9]) {
      ++groups
      const placements = [-.85,0,.85].map(aim => deliver(x, z, aim, depth, power, spin))
      landed.push(...placements.filter(Number.isFinite))
      const [left, centre, right] = placements
      if (left < centre && centre < right) ++ordered
    }
  }
}
console.log({ groups, ordered, landed: landed.length, min: Math.min(...landed), max: Math.max(...landed) })
assert.ok(ordered >= .95*groups)
assert.ok(Math.min(...landed) < -.65 && Math.max(...landed) > .65)
