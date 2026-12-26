import { expect, test, vi } from 'vitest'
import { connectPresentation } from '../../src/app/adaptive'

test('performance policy preserves explicit render ceilings and scales only the buffer', () => {
  for (const [tier, ceiling] of [['low', 921600], ['medium', 2073600], ['high', 3686400]] as const) {
    const configure = vi.fn()
    const bindPresentation = vi.fn()
    const flush = connectPresentation({ bindPresentation }, { configure, stats: () => ({ tier }) })
    const [port] = bindPresentation.mock.calls[0]
    port.configure({ maxPixels: 3686400, resolutionScale: 1 })
    expect(configure).not.toHaveBeenCalled()
    flush!()
    port.configure({ maxPixels: 1440000, resolutionScale: 1 })
    port.configure({ maxPixels: 518400, resolutionScale: .8 })
    expect(configure).toHaveBeenCalledTimes(1)
    flush!()
    flush!()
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

test('a busy fence holds the existing frame until a replacement can be submitted', async () => {
  const { framePacer } = await import('../../src/app/pacing')
  const calls: string[] = []
  const bindPresentation = vi.fn()
  const flush = connectPresentation({ bindPresentation }, { configure: () => calls.push('resize') })
  const pacer = framePacer({
    TIMEOUT_EXPIRED: 1, fenceSync: () => ({}), deleteSync() {}, isContextLost: () => false,
    clientWaitSync: vi.fn().mockReturnValueOnce(1).mockReturnValueOnce(0)
  } as unknown as WebGL2RenderingContext)
  const present = () => { flush!(); calls.push('draw') }
  pacer.present(present)
  bindPresentation.mock.calls[0][0].configure({ maxPixels: 518400, resolutionScale: .8 })
  expect(pacer.present(present)).toBe(false)
  expect(calls).toEqual(['draw'])
  expect(pacer.present(present)).toBe(true)
  expect(calls).toEqual(['draw', 'resize', 'draw'])
})
