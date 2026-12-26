import { createTimingReview } from './timing'
import { closeZoneM, createServiceTracker } from './service'
import { createReceiveSummary, type ReceiveReading } from './reception'
import { createPlacementReview } from './placement'
import { createReturnObserver, shortZoneM } from './return'
import { TABLE, type Snapshot, type StudioEvent } from '../contracts'
import { reviewOpportunity, type DesignSettings, type Tactic } from './balance'

export const drills = ['depth', 'touch', 'switch'] as const
export type Drill = (typeof drills)[number]
export type Challenge = 'build' | 'confirm'
export type Result = 'target' | 'outside' | 'miss' | 'fault'
export interface Target {
  /** World X and Z limits of a rectangle on the far half, in metres. */
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const end = TABLE.length / 2
const side = TABLE.width / 2
const plans = {
  depth: { title: 'Hold the baseline', cue: 'Send the return deep through the middle.', goal: 7 },
  touch: { title: 'Take off the pace', cue: 'Land the first bounce close to the net.', goal: 6 },
  switch: { title: 'Change direction', cue: 'Alternate deep corners. Recover to the centre.', goal: 5 },
} as const
export const blockSize = 10
export function practiceGoal(drill: Drill) { return plans[drill].goal }

export function practiceTarget(drill: Drill, attempt: number, hand: DesignSettings['handedness'], challenge: Challenge = 'build'): Target {
  switch (drill) {
    case 'depth': return { minX: -0.52, maxX: 0.52, minZ: -end, maxZ: -0.81 }
    case 'touch': return { minX: -side, maxX: side, minZ: challenge === 'confirm' ? -shortZoneM : -closeZoneM, maxZ: 0 }
    case 'switch': {
      const right = (attempt % 2 === 0) === (hand === 'right')
      return { minX: right ? 0.19 : -side, maxX: right ? side : -0.19, minZ: -end, maxZ: -0.72 }
    }
  }
}

export function insideTarget(target: Target, x: number, z: number) {
  return x >= target.minX && x <= target.maxX && z >= target.minZ && z <= target.maxZ
}

/** One attempt per playable near-side feed. Never synthesize a bounce or a score. */
export function createPractice(drill: Drill, hand: DesignSettings['handedness'], challenge: Challenge = 'build') {
  const results: Result[] = []
  const services = createServiceTracker()
  let unanswered = 0
  let feedCue: string | null = null
  let tacticCue: string | null = null
  let earlyContacts = 0
  let earlyCue: string | null = null
  let lastReceive: ReceiveReading | null = null
  let bounceToContactMs: number | null = null
  let lastOpportunity: {
    exchangeMs: number, heightM: number, targetMarginM: number, recommended: Tactic
  } | null = null
  const observer = createReturnObserver()
  const placement = createPlacementReview()
  const timing = createTimingReview()
  const received = createReceiveSummary()
  const corners = { left: 0, right: 0, changes: 0, minimumEach: 2, redirected: 0 }
  const target = () => practiceTarget(drill, results.length, hand, challenge)

  function observe(event: StudioEvent, state?: Snapshot): Result | undefined {
    if (results.length >= blockSize) return
    const service = services.observe(event)
    if (event.kind === 'serve' || event.kind === 'let') {
      feedCue = null
      tacticCue = null
    }
    if (service?.server === 0 && !service.returned && event.side === 0) {
      unanswered++
      feedCue = unanswered === 1
        ? 'No return to practise against. Your target stays the same.'
        : service.band === 'close'
          ? 'Try a deeper serve to start a rally. The target stays the same.'
          : 'Try a neutral serve to start a rally. The target stays the same.'
    }
    const outcome = observer.observe(event, state)
    if (event.kind === 'serve' || event.kind === 'paddle' || event.kind === 'let') earlyCue = null
    if (observer.earlyLoss()) {
      earlyContacts++
      earlyCue = 'Wait for the bounce on your side before meeting the ball.'
    }
    if (!outcome) return
    unanswered = 0
    feedCue = null
    tacticCue = null
    lastReceive = outcome.reading
    bounceToContactMs = outcome.bounceToContactMs
    const zone = target()
    lastOpportunity = null
    // Touch has a prescribed soft stroke. For the other drills compare options
    // using the time between strokes and the centre of the requested zone.
    if (outcome.contact && drill !== 'touch') {
      const x = (zone.minX + zone.maxX) / 2
      const depth = -(zone.minZ + zone.maxZ) / 2
      const marginM = Math.min(side - Math.abs(x), depth, end - depth)
      const { exchangeMs, heightM } = outcome.contact
      const { recommended } = reviewOpportunity({
        setupMs: exchangeMs, heightM, marginM, topRatio: outcome.reading?.topRatio,
      })
      if (outcome.kind === 'fault' && recommended === 'contain' && outcome.reading &&
          reviewOpportunity({ setupMs: exchangeMs, heightM, marginM }).recommended !== 'contain') {
        tacticCue = 'Against topspin on a low ball, keep your block compact.'
      }
      lastOpportunity = { exchangeMs, heightM, targetMarginM: marginM, recommended }
    }
    const result = outcome.kind === 'landed'
      ? insideTarget(zone, outcome.x, outcome.z) ? 'target' : 'outside'
      : outcome.kind
    if (outcome.kind === 'landed' && result === 'outside') {
      placement.outside(zone, outcome.x, outcome.z)
    }
    if (outcome.kind === 'landed' && result === 'target' && drill === 'switch') {
      // A fixed block can follow the feed into alternating corners. Require
      // one return from the middle or opposite side across a full lane.
      const sign = zone.minX > 0 ? 1 : -1
      if (sign * outcome.feedXM <= 0.10 && sign * (outcome.x - outcome.feedXM) >= 0.19) {
        corners.redirected++
      }
      corners[zone.minX > 0 ? 'right' : 'left']++
      if (results.at(-1) === 'target') corners.changes++
    }
    if (lastReceive) received.record(lastReceive, result)
    // The alternating corner drill asks for a different stroke each time.
    if (drill !== 'switch') timing.record(outcome, result)
    results.push(result)
    return result
  }

  function read() {
    const hits = results.filter(x => x === 'target').length
    const complete = results.length === blockSize
    const plan = plans[drill]
    const alternated = Math.min(corners.left, corners.right) >= corners.minimumEach && corners.changes > 0
    const needsRedirect = drill === 'switch' && alternated && corners.redirected === 0
    const needsSwitch = drill === 'switch' && (!alternated || needsRedirect)
    const next = complete ? null : target()
    const redirectDue = drill === 'switch' && !corners.redirected
    const remaining = blockSize - results.length
    let canPass = hits + remaining >= plan.goal
    if (canPass && drill === 'switch') {
      // A perfect finish is the upper bound for each direction, including
      // the possibility of linking the next hit to the previous stroke.
      const right = Math.floor(remaining / 2) + (remaining % 2 && next && next.minX > 0 ? 1 : 0)
      const linked = corners.changes > 0 || remaining >= 2 || (remaining === 1 && results.at(-1) === 'target')
      canPass = linked && (!redirectDue || remaining > 0) &&
        corners.right + right >= corners.minimumEach && corners.left + remaining - right >= corners.minimumEach
    }
    const cue = redirectDue
      ? 'Alternate deep corners. Redirect one ball from the middle or opposite side.'
      : plan.cue
    const criteria = drill === 'switch'
      ? 'Hit five targets, two in each corner. Link a pair and redirect one feed.'
      : drill === 'touch'
      ? `Land six returns within ${challenge === 'confirm' ? 48 : 68} cm of the net.`
      : 'Land seven returns deep through the middle.'
    const openingCue = drill === 'switch' && next
      ? `Recover after serving. Aim your next stroke into the ${next.minX > 0 ? 'right' : 'left'} corner.`
      : null
    return {
      drill, ...plan, cue, criteria, stage: observer.stage(), results: results.slice(), hits, blockSize,
      remaining, canPass, complete, passed: complete && hits >= plan.goal && !needsSwitch,
      corners: drill === 'switch' ? { ...corners } : null,
      needsSwitch, needsRedirect, placement: complete ? placement.read() : null,
      target: next, challenge, openingCue, earlyContacts, earlyCue, unanswered, feedCue, tacticCue,
      timing: complete ? timing.read() : null,
      receiveSplits: complete ? received.read() : null,
      bounceToContactMs, lastReceive: lastReceive && { ...lastReceive },
      lastOpportunity: lastOpportunity && { ...lastOpportunity },
    }
  }
  return { observe, read }
}
