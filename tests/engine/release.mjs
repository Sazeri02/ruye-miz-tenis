import assert from 'node:assert/strict'
import init from '../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_hz(), 240)
assert.equal(game._tt_engine_state_version(), 2)
const features = game._tt_engine_features()
if (!game._tt_step) {
  console.log('Seed bridge exposes only Hz. Testing module feature negotiation only.', features)
  process.exit(0)
}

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
