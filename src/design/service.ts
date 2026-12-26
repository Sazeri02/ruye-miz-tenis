import type { Side, StudioEvent } from '../contracts'

// This marks the opening touch exercise. It does not predict a second bounce.
export const closeZoneM = 0.68
type Band = 'close' | 'beyond'
export interface Service {
  server: Side
  band: Band
  returned: boolean
}

export function createServiceTracker() {
  let server: Side | null = null
  let firstBounce = false
  let struck = false
  let sample: Service | undefined

  function observe(event: StudioEvent): Service | undefined {
    if (event.kind === 'point') {
      server = null
      const measured = sample
      sample = undefined
      return measured
    }
    if (event.kind === 'serve' || event.kind === 'let') {
      server = event.kind === 'serve' ? event.side : null
      firstBounce = false
      struck = false
      sample = undefined
      return
    }
    if (server === null) return
    if (event.kind === 'paddle' && event.side !== server && sample) struck = true
    if (event.kind !== 'table') return
    const z = event.position.z * (server === 0 ? 1 : -1)
    if (!Number.isFinite(z) || z === 0) return
    if (!firstBounce) {
      if (z > 0) firstBounce = true
      else server = null
    } else if (!sample) {
      if (z < 0) sample = { server, band: -z <= closeZoneM ? 'close' : 'beyond', returned: false }
      else server = null
    } else if (struck && z > 0) {
      sample.returned = true
    }
  }
  return { observe }
}

export function servicePatterns(points: readonly { won: boolean, service?: Service }[]) {
  function bands() {
    return { close: { played: 0, returned: 0, won: 0 }, beyond: { played: 0, returned: 0, won: 0 } }
  }
  const serving = bands(), receiving = bands()
  for (const { service, won } of points) {
    if (!service) continue
    const row = (service.server === 0 ? serving : receiving)[service.band]
    row.played++
    if (service.returned) row.returned++
    if (won) row.won++
  }
  return { serving, receiving }
}

/** Track a concentrated opening pattern separately from recent rally stats. */
export function createOpeningReview() {
  const sides = [
    { close: 0, unreturnedWins: 0 },
    { close: 0, unreturnedWins: 0 },
  ]
  function record(sample: Service, winner: Side) {
    if (sample.band !== 'close') return
    const row = sides[sample.server]
    row.close++
    if (winner === sample.server && !sample.returned) row.unreturnedWins++
  }

  function read(winner: Side, played: number, nearWins: number) {
    const { close, unreturnedWins } = sides[winner]
    const wins = winner === 0 ? nearWins : played - nearWins
    if (unreturnedWins < 8 || unreturnedWins < close * 0.8) return null
    // A small lead on the remaining points is weak evidence of a broader
    // advantage. Use the score test against a 50% share on that subset.
    const remaining = played - unreturnedWins
    const lead = 2 * (wins - unreturnedWins) - remaining
    if (remaining >= 20 && lead > 1.96 * Math.sqrt(remaining)) return null
    const cue = winner === 0
      ? 'Your close serves often went unanswered. Try serving deeper and playing the next ball.'
      : 'Work on close serves. Step in to receive, then recover before the next stroke.'
    return { server: winner, close, unreturnedWins, cue }
  }
  return { record, read }
}
