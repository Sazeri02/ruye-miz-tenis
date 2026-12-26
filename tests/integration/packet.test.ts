import { test, expect } from 'vitest'
import { decode } from '../../src/app/engine'

function live() {
  const p = new Float64Array(46)
  p.set([1, 240, 502, 1, 1, 11, 10, 2, 2])
  p.set([1, 502, 0, 1, -.2, 1, .9, 12], 38)
  return p
}

test.each([[5, -1], [6, 1.2], [7, 2 ** 31], [8, -.1], [39, 501], [39, 503], [45, -2]])(
  'rejects invalid score or event at field %i with value %f', (index, value) => {
    const p = live()
    p[index] = value
    expect(() => decode(p)).toThrow()
  })

test('the caller can retain valid data after the packet slot is overwritten', () => {
  const heap = new Float64Array(64)
  heap.set(live(), 4)
  const result = decode(heap, 32)
  heap.fill(NaN)
  expect(result.state.score).toEqual([11, 10])
  expect(result.events[0]).toEqual({
    tick: 502, kind: 'paddle', side: 1, position: { x: -.2, y: 1, z: .9 }, speed: 12,
  })
})
