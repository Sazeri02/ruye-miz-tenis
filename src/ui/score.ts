import type { Side } from '../contracts'
export type Pair<T> = readonly [T, T]

/** Display-only data. The engine decides who serves, wins or advances. */
export interface Score {
  points: Pair<number>
  games: Pair<number>
  server: Side
  bestOf?: number
  target?: number
  winner?: Side
}

export function gameNumber({ games, winner }: Score): number {
  return Math.max(1, games[0] + games[1] + Number(winner === undefined))
}

/** Describe the stakes of the next rally, never infer a result. */
export function stakes({ points, games, bestOf, target = 11, winner }: Score) {
  if (winner !== undefined) return 'Full time'
  const leader = points[0] > points[1] ? 0 : 1
  const high = points[leader]
  const margin = high - points[1 - leader]
  if (high < target - 1 || high >= target && margin >= 2) return ''
  if (margin === 0) return 'Deuce'
  return bestOf && games[leader] === Math.floor(bestOf / 2) ? 'Match point' : 'Game point'
}

export function spokenScore(score: Score, names: Pair<string>) {
  const { points, games, server, winner } = score
  const result = winner === undefined
    ? [stakes(score), names[server] + ' to serve'].filter(Boolean).join('. ')
    : names[winner] + ' wins the match'
  return 'Game ' + gameNumber(score) + '. ' +
    names.map((name, i) => name + ' ' + points[i]).join(', ') +
    '. Games ' + games.join(' to ') + '. ' + result + '.'
}
