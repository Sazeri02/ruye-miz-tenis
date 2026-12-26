import { expect, test } from 'vitest'
import { consume } from './pressure-reader.mjs'

// Exercise the binary transport separately from the real match replay.
function bytes(events = 1) {
  const row = new Float64Array(45 + 7 * events)
  row[8] = 3359
  row[44] = events
  row[row.length - 1] = events ? 3.75 : 0
  return Buffer.from(row.buffer)
}

test('every byte split preserves the record and the next packet', async () => {
  const pair = Buffer.concat([bytes(), bytes(0)])
  for (let i = 1; i < pair.length; ++i) {
    const rows = []
    await consume([pair.subarray(0, i), pair.subarray(i)], (data, start, count) => {
      rows.push([data[start + 8], count, data[start + 44 + 7 * count]])
    })
    expect(rows).toEqual([[3359, 1, 3.75], [3359, 0, 0]])
  }
})

test('nonfinite controls, poses and event magnitudes never compare as equal', async () => {
  for (const index of [0, 24, 51]) {
    for (const value of [Infinity, -Infinity, NaN]) {
      const record = bytes()
      new Float64Array(record.buffer)[index] = value
      await expect(consume([record], () => {})).rejects.toThrow('nonfinite pilot field ' + index)
    }
  }
})

test('truncated packets and out-of-range counts fail before replay', async () => {
  const record = bytes()
  for (const end of [1, 359, 360, 415]) {
    await expect(consume([record.subarray(0, end)], () => {})).rejects.toThrow('truncated')
  }
  for (const count of [-1, 0.5, 17]) {
    new Float64Array(record.buffer)[44] = count
    await expect(consume([record], () => {})).rejects.toThrow('invalid event count')
  }
})
