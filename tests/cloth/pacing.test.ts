import { it, expect } from 'vitest'
import { createAthlete, readyPose } from '../../src/characters'
import { bindGarment, type Quality } from '../../src/cloth'
import { projectionData } from '../../src/cloth/projection'
import { sampleTime, mixedRate } from './cadence'

function sample(stride: number, quality: Quality) {
  const actor = createAthlete(0, 'compact')
  readyPose(actor)
  const garment = bindGarment(actor.meshes.jersey, 'jersey')
  const position = actor.meshes.jersey.geometry.getAttribute('position')
  const frames = []
  // A planted reversal with equal acceleration and deceleration spans.
  for (let tick = 0; tick <= 96; tick += stride) {
    const t = tick / 120
    actor.root.position.x = t < 0.2 ? 3*t*t : t < 0.4 ? 0.24 - 3*(0.4-t)**2 : 0.24
    garment.update((tick ? stride : 1) / 120, quality)
    if (tick % 8 === 0) frames.push(position.array.slice())
  }
  garment.dispose()
  actor.dispose()
  return frames
}

it.each(['full','distant'] as const)('follows a plant at the 16-tick app limit with %s detail', quality => {
  const reference = sample(1, quality)
  const slow = sample(8, quality)
  let sum = 0
  for (let k = 0; k < slow.length; k++) {
    for (let i = 0; i < slow[k].length; i++) sum += (slow[k][i]-reference[k][i])**2
  }
  const rms = Math.sqrt(3*sum/(slow.length * slow[0].length))
  expect(rms).toBeLessThan(0.0016)
})

it('preserves free endpoints, gains and projection order on small and wide cuts', () => {
  for (const n of [65535, 65541]) {
    const last = n - 3
    const input = new Float32Array([
      0, 3, 1, 0, 0,
      6, last, 0.5, 0, 0.75,
      0, 12, 1, 0, 0,
      last, 9, 0.25, 0.25, 0.5,
    ])
    const { endpoints, properties } = projectionData(input, n)
    expect(endpoints.BYTES_PER_ELEMENT).toBe(n === 65535 ? 2 : 4)
    expect(Array.from(endpoints)).toEqual([6,last,last,9])
    expect(Array.from(properties)).toEqual([0.5,0,0.75,0.25,0.25,0.5])
  }
})

it('repeats the mixed display trace without pausing or losing engine ticks', () => {
  const seen = new Set<number>()
  let last = 0
  for (let i = 0; i <= 4*mixedRate; i++) {
    const { time, dt } = sampleTime(i, mixedRate, true)
    if (i > 0) seen.add(dt*240)
    expect(time-last).toBeCloseTo(dt, 10)
    last = time
  }
  expect(seen).toEqual(new Set([2,4,8,16]))
  expect(last).toBe(4)
})
