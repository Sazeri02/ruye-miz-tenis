import { expect, it } from 'vitest'
import { contact } from '../../src/audio/court'
import { BANK_RATE, blendNet, synthesize } from '../../src/audio/synthesis'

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

it('blends mesh into top binding and preserves the original event geometry', () => {
  function sample(y: number) {
    return contact({ kind: 'net', speed: 5.11, position: { x: 0.55, y, z: 0.018 }, side: 0, tick: 497 })!
  }
  expect(sample(0.816).hardness).toBe(0)
  expect(sample(0.9125).hardness).toBeCloseTo(0.5)
  expect(sample(0.921).hardness).toBeGreaterThan(0.98)
  expect(sample(0.921).gain).toBeGreaterThan(sample(0.816).gain)
  for (let n = 0; n < 5; n++) {
    const roughness = (tape: boolean) => {
      const signal = synthesize('net', 3659 + n * 4232, tape)
      const power = signal.reduce((s, v) => s + v * v, 0)
      return signal.reduce((s, v, i) => s + (v - (signal[i - 1] ?? 0)) ** 2, 0) / power
    }
    expect(roughness(true)).toBeGreaterThan(roughness(false) * 1.1)
  }
})

it('keeps every intermediate net blend audible without clipping the voice', () => {
  const energy = (x: Float32Array) => x.reduce((s, v) => s + v * v, 0)
  for (let n = 0; n < 5; n++) {
    const mesh = synthesize('net', 3659 + n * 4232)
    const tape = synthesize('net', 3659 + n * 4232, true)
    const result = new Float32Array(mesh.length)
    for (let i = 0; i <= 20; i++) {
      blendNet(mesh, tape, i / 20, result)
      expect(energy(result) / energy(mesh)).toBeCloseTo(1, 5)
      const peak = result.reduce((p, v) => Math.max(p, Math.abs(v)), 0)
      expect(peak * 0.805 * 0.61).toBeLessThan(0.94)
    }
  }
})

it('softens a glancing top edge and ignores stale or separating velocities', () => {
  const skim = {
    tick: 494, kind: 'net', side: 0, speed: 5.728,
    position: { x: 0.5482, y: 0.93235, z: 0.0024 },
  } as const
  const plain = contact(skim)!
  const glancing = contact(skim, { x: 0.423, y: -0.987, z: -5.634 })!
  expect(glancing.gain).toBeLessThan(0.72 * plain.gain)
  expect(glancing.hardness).toBe(plain.hardness)
  expect(contact(skim, { x: 0, y: 1, z: 5.6 })).toEqual(plain)
  expect(contact(skim, { x: 0, y: -1, z: 0 })).toEqual(plain)
  expect(contact(skim, { x: NaN, y: 0, z: 0 })).toEqual(plain)
})
