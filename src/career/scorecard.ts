import type { Snapshot, StudioEvent } from '../contracts'
import type { Games } from './progression'

/** Scorecards always use stable player order, including after a change of ends. */
export function validateCard(card: readonly Games[], games: Games) {
  if (!Array.isArray(card) || card.length !== games[0] + games[1]) throw new Error('Incomplete scorecard')
  const tally = [0, 0]
  for (const pair of card) {
    if (tally.includes(3) || !Array.isArray(pair) || pair.length !== 2 ||
        !pair.every(n => Number.isSafeInteger(n) && n >= 0) ||
        Math.max(...pair) !== Math.max(11, Math.min(...pair) + 2)) throw new Error('Invalid game score')
    tally[pair[0] > pair[1] ? 0 : 1]++
  }
  if (games.some((total, i) => tally[i] !== total)) throw new Error('Inconsistent game totals')
}

/** A terminal-only feed can supply aggregate games. If game events are present,
 * require a complete, consistent card before applying the standings update. */
export function captureScorecard() {
  const card: Games[] = []
  let lastTick = -1
  return (event: StudioEvent, state: Snapshot) => {
    if (event.kind !== 'game' && event.kind !== 'match') return null
    const { games, score } = state
    if (event.tick !== state.tick || event.tick < lastTick ||
        (state.phase !== 'game' && state.phase !== 'match')) return null
    if (event.kind === 'game') {
      if (lastTick === event.tick) return null
      if (!score || score[event.side] <= score[1 - event.side]) throw new Error('Inconsistent game winner')
      const next = [...card, score]
      validateCard(next, games)
      card.push([score[0], score[1]])
      lastTick = event.tick
      return null
    }
    if (state.phase !== 'match' || games[event.side] !== 3 ||
        !Number.isInteger(games[1 - event.side]) || games[1 - event.side] < 0 ||
        games[1 - event.side] >= 3) return null
    if (!card.length) return { games }
    const last = card[card.length - 1]!
    if (event.tick !== lastTick || !score || score[0] !== last[0] || score[1] !== last[1]) return null
    validateCard(card, games)
    return { games, card }
  }
}
