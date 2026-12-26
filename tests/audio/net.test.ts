import { expect, it } from 'vitest'
import { BANK_RATE, synthesize } from '../../src/audio/synthesis'

it('lets a mesh rustle clear the following bounce within sixteen ticks', () => {
  for (let i = 0; i < 5; i++) {
    const data = synthesize('net', 3659 + i * 4232)
    const energy = (offset: number) => {
      const start = Math.round(offset * BANK_RATE)
      const samples = data.subarray(start, start + 360)
      return samples.reduce((sum, x) => sum + x * x, 0) / samples.length
    }
    expect(energy(0)).toBeGreaterThan(0.04)
    expect(energy(0.05)).toBeLessThan(energy(0) * 0.001)
  }
})
