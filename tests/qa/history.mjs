// Stress history rollover while a second, untouched WASM instance remains live.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const { default: init } = await import(pathToFileURL('dist/wasm/studio.mjs'))
const [observed, control] = await Promise.all([init(), init()])
assert.notEqual(observed.HEAPF64.buffer, control.HEAPF64.buffer)
assert.equal(typeof observed._tt_engine_replay, 'function', 'build the engine with instant replay')
const hz = observed._tt_hz()
assert.equal(hz, 240)
const capacity = 8 * hz
const history = new Map()
let comparisons = 0, misses = 0, events = 0, points = 0

function read(engine, pointer) {
  assert.ok(pointer > 0 && pointer % 8 === 0)
  const start = pointer / 8
  const count = engine.HEAPF64[start + 38]
  assert.ok(Number.isInteger(count) && count >= 0 && count <= 16)
  return engine.HEAPF64.slice(start, start + 39 + count * 7)
}

function seek(tick) {
  const pointer = observed._tt_engine_replay(tick, 1)
  if (!history.has(tick)) {
    assert.equal(pointer, 0, 'stale or future frame ' + tick)
    misses++
    return
  }
  const packet = read(observed, pointer)
  assert.deepEqual(packet, history.get(tick), 'incorrect replay at tick ' + tick)
  comparisons++
}

for (const seed of [0, 1]) {
  const reset = observed._tt_reset(seed)
  const initial = read(control, control._tt_reset(seed))
  assert.deepEqual(read(observed, reset), initial)
  history.clear()
  history.set(0, initial)
  seek(0)
  seek(1)
  for (let tick = 1; tick <= 3 * capacity + 37; tick++) {
    const input = [0, 0, Math.sin(tick * .007), -.55, .61, .12, +(tick % 94 === 1), +(tick % 200 === 1)]
    const live = observed._tt_step(...input)
    const expected = read(control, control._tt_step(...input))
    assert.equal(expected[2], tick)
    history.set(tick, expected)
    history.delete(tick - capacity - 1)
    events += expected[38]
    for (let i = 40; i < expected.length; i += 7) points += +(expected[i] === 5)
    if (tick >= capacity) {
      seek(tick - capacity)
      seek(tick - capacity - 1)
    }
    if (tick % 29 === 0 || expected[38]) {
      seek(tick)
      seek(tick + 1)
      const delayed = Math.max(0, tick - 91)
      seek(delayed)
      const interpolated = read(observed, observed._tt_engine_replay(delayed, .5))
      assert.ok(interpolated.every(Number.isFinite))
      assert.deepEqual(interpolated.slice(38), history.get(delayed).slice(38))
    }
    assert.deepEqual(read(observed, live), expected, 'seek changed live output at ' + tick)
  }
}
assert.ok(points > 0, 'no point boundary covered')
console.log({ capacity, comparisons, misses, events, points, liveTicks: 2 * (3 * capacity + 37) })
