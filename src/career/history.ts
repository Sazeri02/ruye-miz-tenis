import { calendar, rankingPoints, type Career, type Result } from './progression'
import { rankFor } from './standings'

function finish(result: Result) {
  return result.won ? 'Champion' : result.round
}

/** Reconstruct the rolling table from actual event exits. The previous
 * season supplies awards even when earlier rounds have left the form window. */
export function rankingHistory(state: Career) {
  const past = state.seasons.at(-1)?.finishes ?? []
  const current = state.results.filter(m => m.season === state.season && m.points > 0)
  const counting = [...past.slice(current.length), ...current]
  // The first counting stop may itself have displaced an older award.
  // Read that season's complete table before slicing to eight stops.
  let total = rankingPoints(state)
  const rows = counting.slice().reverse().map(result => {
    const prior = state.seasons[result.season - 2]?.finishes[result.week - 1]
    const expired = prior?.points ?? 0
    const net = result.points - expired
    const rank = rankFor(total)
    const before = rankFor(total - net)
    const row = {
      result, event: calendar[result.week - 1]!, finish: finish(result),
      expired, net, total, rank, movement: before - rank,
      expiring: result.season < state.season && result.week === state.week
    }
    total -= net
    return row
  })
  return rows
}
