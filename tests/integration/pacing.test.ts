import { expect, test, vi } from 'vitest'
import { framePacer } from '../../src/app/pacing'

test('a busy GPU never queues a second presentation or blocks the CPU', () => {
  const gl = {
    TIMEOUT_EXPIRED: 1, SYNC_GPU_COMMANDS_COMPLETE: 2,
    fenceSync: vi.fn(() => ({})), isContextLost: () => false,
    clientWaitSync: vi.fn().mockReturnValueOnce(1).mockReturnValueOnce(0),
    deleteSync: vi.fn()
  }
  const pacer = framePacer(gl as unknown as WebGL2RenderingContext)
  const draw = vi.fn()
  expect(pacer.present(draw)).toBe(true)
  expect(pacer.present(draw)).toBe(false)
  expect(gl.clientWaitSync).toHaveBeenCalledWith(expect.anything(), 0, 0)
  expect(pacer.present(draw)).toBe(true)
  expect(draw).toHaveBeenCalledTimes(2)
  pacer.clear()
  pacer.clear()
  expect(gl.deleteSync).toHaveBeenCalledTimes(2)
})

test('loss during submission invalidates readiness and never leaves a foreign fence', () => {
  let lost = false
  const gl = {
    isContextLost: () => lost, fenceSync: vi.fn(() => ({})), deleteSync: vi.fn(),
    clientWaitSync: vi.fn()
  }
  const pacer = framePacer(gl as unknown as WebGL2RenderingContext)
  const draw = vi.fn()
  expect(pacer.present(() => { lost = true })).toBe(false)
  expect(gl.fenceSync).not.toHaveBeenCalled()
  expect(pacer.present(draw)).toBe(false)
  expect(draw).not.toHaveBeenCalled()
  lost = false
  expect(pacer.present(draw)).toBe(true)
  lost = true
  pacer.clear()
  lost = false
  expect(pacer.present(draw)).toBe(true)
  expect(gl.clientWaitSync).not.toHaveBeenCalled()
  expect(gl.deleteSync).not.toHaveBeenCalled()
})
