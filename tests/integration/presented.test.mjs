import { test, vi, expect } from 'vitest'
import { presented } from './presented.mjs'

test('browser readiness follows submitted work, physical geometry and live tick', () => {
  const expected = { last: 128, width: 390, height: 844 }
  const c = { clientWidth: 390, clientHeight: 844, width: 960, height: 540,
    dataset: { tick: '220', presented: '200' } }
  vi.stubGlobal('document', { querySelector: () => c })
  try {
    expect(presented(expected)).toBe(false)
    c.width = 312
    c.height = 675
    c.dataset.presented = '128'
    expect(presented(expected)).toBe(false)
    c.dataset.presented = '221'
    expect(presented(expected)).toBe(false)
    c.dataset.presented = '200'
    expect(presented(expected)).toBe(true)
  } finally {
    vi.unstubAllGlobals()
  }
})
