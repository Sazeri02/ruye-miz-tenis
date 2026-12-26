import type { PreparedAppearance } from './appearance'

/** Preserve the order supplied by tournament. The career player can be on
 * either side of a bracket, even though the engine always puts them near. */
export function drawPreview({ draw, matchId, nearIndex }: Pick<PreparedAppearance, 'draw' | 'matchId' | 'nearIndex'>) {
  const active = draw.matches.find(m => m.id === matchId)
  const me = active?.players[nearIndex]
  if (!active || !me) throw Error('Missing draw entry')
  const path = new Set([matchId])
  const labels = new Map<string, string>()
  const successor = new Map<string, string>()
  for (const match of draw.matches) {
    for (const source of match.feedsFrom ?? []) successor.set(source, match.id)
  }
  const rounds = [
    { size: 8, name: 'Quarterfinals', code: 'QF' },
    { size: 4, name: 'Semifinals', code: 'SF' },
    { size: 2, name: 'Final', code: 'F' }
  ]
  const stages = rounds.map(({ size, name, code }) => {
    const matches = draw.matches.filter(m => m.roundSize === size).map((match, index) => {
      const label = code + (size === 2 ? '' : ' ' + (match.position ?? index + 1))
      labels.set(match.id, label)
      if (match.feedsFrom?.some(id => path.has(id))) path.add(match.id)
      const entrants = match.players.map((player, side) => {
        const source = match.feedsFrom?.[side]
        const feeder = source && labels.get(source)
        const games = match.winner ? match.games.filter(game => game[side]! > game[1 - side]!).length : null
        return {
          name: player?.name ?? (feeder ? 'Winner of ' + feeder : 'To be decided'),
          seed: player?.seed, mine: player?.id === me.id, games,
          won: !!match.winner && player?.id === match.winner.id, known: !!player
        }
      })
      return { label, entrants, id: match.id, next: successor.get(match.id), table: match.table, current: match.id === matchId,
        onPath: path.has(match.id), completed: !!match.winner, card: match.games }
    })
    return { name, matches, current: size === active.roundSize }
  })
  return { stages, seed: me.seed, rivalSeed: active.players[1 - nearIndex]?.seed, table: active.table }
}
