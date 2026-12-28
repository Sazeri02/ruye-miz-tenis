import { expect, test } from 'vitest'
import { touchCheck } from './occlusion.mjs'

const top = { name: 'Top', left: 20, top: 60, right: 40, bottom: 80 }
const push = { ...top, name: 'Push', left: 80, right: 100 }

function inspectTouch(samples, controls) {
  const check = touchCheck(controls, { width: 120, height: 100 })
  for (const row of samples) check.add(row)
  return check.result()
}

// Unit inputs only. Keep movement in two unrelated tiles so the existing
// playfield gate can pass even when a control covers all local motion.
function sample(n, patches = [], active = true) {
  const frame = () => {
    const data = Buffer.alloc(120 * 100 * 4, 20)
    data.fill(110, 120 * 50 * 4)
    if (active) data.fill(190, (25 + n % 2) * 120 * 4, (26 + n % 2) * 120 * 4)
    return { width: 120, height: 100, data }
  }
  const view = frame(), court = frame()
  for (const [box, bare, shown = 10, count = 400] of patches) {
    for (let p = 0; p < count; ++p) {
      const i = 4 * ((box.top + Math.floor(p / 20)) * 120 + box.left + p % 20)
      view.data[i + 1] = shown
      court.data[i + 1] = bare
    }
  }
  const tick = (n + 1) * 12
  return { tick, presented: tick, view, court }
}

const sequence = () => [0, 1, 2].map(n => sample(n, [[top, n % 2 ? 80 : 56]]))

test('counts sustained local losses in a moving playfield', () => {
  const report = inspectTouch(sequence(), [top])
  expect(report.blocked).toEqual(['Top'])
  expect(report.intervals[0]).toMatchObject({
    from: 12, to: 24, stats: [{ name: 'Top', area: 400, moving: 400, suppressed: 400 }],
  })
})

test('requires two successive losses on the same control', () => {
  const samples = [[60, 60], [90, 60], [90, 90], [60, 90]].map(([a, b], n) =>
    sample(n, [[top, a], [push, b]]))
  const report = inspectTouch(samples, [top, push])
  expect(report.intervals.map(p => p.losses)).toEqual([['Top'], ['Push'], ['Top']])
  expect(report.blocked).toEqual([])
})

test('keeps small edges, faint changes and readable motion below the alert threshold', () => {
  const sweep = (change, visible, pixels) => inspectTouch([0, 1, 2].map(n =>
    sample(n, [[top, 60 + n % 2 * change, 10 + n % 2 * visible, pixels]])), [top]).blocked
  expect(sweep(24, 11, 20)).toEqual(['Top'])
  expect(sweep(23, 11, 20)).toEqual([])
  expect(sweep(24, 12, 20)).toEqual([])
  expect(sweep(24, 11, 19)).toEqual([])
})

test('a control must suppress at least half of the strong motion in its bounds', () => {
  const compare = moving => inspectTouch([0, 1, 2].map(n => {
    const shade = n % 2 * 30
    return sample(n, [[top, 60 + shade, 10 + shade, moving], [top, 60 + shade, 10, 20]])
  }), [top]).blocked
  expect(compare(40)).toEqual(['Top'])
  expect(compare(41)).toEqual([])
})

test('rounds fractional control bounds outwards without moving the pixels', () => {
  const box = { ...top, left: 20.3, bottom: 79.75 }
  expect(inspectTouch(sequence(), [box]).intervals[0].stats[0]).toMatchObject({ area: 400, suppressed: 400 })
})

test('rejects stale, duplicated or out-of-sequence captures', () => {
  const rows = sequence()
  rows[1].presented = 12
  expect(() => inspectTouch(rows, [top])).toThrow(/stale/)
  expect(() => inspectTouch([rows[0], rows[0], rows[2]], [top])).toThrow(/50 ms/)
  expect(() => inspectTouch(sequence().slice(0, 2), [top])).toThrow(/three playfield samples/)
})

test('rejects missing isolation and visual differences outside controls', () => {
  const rows = sequence()
  expect(() => inspectTouch(rows, [])).toThrow(/number of touch controls/)
  expect(() => inspectTouch(rows, [top, top])).toThrow(/duplicate/)
  expect(() => inspectTouch(rows, [top, { ...top, name: 'Push' }])).toThrow(/overlapping/)
  expect(() => inspectTouch(rows, [{ ...top, right: 121 }])).toThrow(/bounds/)
  expect(() => inspectTouch(rows, [top, push])).toThrow(/no visible difference/)
  rows[1].view.data[0] = 80
  expect(() => inspectTouch(rows, [top])).toThrow(/outside/)
  rows[0].court.width--
  expect(() => inspectTouch(rows, [top])).toThrow(/mismatched/)
})

test('moving buttons cannot rescue a frozen court', () => {
  const rows = [0, 1, 2].map(n => sample(n, [[top, 80, 10 + n * 20], [push, 80, 10 + n * 20]], false))
  expect(() => inspectTouch(rows, [top, push])).toThrow(/frozen/)
})
