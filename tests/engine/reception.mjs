// Independent 576-launch sweep through the release bridge. A response
// counts only if the first surface after the return is the server's half.
// Net clips, lets, wrong-side bounces and misses receive no credit.
import assert from 'node:assert/strict'
import init from '../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_engine_features() & 31, 31)
function receive(seed, depth, aim, trim, charge) {
  game._tt_reset(seed)
  const power = .76*(charge - depth*.25*(depth > 0 ? charge : 1-charge))
  let served = false, contacted = false
  for (let t = 1; t <= 800; ++t) {
    const ptr = t === 1 ? game._tt_step(0,0,aim,depth,power,trim,0,1)
                        : game._tt_step(0,0,0,0,0,0,0,0)
    const i = ptr/8, p = game.HEAPF64
    assert.equal(p[i+2], t)
    for (let n = 0; n < p[i+38]; ++n) {
      const j = i+39+7*n
      const kind = p[j+1], side = p[j+2]
      if (kind === 1 && !served && side === 1) served = true
      else if (kind === 0 && served && side === 1) contacted = true
      else if (kind === 1 && contacted) return side === 0 ? 'clean' : 'short'
      else if (kind === 2) return 'net'
      else if ([3,5,6].includes(kind)) return contacted ? 'out' : 'miss'
    }
  }
  throw Error('unterminated service')
}
for (const start of [0, 200]) {
  let total = 0, clean = 0
  for (const depth of [.88, 0, -.88]) {
    for (const charge of depth ? [.28, .64, 1] : [.28, 1]) {
      const group = { clean: 0, short: 0, net: 0, out: 0, miss: 0 }
      for (const trim of [-1,0,1]) for (const aim of [-.88,0,.88]) {
        for (let seed = start; seed < start+16; seed += 2) {
          ++group[receive(seed, depth, aim, trim, charge)]
          ++total
        }
      }
      console.log(start, depth, charge, group)
      clean += group.clean
    }
  }
  console.log({ start, total, clean })
  assert.equal(total, 576)
  assert.ok(clean >= .8*total)
}
