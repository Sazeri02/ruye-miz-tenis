import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import init from '../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_hz(), 240)
assert.equal(game._tt_engine_state_version(), 5)
const features = game._tt_engine_features()
// Optional imports are discovered at compile time. An incremental build
// may retain the old adapter set when a formerly absent header appears.
const header = path => existsSync(new URL('../../native/' + path, import.meta.url))
const hasMotion = header('biomech/locomotion.hpp')
const cpu = header('ai/opponent.hpp')
const ball = header('ball/ball.hpp')
const paddle = ball && header('paddle/paddle.hpp')
const match = paddle && header('match/toss.hpp') && header('match/studio.hpp')
const expectedFeatures = +hasMotion | (+cpu << 1) | (+ball << 2) | (+paddle << 3) | (+match << 4)
assert.equal(features, expectedFeatures,
  'WASM adapter mismatch, expected ' + expectedFeatures + ' from native headers, got ' + features +
  '. Clean native and WASM CMake builds, then rerun npm run release.')
for (const key of ['_tt_reset', '_tt_step', '_tt_engine_replay'])
  assert.equal(typeof game[key], 'function', 'missing v1 export ' + key)

// Copy immediately from the shared scratch packet. Every step can invalidate it.
function read(pointer, tick) {
  assert.equal(pointer % 8, 0)
  const i = pointer / 8
  const memory = game.HEAPF64
  const count = memory[i + 38]
  assert.ok(Number.isInteger(count) && count >= 0 && count <= 16)
  const size = 39 + count * 7
  const frame = memory.slice(i, i + size)
  assert.equal(frame.length, size)
  assert.ok(frame.every(Number.isFinite))
  assert.deepEqual([...frame.slice(0, 3)], [1, 240, tick])
  for (let e = 39; e < frame.length; e += 7) {
    assert.equal(frame[e], tick)
    assert.ok(frame[e + 1] >= 0 && frame[e + 1] <= 8)
    assert.ok(frame[e + 2] === 0 || frame[e + 2] === 1)
    assert.ok(frame[e + 6] >= 0)
  }
  return frame
}

function play() {
  const frames = [read(game._tt_reset(0), 0)]
  for (let t = 1; t <= 1200; t++) {
    const x = t < 121 ? 1 : t === 121 ? NaN : 0
    frames.push(read(game._tt_step(x, 0, Infinity, -Infinity, 0, NaN, 0, 0), t))
  }
  return frames
}
const first = play()
const again = play()
assert.deepEqual(first, again)
const movement = first[120][18] - first[0][18]
if (features & 1) assert.ok(movement > .1)
console.log({ features, deterministicPackets: first.length, movement })

if (features & 16) {
  function serve() {
    const log = []
    read(game._tt_reset(0), 0)
    let peak = 0
    for (let t = 1; t <= 800; ++t) {
      const frame = read(game._tt_step(0, 0, 0, 0, .55, 0, 0, +(t === 1)), t)
      if (t <= 90) peak = Math.max(peak, frame[10])
      for (let i = 39; i < frame.length; i += 7)
        log.push([...frame.slice(i, i + 7)])
    }
    assert.ok(peak >= 1.18)
    assert.deepEqual(log.slice(0, 4).map(e => [e[1], e[2]]), [[4, 0], [0, 0], [1, 0], [1, 1]])
    assert.equal(log.filter(e => e[1] === 5).length, 1)
    return log
  }
  const events = serve()
  assert.deepEqual(events, serve())
  console.log('Serve trace [tick, kind, side]', events.map(e => e.slice(0, 3)))
}

// Replay nonsequentially. Compare every published field and every event,
// including ticks exactly on a checkpoint, while the live pointer is held.
const frames = [read(game._tt_reset(0), 0)]
let live
for (let tick = 1; tick <= 800; ++tick) {
  live = game._tt_step(0, 0, 0, 0, .55, 0, +(tick === 395), +(tick === 1))
  frames.push(read(live, tick))
}
for (const tick of [NaN, Infinity, -1, .1, 801, 2**32])
  assert.equal(game._tt_engine_replay(tick, 1), 0)
for (const alpha of [-1, NaN, Infinity, 1.1])
  assert.equal(game._tt_engine_replay(1, alpha), 0)
for (let i = 0; i <= 800; ++i) {
  const tick = (i * 91) % 801
  const pointer = game._tt_engine_replay(tick, 1)
  assert.ok(pointer && pointer !== live)
  assert.deepEqual(read(pointer, tick), frames[tick])
}
assert.deepEqual(read(live, 800), frames[800])
read(game._tt_step(0, 0, 0, 0, 0, 0, 0, 0), 801)
if (features & 16) {
  const half = read(game._tt_engine_replay(24, .5), 24)
  assert.equal(half[10], (frames[23][10] + frames[24][10]) * .5)
}
console.log('Replay: 801 full packet comparisons, invalid seeks and live continuation passed')

for (let tick = 0; tick <= 800; ++tick) {
  for (const alpha of [0, .25, .5, .75, 1]) {
    const sample = read(game._tt_engine_replay(tick, alpha), tick)
    assert.deepEqual(sample.slice(38), frames[tick].slice(38))
    if (alpha === 1) assert.deepEqual(sample, frames[tick])
  }
}
game._tt_reset(1)
assert.equal(game._tt_engine_replay(800, 1), 0)
assert.equal(read(game._tt_engine_replay(0, 1), 0)[4], 1)
game._tt_reset(0)
assert.equal(read(game._tt_engine_replay(0, 1), 0)[4], 0)
console.log('Replay: 4,005 adjacent and repeated samples, reset and event parity passed')
