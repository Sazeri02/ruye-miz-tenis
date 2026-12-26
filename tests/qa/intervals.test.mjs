import { expect, test } from 'vitest'
import { coverage, intervals, summary } from './intervals.mjs'

test('a net contact breaks a clean timing interval', () => {
  const rows = ['clean', 'net', 'clean', 'clean', 'collected', null].map((result, i) =>
    ({ result, edge: 380 + i, hit: result ? 397 + i : null }))
  expect(summary(rows)).toMatchObject({
    total: 6, outcomes: { clean: 3, miss: 1, collected: 1, net: 1 },
    clean: [[380, 380], [382, 383]], contact: [[380, 384]], longest: 2,
  })
})

test('phase coverage counts each offset once across disjoint clean ranges', () => {
  expect(coverage([[413, 418]], 8)).toEqual({ reached: 6, offsets: 8 })
  expect(coverage([[413, 418]], 4)).toEqual({ reached: 4, offsets: 4 })
  expect(coverage([[1, 1], [9, 9], [17, 17]], 8).reached).toBe(1)
  expect(coverage([], 2).reached).toBe(0)
})

test('never accept an empty, truncated, duplicated or unresolved sweep', () => {
  const miss = { edge: 390, hit: null, result: null }
  expect(() => intervals([1, 1])).toThrow(/repeated/)
  expect(() => summary([])).toThrow(/empty/)
  expect(() => summary([miss, { ...miss, edge: 392 }])).toThrow(/contiguous/)
  expect(() => summary([{ ...miss, hit: 409 }])).toThrow(/unresolved/)
  expect(() => summary([{ ...miss, result: 'clean' }])).toThrow(/without human/)
  expect(summary([miss])).toMatchObject({ clean: [], contact: [], longest: 0 })
})
