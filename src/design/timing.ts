import { HZ } from '../contracts'
import { spinFamily, type ReceiveReading } from './reception'

interface Contact {
  feedXM: number
  feedDepthM: number
  reading: ReceiveReading | null
  bounceToContactMs: number | null
  onServe: boolean
}

interface Sample {
  ticks: number
  x: number
  depth: number
  speed: number
  hit: boolean
}

export interface TimingComparison {
  lane: 'left' | 'middle' | 'right'
  targets: number
  faults: number
  direction: 'earlier' | 'later'
  medianGapMs: number
  cue: string
}

function median(values: number[]) {
  values.sort((a, b) => a - b)
  const n = values.length
  return (values[Math.floor(n / 2)] + values[Math.floor((n - 1) / 2)]) / 2
}

const lane = (x: number) => x < -0.1 ? 'left' : x > 0.1 ? 'right' : 'middle'

/** Compare a player's own contacts in this block. Never alter an input or trajectory. */
export function createTimingReview() {
  const groups = new Map<string, Sample[]>()
  let totalFaults = 0
  function record(contact: Contact, result: string) {
    if (result === 'fault') totalFaults++
    const { bounceToContactMs: ms, feedXM: x, feedDepthM: depth, reading, onServe } = contact
    if (!reading || ms === null || (result !== 'fault' && result !== 'target')) return
    const key = [onServe, lane(x), spinFamily(reading)].join('/')
    const samples = groups.get(key) ?? []
    samples.push({ ticks: Math.round(ms * HZ / 1000), x, depth, speed: reading.speedMps, hit: result === 'target' })
    groups.set(key, samples)
  }
  function read(): TimingComparison | null {
    for (const samples of groups.values()) {
      const targets = samples.filter(s => s.hit).map(s => s.ticks)
      const faults = samples.filter(s => !s.hit).map(s => s.ticks)
      if (targets.length < 3 || faults.length < 3 || faults.length * 2 <= totalFaults) continue
      const span = (key: 'speed' | 'x' | 'depth') => {
        const values = samples.map(s => s[key])
        return Math.max(...values) - Math.min(...values)
      }
      if (span('x') > 0.25 || span('depth') > 0.25 || span('speed') > 0.5) continue
      const delta = median(faults) - median(targets)
      const overlap = Math.max(...targets) >= Math.min(...faults) &&
        Math.max(...faults) >= Math.min(...targets)
      if (Math.abs(delta) < 4 || overlap) continue
      const direction = delta > 0 ? 'later' : 'earlier'
      const medianGapMs = Math.round(Math.abs(delta) * 1000 / HZ)
      const side = lane(samples[0].x)
      const cue = `On ${side} feeds, you met the ball ${medianGapMs} ms ${direction} on faults than on target hits.`
      return { lane: side, direction, medianGapMs, targets: targets.length, faults: faults.length, cue }
    }
    return null
  }
  return { record, read }
}
