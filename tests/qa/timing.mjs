import { summary } from './intervals.mjs'
// Isolate a human return in the full release, with the original neutral
// command from tests/engine/rally.cpp. Every attempt starts with a fresh reset.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const { default: init } = await import(pathToFileURL('dist/wasm/studio.mjs'))
const game = await init()
assert.equal(game._tt_hz(), 240)
assert.equal(game._tt_engine_features() & 31, 31)

function probe(seed, edge, input) {
  const trial = { seed, edge, serve: null, reply: null, bounce: null, hit: null, result: null }
  const message = JSON.stringify({ seed, edge })
  const reset = game._tt_reset(seed) / 8
  assert.equal(game.HEAPF64[reset + 2], 0)
  assert.equal(game.HEAPF64[reset + 4], 0)
  let phase = 0
  for (let t = 1; t <= 1200; ++t) {
    const c = input ? input(t, phase ? 'rally' : 'ready') : [0, 0, 0, 0, .55, 0, +(t === edge), +(t === 1)]
    const i = game._tt_step(...c) / 8
    const data = game.HEAPF64
    assert.equal(data[i + 2], t, message)
    phase = data[i + 3]
    const count = data[i + 38]
    assert.ok(Number.isInteger(count) && count >= 0 && count <= 16, message)
    for (let j = 0; j < count; ++j) {
      const at = i + 39 + 7 * j
      assert.equal(data[at], t, message)
      const kind = data[at + 1], side = data[at + 2]
      if (kind === 0) {
        if (side === 1) {
          if (trial.hit) {
            if (trial.result) return trial
            // A paddle behind the end line can collect an already long ball.
            // Preserve the umpire decision in this packet before classifying.
            trial.collection = { tick: t, z: data[at + 5] }
            continue
          }
          trial.reply = t
        } else if (!trial.serve) trial.serve = t
        else {
          assert.ok(trial.reply && t >= edge && !trial.hit, message)
          trial.hit = t
        }
      }
      if (trial.reply && !trial.hit && !trial.bounce && kind === 1 && side === 0) {
        trial.bounce = { tick: t, z: data[at + 5] }
      }
      if (trial.hit && !trial.result && kind >= 1 && kind <= 3) {
        trial.result = kind === 1 ? (side === 1 ? 'clean' : 'own') : kind === 2 ? 'net' : 'floor'
      }
      if (kind === 5 || kind === 6) {
        if (trial.collection) {
          trial.awarded = side
          trial.result = 'collected'
        } else if (trial.hit && !trial.result) trial.result = 'decision'
        return trial
      }
    }
    if (trial.collection) assert.fail('No ruling on collection ' + message)
  }
  assert.fail('Unresolved return ' + message)
}

const trial = probe(0, 395)
console.log(JSON.stringify(trial))
if (process.argv.includes('--sweep')) {
  const rows = []
  for (let edge = trial.reply + 1; edge <= 650; ++edge) rows.push(probe(0, edge))
  console.log(JSON.stringify(summary(rows)))
}
if (process.argv.includes('--keyboard')) {
  const { keyboard } = await import('./strokes.mjs')
  const keys = await keyboard()
  for (const key of ['KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyI']) {
    const baseline = probe(0, Infinity, keys(key, Infinity))
    assert.ok(baseline.reply && baseline.bounce, 'no playable opening for ' + key)
    const rows = []
    for (let edge = baseline.reply + 7; edge <= 650; ++edge) rows.push(probe(0, edge, keys(key, edge)))
    const collected = rows.filter(t => t.collection)
    console.log(JSON.stringify({ key, collected, reply: baseline.reply, bounce: baseline.bounce, ...summary(rows) }))
  }
}
assert.ok(trial.hit && trial.hit <= 650, 'No human contact from tick 395 by tick 650')
