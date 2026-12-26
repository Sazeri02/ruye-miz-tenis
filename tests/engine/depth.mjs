// Integrated release only. Hold every command field except signed world Z
// fixed, and compare physical far-half bounces, including failed attempts.
import assert from 'node:assert/strict'
import init from '../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_engine_features() & 31, 31)
function distance(x, z, spin, power, rally, release = 395) {
  game._tt_reset(0)
  let struck = false
  for (let t = 1; t <= 650; ++t) {
    const swing = rally && t === release
    const aimed = rally ? swing : t === 1
    const i = game._tt_step(0, 0, aimed ? x : 0, aimed ? z : 0,
      aimed ? power : .55, aimed ? spin : 0, +swing, +(t === 1)) / 8
    const p = game.HEAPF64
    assert.equal(p[i + 2], t)
    for (let event = 0; event < p[i + 38]; ++event) {
      const e = i + 39 + 7 * event
      if (p[e + 1] === 0 && p[e + 2] === 0 && (!rally || t >= release)) struck = true
      if (struck && p[e + 1] === 1 && p[e + 2] === 1) return -p[e + 5]
      if (p[e + 1] === 5) return
    }
  }
}

for (const rally of [false, true]) {
  const differences = []
  for (const x of [-.88, 0, .88]) {
    for (const spin of [-.4, 0, .4]) {
      for (const power of [.2, .35, .5, .65, .8]) {
        const deep = distance(x, -.88, spin, power, rally)
        const short = distance(x, .88, spin, power, rally)
        if (deep !== undefined && short !== undefined) differences.push(deep - short)
      }
    }
  }
  const median = differences.sort((a,b) => a-b)[Math.floor(differences.length/2)]
  const deeper = differences.filter(d => d > 0).length
  console.log({ kind: rally ? 'return' : 'serve', pairs: 45, landed: differences.length, deeper, median })
  assert.ok(differences.length >= (rally ? 10 : 36))
  assert.ok(median > .05 && deeper >= .8*differences.length)
}

// A timing sweep distinguishes reachable returns from a paddle that
// silently follows the ball after a deliberately late swing.
function timing(ticks, width, slice, speeds, depth) {
  return ticks.map(tick => {
    let landed = 0
    for (const x of [-width, 0, width]) {
      for (const spin of [-slice, 0, slice]) {
        for (const power of speeds) {
          for (const z of [-depth, depth]) {
            if (distance(x, z, spin, power, true, tick) !== undefined) ++landed
          }
        }
      }
    }
    return landed
  })
}
const sweep = timing([385, 395, 405, 415, 425, 435], .88, .4, [.2, .35, .5, .65, .8], .88)
const heldOut = timing([380, 390, 400, 410], .63, .25, [.25, .38, .45, .60, .75], .70)
console.log('Returns landed per 90 attempts, 385–435 and 380–410 by tens', { sweep, heldOut })
assert.ok(Math.max(...sweep) > 30 && Math.max(...heldOut) > 30)
assert.ok(sweep[5] < 20, 'very late swing should still miss')
