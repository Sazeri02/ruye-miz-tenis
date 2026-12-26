import { expect, test } from 'vitest'
import { recordMiss, type Windows } from './grip'

test('detects the 20 mm boundary and the worst sample of each consecutive run', () => {
  const runs: Windows = []
  for (const [tick, mm] of [[0, 19], [4, 20], [8, 91], [12, 45], [16, 0], [20, 30]]) {
    expect(recordMiss(runs, tick, 4, mm / 1000)).toBe(mm >= 20)
  }
  expect(runs).toEqual([
    { first: 4, last: 12, peak: 8, peakMm: 91, samples: 3 },
    { first: 20, last: 20, peak: 20, peakMm: 30, samples: 1 },
  ])
})

test('preserves gaps between observed ticks and rejects invalid samples', () => {
  const runs: Windows = []
  recordMiss(runs, 5, 1, .1)
  recordMiss(runs, 7, 1, .1)
  expect(runs).toHaveLength(2)
  for (const bad of [NaN, Infinity, -.1]) expect(() => recordMiss(runs, 8, 1, bad)).toThrow()
})
