import { createOpeningReview, createServiceTracker, servicePatterns, type Service } from './service'
import { createReturnObserver, shortZoneM } from './return'
import type { Side, StudioEvent } from '../contracts'
import { difficulties, type Difficulty } from './balance'
import type { Drill } from './practice'

interface Point {
  server?: Side
  service?: Service
  won: boolean
  returns: number
  missed: boolean
  shortFeeds: number
  shortMisses: number
}

const windowSize = 32
const minimumSample = 20
const confidenceZ = 2.576

/** Wilson interval provides a conservative signal for the next match, never an automatic change. */
function recommend(level: Difficulty, wins: number, count: number): Difficulty | null {
  if (count < minimumSample) return null
  const p = wins / count
  const z = confidenceZ
  const adjustment = z * z / count
  const centre = (p + adjustment / 2) / (1 + adjustment)
  const span = z * Math.sqrt((p * (1 - p) + adjustment / 4) / count) / (1 + adjustment)
  const step = centre - span > 0.5 ? 1 : centre + span < 0.5 ? -1 : 0
  return step ? difficulties[difficulties.indexOf(level) + step] ?? null : null
}

function newPoint(server?: Side): Point {
  return { server, won: false, returns: 0, missed: false, shortFeeds: 0, shortMisses: 0 }
}

interface PriorMatch {
  played: number
  wins: number
  suggested: boolean
  pointLog: readonly number[]
}

const maxPooledPoints = 256

/** Read-only match review. Report the last 32 point events, not a shadow scoreboard. */
export function createMatchReview(previous: readonly PriorMatch[] = []) {
  const history = previous.slice(-2)
  const points: Point[] = []
  let current = newPoint()
  const observer = createReturnObserver()
  const services = createServiceTracker()
  const openings = createOpeningReview()
  let lastPointTick = -1
  let played = 0
  let winsTotal = 0
  let served = 0
  let rallyWinsOnServe = 0
  let received = 0
  let receivedWins = 0
  let complete = false
  let wonMatch = false
  const pointLog: number[] = []
  let repeated = false

  function observe(event: StudioEvent) {
    if (complete || (event.kind === 'point' && lastPointTick === event.tick)) return
    if (event.kind === 'match') {
      complete = true
      wonMatch = event.side === 0
      repeated = played <= maxPooledPoints && history.some(item =>
        item.played === played && pointLog.every((value, i) => value === item.pointLog[i]))
      return
    }
    const service = services.observe(event)
    const outcome = observer.observe(event)
    if (outcome && outcome.feedDepthM <= shortZoneM) {
      current.shortFeeds++
      if (outcome.kind !== 'landed') current.shortMisses++
    }
    if (outcome?.kind === 'landed') current.returns++
    else if (outcome) current.missed = true
    switch (event.kind) {
      case 'serve':
      case 'let':
        current = newPoint(event.kind === 'serve' ? event.side : undefined)
        break
      case 'point':
        lastPointTick = event.tick
        if (service) {
          current.service = service
          openings.record(service, event.side)
        }
        current.won = event.side === 0
        // Tick and winner fit exactly in a JS integer for a uint32 tick.
        if (played < maxPooledPoints) pointLog.push(2 * event.tick + event.side)
        played++
        if (current.won) winsTotal++
        if (current.server === 1) {
          received++
          if (current.won) receivedWins++
        } else if (current.server === 0) {
          served++
          if (current.won && service?.thirdBall) rallyWinsOnServe++
        }
        points.push(current)
        if (points.length > windowSize) points.shift()
        current = newPoint()
        break
    }
  }

  function forRematch(level: Difficulty) {
    if (!complete || played < minimumSample || repeated) return history
    if (played > maxPooledPoints) return []
    const review = read(level)
    if (review.serviceAdvice || review.thirdBallAdvice) return []
    const suggested = review.suggestedDifficulty !== null
    return [...history, { played, wins: winsTotal, suggested, pointLog }].slice(-2)
  }

  function read(level: Difficulty) {
    const prior = played > maxPooledPoints ? [] : history
    const difficultySample = complete && played >= minimumSample ? {
      matches: prior.length + (repeated ? 0 : 1),
      played: prior.reduce((sum, item) => sum + item.played, repeated ? 0 : played),
      wins: prior.reduce((sum, item) => sum + item.wins, repeated ? 0 : winsTotal),
    } : null
    // A win on game count can coexist with a deficit on point count. Require
    // both the official result and this match's points to support the change.
    const serviceAdvice = complete ? openings.read(wonMatch ? 0 : 1, played, winsTotal) : null
    const followUpIssue = complete && !serviceAdvice
      ? openings.thirdBallAdvice(wonMatch ? 0 : 1, played, winsTotal) : null
    // A 3–0 result may leave fewer than 20 points after removing a service
    // pattern. Require a strong margin in the other role. For promotion,
    // count only wins after a legal third ball against all serves.
    const otherRole = wonMatch ? served : received
    const margin = wonMatch ? 2 * rallyWinsOnServe - served : received - 2 * receivedWins
    const corroborated = otherRole >= 16 && margin > confidenceZ * Math.sqrt(otherRole) &&
      recommend(level, winsTotal, played) !== null
    const candidate = difficultySample && !serviceAdvice && (!followUpIssue || corroborated) &&
      !repeated && !history.at(-1)?.suggested
      ? recommend(level, difficultySample.wins, difficultySample.played) : null
    const sign = wonMatch ? 1 : -1
    const supported = candidate && sign * (2 * winsTotal - played) > 0 &&
      sign * (difficulties.indexOf(candidate) - difficulties.indexOf(level)) > 0
    const thirdBallAdvice = supported ? null : followUpIssue
    const difficultyReview = supported && difficultySample ? explain(difficultySample) : null

    function explain(sample: { wins: number, played: number, matches: number }) {
      if (followUpIssue) {
        const cue = wonMatch
          ? `${rallyWinsOnServe} of your ${served} serves led to a rally win after a legal third ball.`
          : `You won ${receivedWins} of ${received} points on receive.`
        return {
          basis: wonMatch ? 'rallyOnServe' as const : 'receive' as const,
          wins: wonMatch ? rallyWinsOnServe : receivedWins, played: otherRole,
          cue, focus: followUpIssue.cue,
        }
      }
      const span = sample.matches > 1 ? `across ${sample.matches} matches` : 'this match'
      return {
        basis: 'points' as const, wins: sample.wins, played: sample.played,
        cue: `You won ${sample.wins} of ${sample.played} points ${span}.`, focus: null,
      }
    }

    const wins = points.filter(p => p.won).length
    const misses = points.filter(p => p.missed).length
    const returns = points.reduce((sum, p) => sum + p.returns, 0)
    const split = (side: Side) => {
      const subset = points.filter(p => p.server === side)
      return { played: subset.length, won: subset.filter(p => p.won).length }
    }
    const shortFeeds = {
      played: points.reduce((sum, p) => sum + p.shortFeeds, 0),
      misses: points.reduce((sum, p) => sum + p.shortMisses, 0),
    }
    const strugglingShort = shortFeeds.misses >= 3 && shortFeeds.misses > misses / 2
      && shortFeeds.misses >= shortFeeds.played / 2
    let practice: Drill | null = null
    if (points.length >= 6 && returns + misses >= 6) {
      if (strugglingShort) practice = 'touch'
      else if (misses >= points.length / 2) practice = 'depth'
      else if (returns >= points.length * 2) practice = 'switch'
    }
    return {
      played: points.length, wins, serving: split(0), receiving: split(1),
      returns, misses, shortFeeds, practice, complete, servicePatterns: servicePatterns(points),
      fullMatch: { played, wins: winsTotal },
      difficultySample, difficultyReview, serviceAdvice, thirdBallAdvice,
      followUp: { serving: openings.followUp(0), receiving: openings.followUp(1) },
      suggestedDifficulty: supported ? candidate : null,
    }
  }
  return { observe, read, forRematch, finished: () => complete }
}
