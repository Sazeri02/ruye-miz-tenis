import { finishPoints, rankFor } from './standings'
import { calendar, canTrain, fatiguePenalty, formPenalty, matchAttributes, prepare, rankingPoints, rounds, trainingCost } from './progression'
import type { Career, Practice } from './progression'

/** Preview every legal remaining sequence, including the effect of order on rest.
 * An exhausted or fully developed player can always choose rest. */
export function trainingPlans(state: Career) {
  const choices = Object.keys(trainingCost) as Practice[]
  const plans: {
    readonly sessions: readonly Practice[]
    readonly energy: number
    readonly energyPath: readonly number[]
    readonly fatigue: number
    readonly form: Career['attributes']
    readonly permanent: Career['attributes']
    readonly effective: Career['attributes']
  }[] = []
  function visit(c: Career, sessions: Practice[], energyPath: number[]) {
    if (!c.sessions) {
      plans.push({
        sessions, energyPath, energy: c.energy, fatigue: fatiguePenalty(c),
        form: {
          power: formPenalty(c, 'power'), spin: formPenalty(c, 'spin'),
          precision: formPenalty(c, 'precision'), footwork: formPenalty(c, 'footwork')
        },
        permanent: c.attributes, effective: matchAttributes(c)
      })
      return
    }
    for (const option of choices) {
      if (!canTrain(c, option)) continue
      const next = prepare(c, option)
      visit(next, [...sessions, option], [...energyPath, next.energy])
    }
  }
  if (state.sessions) visit(state, [], [state.energy])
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
    const rank = rankFor(total)
    return { finish, expiring, award, net: award - expiring, total, rank, movement: state.rank - rank }
  })
}
