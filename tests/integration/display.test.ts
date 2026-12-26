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

test('coalesces orientation bursts while the GPU is busy and resizes before framing', async () => {
  const { framePacer } = await import('../../src/app/pacing')
  vi.stubGlobal('devicePixelRatio', 2)
  try {
    const canvas = { clientWidth: 800, clientHeight: 450, dataset: {} }
    const camera = new PerspectiveCamera()
    const ctx = { canvas, camera } as unknown as StudioContext
    const history: string[] = []
    const module = {
      resize: () => history.push('resize ' + camera.aspect),
      present: () => history.push('draw')
    }
    const screen = display(ctx, [module], module, true)
    const fence = framePacer({
      TIMEOUT_EXPIRED: 1, fenceSync: () => ({}), deleteSync() {}, isContextLost: () => false,
      clientWaitSync: vi.fn().mockReturnValueOnce(1).mockReturnValue(0)
    } as unknown as WebGL2RenderingContext)
    function step() {
      const ready = fence.ready()
      if (ready) screen.resize()
      history.push('frame ' + camera.aspect)
      if (ready) fence.present(screen.present)
    }
    step()
    history.length = 0
    canvas.clientWidth = 450
    screen.invalidate()
    step()
    expect(history).toEqual(['frame ' + 800 / 450])
    canvas.clientWidth = 360
    canvas.clientHeight = 640
    screen.invalidate()
    screen.invalidate()
    step()
    step()
    expect(history.slice(1)).toEqual(['resize 0.5625', 'frame 0.5625', 'draw', 'frame 0.5625', 'draw'])
  } finally {
    vi.unstubAllGlobals()
  }
})

test('a paused still settles after the last renderer sample or a single fallback frame', async () => {
  const { stillPhase } = await import('../../src/app/display')
  expect(stillPhase()).toBe('held')
  for (let accumulated = 0; accumulated <= 8; ++accumulated) {
    expect(stillPhase({ stats: () => ({ tier: 'high', accumulated }) }))
      .toBe(accumulated === 0 || accumulated === 8 ? 'held' : 'sampling')
  }
})

test('CSS-only size changes wake a still once and never resize from the observer', () => {
  const sizes: number[] = []
  const canvas = { clientWidth: 640, clientHeight: 360, dataset: {} }
  const ctx = { canvas, camera: new PerspectiveCamera() } as unknown as StudioContext
  const resize = (_: number, height: number) => { sizes.push(height) }
  const screen = display(ctx, [{ resize }], { resize })
  let notify!: () => void
  const stop = vi.fn()
  vi.stubGlobal('devicePixelRatio', 1)
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { notify = callback }
    observe(target: unknown) { expect(target).toBe(canvas) }
    disconnect = stop
  })
  try {
    const controller = new AbortController()
    screen.observe(controller.signal)
    screen.resize()
    notify()
    expect(screen.invalidated).toBe(false)
    canvas.clientHeight = 320
    notify()
    expect(screen.invalidated).toBe(true)
    canvas.clientHeight = 300
    notify()
    expect(sizes).toEqual([360])
    screen.resize()
    notify()
    expect(screen.invalidated).toBe(false)
    expect(sizes).toEqual([360, 300])
    controller.abort()
    expect(stop).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})

test('resolve a finished HDR exposure once before holding the paused image', async () => {
  const { stillPhase } = await import('../../src/app/display')
  const phase = (accumulated: number, calls: number, fallback?: string) =>
    stillPhase({ stats: () => ({ tier: 'high', accumulated, calls, fallback }) })
  expect(phase(7, 72)).toBe('sampling')
  expect(phase(8, 72)).toBe('resolve')
  expect(phase(8, 1)).toBe('held')
  expect(phase(0, 95, 'no-history')).toBe('resolve')
  expect(phase(0, 1, 'no-history')).toBe('held')
  expect(phase(0, 95, 'no-hdr')).toBe('held')
})
