import { gameWinner, type DrawMatch } from './draw'
import { playerRoute } from './player'
import type { Tournament } from './tournament'

export interface FixtureRow {
  match: DrawMatch
  code: string
  names: readonly [string, string]
  wins: readonly [number, number] | null
}

function code(match: DrawMatch) {
  if (match.roundSize === 2) return 'Final'
  const round = match.roundSize === 4 ? 'SF' : match.roundSize === 8 ? 'QF' : 'R' + match.roundSize
  return round + ' ' + match.position
}

/** Use the accepted games in bracket order. A bye advances a seed without a win. */
export function eventSheet(draw: Tournament, playerId: string) {
  const codes = new Map(draw.matches.map(match => [match.id, code(match)]))
  const name = (match: DrawMatch, side: number) => match.players[side]?.name ??
    (match.feedsFrom ? 'Winner of ' + codes.get(match.feedsFrom[side]) : 'Bye')
  const rounds: FixtureRow[][] = []
  for (const match of draw.matches) {
    if (match.position === 1) rounds.push([])
    const wins: [number, number] = [0, 0]
    for (const game of match.games) wins[gameWinner(game)]++
    rounds.at(-1)!.push({
      match, code: codes.get(match.id)!, names: [name(match, 0), name(match, 1)],
      wins: match.status === 'complete' ? wins : null,
    })
  }

  const route = playerRoute(draw, playerId)
  const upcoming = route.find(row => row.status === 'upcoming')
  const last = route.filter(row => row.status === 'won' || row.status === 'lost').at(-1)
  // Start on the local pairing or latest decision. After settlement show the final.
  const focus = draw.champion ? draw.matches.at(-1)
    : upcoming?.match.status === 'ready' ? upcoming.match : last?.match ?? upcoming?.match
  const pages = rounds.flatMap(round => {
    const result = []
    for (let start = 0; start < round.length; start += 2) {
      const rows = round.slice(start, start + 2)
      const range = round.length > 2 ? (start + 1) + '–' + (start + rows.length) + ' of ' + round.length : ''
      result.push({ rows, range })
    }
    return result
  })
  const selected = pages.findIndex(page => page.rows.some(row => row.match === focus))
  const nextOpponent = upcoming && name(upcoming.match, 1 - upcoming.nearIndex)
  return { rounds, pages, selected, upcoming, last, nextOpponent }
}
