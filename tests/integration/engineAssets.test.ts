import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { loadEngine } from '../../src/app/engine'

// Keep these startup checks runnable before the Emscripten build in CI.
// The browser test uses the actual generated factory and binary.
const init = vi.hoisted(() => vi.fn())
vi.mock('https://court.invalid/wasm/studio.mjs', () => ({ default: init }))

const request = vi.fn<typeof fetch>()
const header = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0)

beforeEach(() => {
  vi.stubGlobal('document', { baseURI: 'https://court.invalid/?career' })
  vi.stubGlobal('fetch', request)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

test('rejects a 503 without instantiating the bridge or refetching the binary', async () => {
  request.mockResolvedValue(new Response('Unavailable', { status: 503 }))
  await expect(loadEngine()).rejects.toMatchObject({ reason: 'download', cause: { message: 'HTTP 503' } })
  expect(request).toHaveBeenCalledOnce()
  expect(init).not.toHaveBeenCalled()
})

test('the startup deadline aborts an outstanding binary request', async () => {
  vi.useFakeTimers()
  request.mockImplementation((_url, options) => new Promise((_, reject) => {
    options?.signal?.addEventListener('abort', () => reject(options.signal?.reason))
  }))
  const result = expect(loadEngine()).rejects.toMatchObject({ reason: 'timeout' })
  await vi.advanceTimersByTimeAsync(30_000)
  await result
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(init).not.toHaveBeenCalled()
})

test.each(['application/wasm', 'application/octet-stream'])('one request and one instance per host with %s', async type => {
  const streaming = vi.spyOn(WebAssembly, 'compileStreaming')
  request.mockImplementation(async () => new Response(header, { headers: { 'Content-Type': type } }))
  const instances = new Set<WebAssembly.Instance>()
  init.mockImplementation(options => {
    options.instantiateWasm({}, (instance: WebAssembly.Instance) => instances.add(instance))
    const HEAPF64 = new Float64Array(39)
    HEAPF64.set([1, 240])
    return { HEAPF64, _tt_hz: () => 240, _tt_reset: () => 0, _tt_step: () => 0 }
  })
  const engines = [await loadEngine(), await loadEngine()]
  expect(request).toHaveBeenCalledTimes(2)
  expect(streaming).toHaveBeenCalledTimes(type === 'application/wasm' ? 2 : 0)
  expect(instances.size).toBe(2)
  expect(engines[0].competition).toBe(false)
  expect(engines[0].reset(0).tick).toBe(0)
})

test('rejects a mismatched timestep before reset', async () => {
  request.mockResolvedValue(new Response(header))
  const reset = vi.fn()
  init.mockReturnValue({ HEAPF64: new Float64Array(39), _tt_hz: () => 60, _tt_reset: reset, _tt_step: vi.fn() })
  await expect(loadEngine()).rejects.toMatchObject({ reason: 'incompatible' })
  expect(reset).not.toHaveBeenCalled()
})
