import type { Side } from '../contracts'
export type Pair<T> = readonly [T, T]

/** Display-only data. The engine decides who serves, wins or advances. */
export interface Score {
  points: Pair<number>
  games: Pair<number>
  server: Side
  bestOf?: number
  target?: number
  betweenGames?: boolean
  winner?: Side
}

export function gameNumber({ games, winner, betweenGames }: Score): number {
  return Math.max(1, games[0] + games[1] + Number(winner === undefined && !betweenGames))
}

type ScoreStatus =
  | { label: 'Game point' | 'Match point'; side: Side }
  | { label: '' | 'Deuce' | 'Game over' | 'Final'; side?: never }

/** The player with game or match point need not be the server. */
export function scoreStatus({ points, games, bestOf, target = 11, winner, betweenGames }: Score): ScoreStatus {
  if (winner !== undefined) return { label: 'Final' }
  if (betweenGames) return { label: 'Game over' }
  const leader = points[0] > points[1] ? 0 : 1
  const high = points[leader]
  const margin = high - points[1 - leader]
  if (high < target - 1 || high >= target && margin >= 2) return { label: '' }
  if (margin === 0) return { label: 'Deuce' }
  return {
    label: bestOf && games[leader] === Math.floor(bestOf / 2) ? 'Match point' : 'Game point',
    side: leader,
  }
}

export function stakes(score: Score) {
  return scoreStatus(score).label
}

export function spokenScore(score: Score, names: Pair<string>, status = scoreStatus(score)) {
  const { points, games, server, winner } = score
  const call = status.side === undefined ? status.label : status.label + ' for ' + names[status.side]
  const result = winner === undefined
    ? score.betweenGames ? call : [call, names[server] + ' to serve'].filter(Boolean).join('. ')
    : names[winner] + ' wins the match'
  return 'Game ' + gameNumber(score) + '. ' +
    names.map((name, i) => name + ' ' + points[i]).join(', ') +
    '. Games ' + games.join(' to ') + '. ' + result + '.'
}
