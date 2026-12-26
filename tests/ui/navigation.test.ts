import { expect, test } from 'vitest'
import { navigation } from '../../src/ui/navigation'

function sample(y = 0, down = -1) {
  return { id: 'pad', index: 0, mapping: 'standard' as const, connected: true, axes: [0, y],
    buttons: Array.from({ length: 16 }, (_, i) => ({
      pressed: down === i, value: Number(down === i), touched: down === i,
    })) }
}

test('connection, hold and reconnect do not repeat actions', () => {
  const step = navigation()
  expect(step(sample(0,9))).toBeUndefined()
  step(sample())
  expect(step(sample(0,9))).toBe('toggle')
  expect(step(sample(0,9))).toBeUndefined()
  step(null)
  expect(step(sample(0,0))).toBeUndefined()
  step(sample())
  expect(step(sample(0,0))).toBe('select')
  expect(step(sample(0,1))).toBe('back')
})

test('stick hysteresis and d-pad edge navigation', () => {
  const step = navigation()
  step(sample())
  expect([.45,.75,.52,.8,.12,.85,-1].map(y => step(sample(y))))
    .toEqual([undefined,'next',undefined,undefined,undefined,'next','previous'])
  step(sample())
  expect(step(sample(0,12))).toBe('previous')
  expect(step(sample(0,13))).toBe('next')
})
