import assert from 'node:assert/strict'

// Store the complete public v1 packet, including the event batch. Every
// step and replay lookup can invalidate the engine's scratch pointer.
const header = 39, eventSize = 7, capacity = header + 16 * eventSize

export function scoreHistory(wasm) {
  const span = 8 * wasm._tt_hz()
  const size = span + 1
  const ring = new Float64Array(size * capacity)
  const offset = tick => (tick % size) * capacity
  const totals = { seeks: 0, expired: 0, resets: 0, crossings: 0, contacts: 0, unavailable: 0 }
  const packet = pointer => {
    assert(pointer > 0 && pointer % 8 === 0)
    const start = pointer / 8
    const memory = wasm.HEAPF64
    const n = memory[start + header - 1]
    assert(Number.isInteger(n) && n >= 0 && n <= 16)
    return memory.subarray(start, start + header + eventSize * n)
  }
  const compare = tick => {
    const start = offset(tick)
    const n = ring[start + header - 1]
    const expected = ring.subarray(start, start + header + eventSize * n)
    assert.equal(expected[2], tick)
    const actual = packet(wasm._tt_engine_replay(tick, 1))
    assert.deepEqual(actual, expected, 'Replay packet at tick ' + tick)
    ++totals.seeks
  }
  return {
    totals,
    record(pointer, tick) {
      const view = packet(pointer)
      assert.equal(view[2], tick)
      ring.set(view, offset(tick))
      if (tick === 0) {
        ++totals.resets
        compare(0)
        assert.equal(wasm._tt_engine_replay(1, 1), 0)
      }
    },
    contact(tick, award) {
      assert(tick <= award)
      if (tick < award - span) {
        assert.equal(wasm._tt_engine_replay(tick, 1), 0)
        ++totals.unavailable
      } else {
        compare(tick)
        ++totals.contacts
      }
    },
    inspect(tick, changedGame) {
      if (changedGame) ++totals.crossings
      const first = Math.max(0, tick - span)
      for (const t of [tick, first, tick - 1,
        Math.max(0, tick - (changedGame ? 2 : 1) * wasm._tt_hz()), tick]) compare(t)
      if (first > 0) {
        assert.equal(wasm._tt_engine_replay(first - 1, 1), 0)
        ++totals.expired
      }
    }
  }
}
