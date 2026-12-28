import { expect, test } from 'vitest'
import { decode } from '../../src/app/engine'
import { createLoop } from '../../src/app/loop'
import { HZ, type Snapshot, type StudioEvent } from '../../src/contracts'

// Distinct values at each v1 offset expose swapped axes or a missed quaternion
// component. Poison the surrounding heap so an over-read cannot look valid.
const start = 5
const offset = start * Float64Array.BYTES_PER_ELEMENT
const tick = 0xffffffff
const kinds = ['paddle', 'table', 'net', 'floor', 'serve', 'point', 'let', 'game', 'match']

function packet() {
  const data = new Float64Array(start + 39 + 7 * 16 + 1).fill(NaN)
  data.set([1, HZ, tick, 4, 1, 10, 12, 2, 3], start)
  for (let i = 9; i < 38; ++i) data[start + i] = i
  data[start + 38] = 16
  for (let n = 0; n < 16; ++n) {
    data.set([tick, n % kinds.length, n % 2, n, n + .25, -n, n + .5], start + 39 + n * 7)
  }
  return data
}

test('retained snapshots own all fields after the native packet is reused', () => {
  const data = packet()
  const first = decode(data, offset)
  expect(data).toEqual(packet())
  data[start + 2] = 0
  data.fill(0, start + 5, start + 39)
  data.fill(NaN, start + 39)
  const next = decode(data, offset)
  expect(next.state.tick).toBe(0)
  expect(next.events).toEqual([])
  expect(decode(data, offset).events).not.toBe(next.events)
  data.fill(NaN)
  expect(first.state).toEqual({
    tick, phase: 'match', server: 1, score: [10, 12], games: [2, 3],
    ball: {
      position: { x: 9, y: 10, z: 11 }, velocity: { x: 12, y: 13, z: 14 },
      spin: { x: 15, y: 16, z: 17 }
    },
    players: [
      { position: { x: 18, y: 19, z: 20 }, paddle: { x: 21, y: 22, z: 23 },
        rotation: { x: 24, y: 25, z: 26, w: 27 } },
      { position: { x: 28, y: 29, z: 30 }, paddle: { x: 31, y: 32, z: 33 },
        rotation: { x: 34, y: 35, z: 36, w: 37 } },
    ]
  })
  expect(first.events).toEqual(Array.from({ length: 16 }, (_, n) => ({
    tick, kind: kinds[n % kinds.length], side: n % 2,
    position: { x: n, y: n + .25, z: -n }, speed: n + .5
  })))
})

test('every consumed double must be finite, including the last event in a full packet', () => {
  const data = packet()
  for (let i = start; i < data.length - 1; ++i) {
    const saved = data[i]
    data[i] = i % 2 ? NaN : Infinity
    expect(() => decode(data, offset), 'field ' + (i - start)).toThrow()
    data[i] = saved
  }
  expect(() => decode(data.subarray(0, -2), offset)).toThrow()
  expect(() => decode(data, offset + 1)).toThrow()
  expect(decode(data.subarray(0, -1), offset).events).toHaveLength(16)
})

test('indices remain integral and bounded at both ends of the event list', () => {
  const data = packet()
  const last = 39 + 15 * 7
  const limits = [
    [2, 2 ** 32], [3, 5], [4, 2], [38, 17],
    [39, 2 ** 32], [40, kinds.length], [41, 2],
    [last, 2 ** 32], [last + 1, kinds.length], [last + 2, 2],
  ]
  for (const [field, limit] of limits) {
    const saved = data[start + field]
    for (const bad of [-1, .5, limit]) {
      data[start + field] = bad
      expect(() => decode(data, offset), 'field ' + field).toThrow('Invalid engine index')
    }
    data[start + field] = saved
  }
})

test('a pause holds the last decoded tick and preserves fractional time without repeating events', () => {
  const data = packet()
  data[start + 2] = 0
  data[start + 3] = 1
  data[start + 38] = 0
  const events: StudioEvent[] = []
  const frames: Snapshot[] = []
  const loop = createLoop({
    reset: () => decode(data, offset).state,
    step() {
      const t = ++data[start + 2]
      data[start + 9] = t
      data.set([1, t, 1, 0, t, .76, 0, 7], start + 38)
      return decode(data, offset)
    }
  }, [{
    event(e) { events.push(e) },
    frame(state) { frames.push(state) }
  }], 0)
  loop.advance(0)
  loop.advance(10) // Two ticks and 0.4 of the next tick.
  loop.setPaused(true)
  loop.advance(60000)
  loop.setPaused(false)
  loop.advance(90000)
  expect(loop.advance(90002.5)).toEqual({ tick: 3, dropped: 0 })
  expect(frames.map(s => s.ball.position.x)).toEqual([9, 2, 2, 2, 3])
  expect(events.map(e => [e.tick, e.position.x])).toEqual([[1, 1], [2, 2], [3, 3]])
})
