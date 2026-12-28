import { PerspectiveCamera } from 'three'
import { expect, it } from 'vitest'
import type { Snapshot } from '../../src/contracts'
import { Court, location, type Sound } from '../../src/audio/court'
import { CourtView } from '../../src/audio/view'
import { BANK_RATE, synthesize } from '../../src/audio/synthesis'
import { onsetWash, renderSpace } from '../../src/audio/space'

const energy = (signal: Float32Array) => signal.reduce((sum, v) => sum + v * v, 0)
const change = (signal: Float32Array) => signal.map((v, i) => v - (signal[i - 1] ?? 0))

it('keeps a common sole attack and a distinct, short slip at high load', () => {
  const centres = []
  for (let i = 0; i < 5; i++) {
    const seed = 3659 + 4232 * i
    const shuffle = synthesize('shoe', seed)
    const brake = synthesize('shoe', seed, true)
    const slip = brake.map((v, j) => v - shuffle[j])
    const power = energy(slip)
    expect(energy(slip.subarray(0, BANK_RATE * 0.015))).toBe(0)
    expect(energy(slip.subarray(BANK_RATE * 0.15))).toBeLessThan(0.001 * power)
    expect(power / energy(shuffle)).toBeGreaterThan(0.1)
    expect(power / energy(shuffle)).toBeLessThan(0.4)
    // First differences distinguish the rubber from both the low thump and hiss.
    const brightness = energy(change(slip)) / power
    expect(brightness).toBeGreaterThan(2 * energy(change(shuffle)) / energy(shuffle))
    expect(brightness).toBeLessThan(0.35)
    centres.push(slip.reduce((sum, v, n) => sum + n * v * v, 0) / power / BANK_RATE)
  }
  expect(Math.max(...centres) - Math.min(...centres)).toBeGreaterThan(0.015)
})

it('swaps the early returns when the lens crosses the court and ignores zoom', () => {
  const view = new CourtView()
  const camera = new PerspectiveCamera(26, 16 / 9, 0.04, 120)
  function paths(x: number, zoom: number) {
    camera.position.set(x, 6, 0)
    camera.lookAt(0, 1, 0)
    camera.zoom = zoom
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    view.follow(camera)
    return location({ x: 0, y: 1, z: 1.8 }, view).returns
  }
  const [left, right] = paths(12, 1)
  expect(left.delay).toBeLessThan(right.delay)
  expect(left.gain).toBeGreaterThan(right.gain)
  expect(paths(12, 3)).toEqual([left, right])
  expect(paths(-12, 1)[0].delay).toBeCloseTo(right.delay, 7)
  expect(paths(-12, 1)[1].gain).toBeCloseTo(left.gain, 7)
  for (const x of [-30, 0, 30]) {
    for (const path of location({ x, y: 0, z: 2 }).returns) {
      expect(path.delay).toBeGreaterThan(0.01)
      expect(path.delay).toBeLessThan(0.05)
      expect(path.gain).toBeLessThan(0.3)
    }
  }
})

it('locates a moving shoe at the support foot while the root crosses centre', () => {
  for (const direction of [-1, 1]) {
    const court = new Court()
    const cues: Sound[] = []
    // Use the 0.8 m/s lane from gait.test.ts, centred at its first step.
    for (let tick = 0; tick <= 75; tick++) {
      const position = { x: direction * 0.8 * (tick - 75) / 240, y: 0, z: 2 }
      const players = [{ position }, { position: { x: 0, y: 0, z: -2 } }]
      court.step({ tick, phase: 'rally', players } as Snapshot, sound => cues.push(sound))
    }
    expect(cues).toHaveLength(1)
    const foot = location({ x: direction * 0.285, y: 0, z: 2 })
    expect(cues[0]).toMatchObject({ cue: 'shoe', tick: 75, pan: foot.pan, returns: foot.returns })
  }
})

it('anchors the low crowd across both ears while keeping the rustle wide', () => {
  const [left, right] = renderSpace(48000).bed
  const correlation = (a: Float32Array, b: Float32Array) =>
    a.reduce((sum, v, i) => sum + v * b[i], 0) / Math.sqrt(energy(a) * energy(b))
  const shared = correlation(left, right)
  expect(shared).toBeGreaterThan(0.08)
  expect(shared).toBeLessThan(0.35)
  expect(Math.abs(correlation(change(left), change(right)))).toBeLessThan(0.06)
})

it('keeps both ends of the short startup loop close to its sustained level', () => {
  for (const seed of [2039, 2971]) {
    const bed = onsetWash(seed)
    const mean = energy(bed) / bed.length
    for (const edge of [bed.subarray(0, 1000), bed.subarray(-1000)]) {
      expect(Math.abs(10 * Math.log10(energy(edge) / edge.length / mean))).toBeLessThan(1)
    }
  }
})

it('keeps the two early hall arrivals at the same times across device rates', () => {
  const times = (rate: number) => renderSpace(rate).ir.flatMap(channel => {
    // Only the two sparse taps should precede the diffuse response.
    const indices = []
    for (let i = 0; i < 0.032 * rate; i++) {
      if (channel[i]) indices.push(i / rate)
    }
    expect(indices).toHaveLength(2)
    return indices
  })
  const reference = times(96000)
  for (const rate of [24000, 44100, 48000]) {
    times(rate).forEach((time, i) => expect(Math.abs(time - reference[i])).toBeLessThan(1 / rate))
  }
})
