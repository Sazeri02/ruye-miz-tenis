import type { Side, StudioEvent } from '../contracts'

// This marks the opening touch exercise. It does not predict a second bounce.
export const closeZoneM = 0.68
type Band = 'close' | 'beyond'
export interface Service {
  server: Side
  band: Band
  returned: boolean
  thirdBall: boolean
}

export function createServiceTracker() {
  let server: Side | null = null
  let firstBounce = false
  let struck = false
  let serverHit = false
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
      serverHit = false
      sample = undefined
      return
    }
    if (server === null) return
    if (event.kind === 'paddle' && event.side !== server && sample) struck = true
    if (event.kind === 'paddle' && event.side === server && sample?.returned) serverHit = true
    if (event.kind !== 'table') return
    const z = event.position.z * (server === 0 ? 1 : -1)
    if (!Number.isFinite(z) || z === 0) return
    if (!firstBounce) {
      if (z > 0) firstBounce = true
      else server = null
    } else if (!sample) {
      if (z < 0) sample = { server, band: -z <= closeZoneM ? 'close' : 'beyond', returned: false, thirdBall: false }
      else server = null
    } else if (struck && z > 0) {
      sample.returned = true
    } else if (serverHit && z < 0) {
      sample.thirdBall = true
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
  function bucket() { return { played: 0, unreturnedWins: 0 } }
  function side() { return { close: bucket(), beyond: bucket(), returned: 0, thirdBalls: 0, thirdBallLosses: 0 } }
  const sides = [side(), side()]
  function record(sample: Service, winner: Side) {
    const server = sides[sample.server]
    if (sample.returned) {
      server.returned++
      if (sample.thirdBall) server.thirdBalls++
      else if (winner !== sample.server) server.thirdBallLosses++
    }
    const row = server[sample.band]
    row.played++
    if (winner === sample.server && !sample.returned) row.unreturnedWins++
  }

  function read(winner: Side, played: number, nearWins: number) {
    const row = sides[winner]
    const bands = {
      ...row,
      mixed: {
        played: row.close.played + row.beyond.played,
        unreturnedWins: row.close.unreturnedWins + row.beyond.unreturnedWins,
      },
    }
    const band = (['mixed', 'close', 'beyond'] as const).find(name =>
      (name !== 'mixed' || (row.close.unreturnedWins > 0 && row.beyond.unreturnedWins > 0)) &&
      bands[name].unreturnedWins >= 8 && bands[name].unreturnedWins >= bands[name].played * 0.8)
    if (!band) return null
    const { unreturnedWins } = bands[band]
    const wins = winner === 0 ? nearWins : played - nearWins
    // A small lead on the remaining points is weak evidence of a broader
    // advantage. Use the score test against a 50% share on that subset.
    const remaining = played - unreturnedWins
    const lead = 2 * (wins - unreturnedWins) - remaining
    if (remaining >= 20 && lead > 1.96 * Math.sqrt(remaining)) return null
    const cue = band === 'mixed'
      ? winner === 0
        ? 'You won directly on serves of both lengths. Practise building a rally after the serve.'
        : 'Read the first bounce and adjust your distance for both short and longer serves.'
      : band === 'close'
      ? winner === 0
        ? 'Your close serves often went unanswered. Try serving deeper and playing the next ball.'
        : 'Work on close serves. Step in to receive, then recover before the next stroke.'
      : winner === 0
        ? 'Your longer serves often went unanswered. Vary the depth and play the next ball.'
        : 'On longer serves, make room for a compact return and recover to the middle.'
    return { server: winner, band, close: row.close.played, unreturnedWins, cue }
  }
  function followUp(server: Side) {
    const { returned, thirdBalls, thirdBallLosses } = sides[server]
    return { returned, thirdBalls, thirdBallLosses }
  }
  return { record, read, followUp }
}
