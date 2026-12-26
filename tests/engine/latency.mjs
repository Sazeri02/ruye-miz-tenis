// Local measurements only. Avoid hardware-dependent timing gates in CI.
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import init from '../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_engine_features() & 31, 31, 'build all five native peer modules')
function sample(name, work) {
  const runs = []
  for (let i = 0; i < 6000; ++i) {
    const start = performance.now()
    const pointer = work(i)
    const time = performance.now() - start
    assert.ok(pointer)
    if (i >= 1000) runs.push(time * 1000)
  }
  runs.sort((a,b) => a-b)
  const percentile = p => +runs[Math.floor(runs.length * p)].toFixed(2)
  console.log(name, { unit: 'µs', median: percentile(.5), p95: percentile(.95), p99: percentile(.99) })
}
game._tt_reset(0)
sample('step', i => {
  if (i % 600 === 0) game._tt_reset(0)
  return game._tt_step(0,0,0,0,.55,0,+(i%600 === 394),+(i%600 === 0))
})
sample('random access', i => game._tt_engine_replay((i * 127) % 600 + 1, 1))
sample('adjacent samples', i => game._tt_engine_replay(i % 600 + 1, 1))
sample('slow motion', i => game._tt_engine_replay(Math.floor(i/4) % 600 + 1, i%4 * .25))
