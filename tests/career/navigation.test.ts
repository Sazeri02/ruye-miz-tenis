import { expect, test } from 'vitest'
import { careerController } from '../../src/career/navigation'

function pad(buttons: number[] = [], x = 0, y = 0, id = 'one') {
  return {
    axes: [x, y], index: 0, mapping: 'standard' as const, connected: true, id,
    buttons: Array.from({ length: 16 }, (_, i) => ({
      pressed: buttons.includes(i), value: Number(buttons.includes(i)), touched: false
    }))
  }
}

test('held confirmation cannot spend two sessions or activate on reconnection', () => {
  const read = careerController()
  expect(read(pad([0]))).toBeUndefined()
  read(pad())
  expect(read(pad([0]))).toBe('select')
  for (let i = 0; i < 200; ++i) expect(read(pad([0]))).toBeUndefined()
  read(null)
  expect(read(pad([0]))).toBeUndefined()
  expect(read(pad([0], 0, 0, 'two'))).toBeUndefined()
})

test('one direction per stick deflection despite near-threshold jitter', () => {
  const read = careerController()
  read(pad())
  expect(read(pad([], .72))).toBe('next')
  expect(read(pad([], .51))).toBeUndefined()
  expect(read(pad([], .75))).toBeUndefined()
  read(pad([], .2))
  expect(read(pad([], 0, -.78))).toBe('previous')
  read(pad())
  expect(read(pad([12, 13]))).toBeUndefined()
  read(pad())
  expect(read(pad([14]))).toBe('previous')
  read(pad())
  expect(read(pad([15]))).toBe('next')
})

test('back acts once, cannot trigger a launch chord and survives a reconnect', () => {
  const read = careerController()
  read(pad())
  expect(read(pad([1]))).toBe('back')
  expect(read(pad([1]))).toBeUndefined()
  expect(read(pad([1, 0]))).toBeUndefined()
  read(pad())
  expect(read(pad([1, 0]))).toBe('back')
  read(null)
  expect(read(pad([1]))).toBeUndefined()
})
