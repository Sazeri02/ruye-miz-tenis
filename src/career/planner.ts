import { finishPoints, rankFor } from './standings'
import { calendar, matchAttributes, prepare, rankingPoints, rounds, trainingCost } from './progression'
import type { Career, Practice } from './progression'

/** Preview every legal remaining sequence, including the effect of order on rest.
 * An exhausted or fully developed player can always choose rest. */
export function trainingPlans(state: Career) {
  const choices = Object.keys(trainingCost) as Practice[]
  const plans: {
    readonly sessions: readonly Practice[]
    readonly energy: number
    readonly permanent: Career['attributes']
    readonly effective: Career['attributes']
  }[] = []
  function visit(c: Career, sessions: Practice[]) {
    if (!c.sessions) {
      plans.push({ sessions, energy: c.energy, permanent: c.attributes, effective: matchAttributes(c) })
      return
    }
    for (const option of choices) {
      if (option !== 'rest' && (c.energy < trainingCost[option] || c.attributes[option] === 99)) continue
      visit(prepare(c, option), [...sessions, option])
    }
  }
  if (state.sessions) visit(state, [])
  return plans
}

/** Forecast each reachable finish against points due to expire at this stop. */
export function rankingForecast(state: Career) {
  const stop = calendar[state.week - 1]!
  const expiring = state.points.length === calendar.length ? state.points[0]! : 0
  const retained = rankingPoints(state) - expiring
  const finishes = [...rounds, 'Champion'] as const
  return finishes.slice(state.round).map((finish, offset) => {
    const award = finishPoints(stop.points, state.round + offset)
    const total = retained + award
    return { finish, expiring, award, total, rank: rankFor(total) }
  })
}
