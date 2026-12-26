import type { Side, StudioEvent } from '../contracts'

// This marks the opening touch exercise. It does not predict a second bounce.
export const closeZoneM = 0.68
type ThirdBallLoss = 'miss' | 'own' | 'net' | 'other'
type Band = 'close' | 'beyond'
export interface Service {
  server: Side
  band: Band
  returned: boolean
  thirdBall: boolean
  failure: ThirdBallLoss | null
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
    if (event.kind === 'paddle' && event.side === server && sample?.returned && !serverHit) {
      serverHit = true
      sample.failure = 'other'
    }
    if (event.kind === 'net' && sample?.failure === 'other') sample.failure = 'net'
    if (event.kind !== 'table') return
    const z = event.position.z * (server === 0 ? 1 : -1)
    if (!Number.isFinite(z) || z === 0) return
    if (!firstBounce) {
      if (z > 0) firstBounce = true
      else server = null
    } else if (!sample) {
      if (z < 0) sample = { server, band: -z <= closeZoneM ? 'close' : 'beyond', returned: false, thirdBall: false, failure: null }
      else server = null
    } else if (struck && z > 0) {
      if (!sample.returned) sample.failure = 'miss'
      else if (sample.failure === 'other') sample.failure = 'own'
      sample.returned = true
    } else if (serverHit && z < 0) {
      sample.thirdBall = true
      sample.failure = null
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
  function side() {
    return {
      close: bucket(), beyond: bucket(), returned: 0, thirdBalls: 0, thirdBallLosses: 0,
      losses: { miss: 0, own: 0, net: 0, other: 0 },
    }
  }
  const sides = [side(), side()]
  function record(sample: Service, winner: Side) {
    const server = sides[sample.server]
    if (sample.returned) {
      server.returned++
      if (sample.thirdBall) server.thirdBalls++
      else if (winner !== sample.server) {
        server.thirdBallLosses++
        server.losses[sample.failure ?? 'other']++
      }
    }
    const row = server[sample.band]
    row.played++
    if (winner === sample.server && !sample.returned) row.unreturnedWins++
  }

  // A small lead on the remaining points is weak evidence of a broader
  // advantage. Use the score test against a 50% share on that subset.
  function supportedElsewhere(winner: Side, played: number, nearWins: number, openingWins: number) {
    const wins = winner === 0 ? nearWins : played - nearWins
    const remaining = played - openingWins
    const lead = 2 * (wins - openingWins) - remaining
    return remaining >= 20 && lead > 1.96 * Math.sqrt(remaining)
  }

  function concentratedThirdBalls(server: Side) {
    const row = sides[server]
    const deliveries = row.close.played + row.beyond.played
    return row.thirdBallLosses >= Math.max(8, deliveries * 0.8) ? row.thirdBallLosses : 0
  }

  function thirdBallAdvice(winner: Side, played: number, nearWins: number) {
    const server: Side = winner === 0 ? 1 : 0
    const row = sides[server]
    const { thirdBallLosses } = row
    const deliveries = row.close.played + row.beyond.played
    if (!concentratedThirdBalls(server) || supportedElsewhere(winner, played, nearWins, thirdBallLosses)) return null
    const losses = { ...row.losses }
    const cause = (Object.keys(losses) as ThirdBallLoss[]).find(kind => losses[kind] * 2 > thirdBallLosses) ?? null
    const cue = server === 1
      ? 'Your returns often won the point. Try sustaining the next exchange with a controlled block.'
      : cause === 'own'
        ? 'Your next shot often landed on your side. Try an earlier block with a deeper aim.'
        : cause === 'net'
          ? 'Your next shot often caught the net. Try a lifting stroke before adding pace.'
          : cause === 'miss'
            ? 'Recover as soon as you serve. Move into line with the return.'
            : 'Recover after serving. Meet the return with a compact stroke through the middle.'
    return { server, deliveries, thirdBallLosses, losses, cause, cue }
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
    // These wins occur on opposite serves. Neither opening pattern can be
    // the evidence for a matched advantage outside the other.
    const openingWins = unreturnedWins + concentratedThirdBalls(winner === 0 ? 1 : 0)
    if (supportedElsewhere(winner, played, nearWins, openingWins)) return null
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
  return { record, read, followUp, thirdBallAdvice }
}
