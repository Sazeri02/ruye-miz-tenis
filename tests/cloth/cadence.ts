import { HZ } from '../../src/contracts'

// Vary between 120, 60, 30 and 15 Hz, with a full 16-tick
// catch-up on every seventh interval. Repeat after exactly 40 ticks.
const tickPattern = [4, 4, 16, 4, 2, 8, 2]
const prefix = [0]
for (const ticks of tickPattern) prefix.push(prefix[prefix.length-1] + ticks)
const cycle = prefix[tickPattern.length]
export const mixedRate = HZ*tickPattern.length/cycle

export function sampleTime(frame: number, rate: number, mixed: boolean) {
  if (!mixed) return { time: frame/rate, dt: frame ? 1/rate : 0 }
  const slot = frame % tickPattern.length
  const elapsed = cycle*Math.floor(frame / tickPattern.length) + prefix[slot]
  const dt = frame ? tickPattern[(frame-1)%tickPattern.length] : 0
  return { time: elapsed/HZ, dt: dt/HZ }
}
