import { calendar, nextMatch, opponents, rankingPoints } from './progression'
import type { Career, Games, MatchResult } from './progression'

/** Structural slice of department 20's API. Keeps either branch independently buildable. */
interface Competitor { readonly id: string, readonly name: string, readonly points?: number, readonly seed?: number }
interface Encounter {
  readonly id: string
  readonly players: readonly [Competitor | null, Competitor | null]
  readonly roundSize: number
  readonly position?: number
  readonly table?: number | null
  readonly feedsFrom?: readonly [string, string] | null
  readonly games: readonly Games[]
  readonly winner: Competitor | null
}
export interface CareerDraw {
  save?(): string
  readonly event: { readonly id: string, readonly championPoints: number, readonly bestOf: number }
  readonly next: readonly Encounter[]
  readonly matches: readonly Encounter[]
  readonly seeds: readonly Competitor[]
}

const playerId = 'career-player'
export function drawSetup(state: Career, startsAt: number) {
  const stop = calendar[state.week - 1]!
  const index = (state.season - 1) * calendar.length + state.week - 1
  const event = {
    id: 'career-' + state.season + '-' + state.week,
    name: stop.name, startsAt, tables: 4, slotMinutes: 45, restMinutes: 30,
    bestOf: 5 as const, championPoints: stop.points
  }
  const field = [{ id: playerId, name: state.player.name, points: rankingPoints(state) }]
  for (let i = 0; i < 7; i++) {
    const seed = (index * 5 + i) % opponents.length
    field.push({ id: 'rival-' + seed, name: opponents[seed]!, points: 60 + (seed * 71 + index * 33) % 800 })
  }
  return { event, field, playerId }
}

/** Match a specific edition and round. Side 0 in native play can be either entrant in draw order. */
export function drawFixture(state: Career, draw: CareerDraw) {
  const fixture = nextMatch(state)
  const { event, field } = drawSetup(state, 0)
  if (!fixture || draw.event.id !== event.id || draw.event.championPoints !== event.championPoints ||
    draw.event.bestOf !== event.bestOf || draw.seeds.length !== field.length ||
    !field.every(f => draw.seeds.some(s => s.id === f.id && s.name === f.name && (s.points === undefined || s.points === f.points)))) {
    throw new Error('Wrong draw or preparation incomplete')
  }
  const played = draw.matches.filter(m => m.winner && m.players.some(p => p?.id === playerId))
  if (played.length !== state.round) throw new Error('Bracket and career rounds differ')
  for (let i = 0; i < state.round; i++) {
    const previous = state.results[state.results.length - state.round + i]!
    const encounter = played.find(m => m.roundSize === (8 >> i))
    const near = encounter?.players[0]?.id === playerId ? 0 : 1
    if (encounter?.winner?.id !== playerId || encounter.players[1 - near]?.name !== previous.opponent ||
        previous.card?.length !== encounter.games.length || !encounter.games.every((score, game) =>
          score[near] === previous.card![game]![0] && score[1 - near] === previous.card![game]![1])) {
      throw new Error('Bracket and career records differ')
    }
  }
  const match = draw.next.find(m => m.roundSize === (8 >> state.round) && m.players.some(p => p?.id === playerId))
  if (!match) return null
  const nearIndex = match.players[0]?.id === playerId ? 0 as const : 1 as const
  return { fixture: { ...fixture, opponent: match.players[1 - nearIndex]!.name }, matchId: match.id, nearIndex }
}

export function drawResult(draw: CareerDraw, binding: NonNullable<ReturnType<typeof drawFixture>>): MatchResult {
  const { matchId, nearIndex, fixture } = binding
  const match = draw.matches.find(m => m.id === matchId)
  if (!match?.winner || match.players[nearIndex]?.id !== playerId ||
      match.players[1 - nearIndex]?.name !== fixture.opponent) throw new Error('Missing tournament result')
  const wins: [number, number] = [0, 0]
  for (const score of match.games) wins[score[nearIndex] > score[1 - nearIndex] ? 0 : 1]++
  if ((match.winner.id === playerId) !== (wins[0] > wins[1])) throw new Error('Winner mismatch')
  const card = match.games.map(score => [score[nearIndex], score[1 - nearIndex]] as const)
  return { id: fixture.id, games: wins, rival: fixture.opponent, card }
}
