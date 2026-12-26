import { expect, test, vi } from 'vitest'
import { connectPresentation } from '../../src/app/adaptive'

test('performance policy preserves explicit render ceilings and scales only the buffer', () => {
  for (const [tier, ceiling] of [['low', 921600], ['medium', 2073600], ['high', 3686400]] as const) {
    const configure = vi.fn()
    const bindPresentation = vi.fn()
    connectPresentation({ bindPresentation }, { configure, stats: () => ({ tier }) })
    const [port] = bindPresentation.mock.calls[0]
    port.configure({ maxPixels: 3686400, resolutionScale: 1 })
    port.configure({ maxPixels: 518400, resolutionScale: .8 })
    expect(configure.mock.calls).toEqual([
      [{ maxPixels: ceiling, resolutionScale: 1 }],
      [{ maxPixels: 518400, resolutionScale: .8 }]
    ])
  }
})

test('either department can run without the other', () => {
  const bindPresentation = vi.fn()
  const configure = vi.fn()
  connectPresentation({ bindPresentation })
  connectPresentation(undefined, { configure })
  expect(bindPresentation).not.toHaveBeenCalled()
  expect(configure).not.toHaveBeenCalled()
})
