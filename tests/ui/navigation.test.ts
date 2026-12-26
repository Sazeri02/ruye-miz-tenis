import { expect, test } from 'vitest'
import { navigation, neighbor } from '../../src/ui/navigation'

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

test('move through compact action columns with a shared last item', () => {
  expect(neighbor(0, 6, 'next', true)).toBe(2)
  expect(neighbor(2, 6, 'right', true)).toBe(3)
  expect(neighbor(3, 6, 'next', true)).toBe(5)
  expect(neighbor(5, 6, 'next', true)).toBe(1)
  expect(neighbor(1, 5, 'previous', true)).toBe(4)
  expect(neighbor(4, 5, 'right', true)).toBe(4)
  expect(neighbor(4, 5, 'next', true)).toBe(0)
  expect(neighbor(0, 6, 'next', false)).toBe(1)
  expect(neighbor(2, 6, 'left', false)).toBe(2)
})

test('both directional buttons and lateral stick use single edges', () => {
  const step = navigation()
  step(sample())
  expect(step(sample(0,14))).toBe('left')
  expect(step(sample(0,15))).toBe('right')
  step(sample())
  expect([.4, .72, .51, .77, .2, -.8].map(x => step({...sample(), axes:[x,0]})))
    .toEqual([undefined,'right',undefined,undefined,undefined,'left'])
})
