import { expect, test, vi } from 'vitest'
import { PerspectiveCamera } from 'three'
import { display } from '../../src/app/display'
import type { StudioContext } from '../../src/contracts'

test('exactly one owner resizes and presents the frame', () => {
  vi.stubGlobal('devicePixelRatio', 3)
  try {
    const renderer = { render: vi.fn(), setDrawingBufferSize: vi.fn() }
    const canvas = { clientWidth: 390, clientHeight: 844, dataset: {} }
    const ctx = { canvas, renderer, camera: new PerspectiveCamera() } as unknown as StudioContext
    const module = { present: vi.fn(), resize: vi.fn() }
    const screen = display(ctx, [module], module)
    screen.resize()
    screen.present()
    expect(module.resize).toHaveBeenCalledExactlyOnceWith(390, 844, 1.25)
    expect(module.present).toHaveBeenCalledTimes(1)
    expect(renderer.render).not.toHaveBeenCalled()
    expect(renderer.setDrawingBufferSize).not.toHaveBeenCalled()
    const fallback = display(ctx, [])
    fallback.resize()
    fallback.present()
    expect(renderer.render).toHaveBeenCalledTimes(1)
    expect(renderer.setDrawingBufferSize).toHaveBeenCalledExactlyOnceWith(390, 844, 1.25)
  } finally {
    vi.unstubAllGlobals()
  }
})
