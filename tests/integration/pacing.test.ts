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
