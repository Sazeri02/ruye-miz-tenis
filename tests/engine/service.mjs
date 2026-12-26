// Use single-tick serve requests after sustained movement. No input repeats.
import assert from 'node:assert/strict'
import init from '../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_engine_features() & 17, 17)
const stats = { trials: 0, struck: 0, landed: 0, maxSetup: 0, maxSpeed: 0, seeks: 0 }
for (const rest of [0, 150]) {
  for (const [x,z] of [[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,1],[-1,1],[1,-1]]) {
    for (const duration of [20, 40, 60, 80, 100, 120, 180, 240]) {
      ++stats.trials
      const request = duration + rest + 1
      let i = game._tt_reset(0)/8
      let release = 0, hit = 0, bounces = 0
      for (let tick=1; tick < request+1200 && bounces < 2; tick++) {
        const prevX = game.HEAPF64[i+18], prevZ = game.HEAPF64[i+20]
        i = game._tt_step(tick <= duration ? x : 0, tick <= duration ? z : 0, 0, 0,
          tick === request ? .55 : 0, 0, 0, +(tick === request))/8
        const p = game.HEAPF64
        assert.equal(p[i+2], tick)
        if (tick >= request && !release && tick%31 === 0) {
          const copy = p.slice(i,i+39)
          const seek = game._tt_engine_replay(tick, 1)/8
          assert.ok(seek)
          assert.deepEqual(p.slice(seek,seek+39), copy)
          ++stats.seeks
        }
        for (let n=0; n<p[i+38]; n++) {
          const at = i+39+n*7
          const kind = p[at+1], side = p[at+2]
          if (kind === 4) {
            assert.equal(release, 0)
            release = tick
            if (x===0 && z===0) assert.equal(release, request)
            const speed = Math.hypot(p[i+18]-prevX,p[i+20]-prevZ)*240
            stats.maxSpeed = Math.max(stats.maxSpeed, speed)
            stats.maxSetup = Math.max(stats.maxSetup,tick-request)
          }
          if (kind === 0 && side === 0) { ++hit; ++stats.struck }
          if (kind === 1 && side === bounces) ++bounces
          assert.notEqual(kind, 5, 'neutral service fault')
        }
      }
      assert.ok(release >= request)
      assert.equal(hit, 1)
      assert.equal(bounces, 2)
      ++stats.landed
    }
  }
}
console.log(stats)
assert.ok(stats.maxSetup < 480 && stats.maxSpeed < .05 && stats.seeks > 0)
